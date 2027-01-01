export interface BrokerTrade {
  id: string;
  symbol: string;
  date: string;       // YYYY-MM-DD
  dateTime: string;   // YYYY-MM-DD HH:MM:SS (or YYYY-MM-DD)
  type: 'BUY' | 'SELL';
  quantity: number;   // always positive
  price: number;      // T. Price
  proceeds: number;
  commission: number; // usually negative or 0 in IBKR; stored as signed
  basis: number;
  realizedPL: number;
  code: string;
  currency: string;
  assetCategory: string;
}

export interface BrokerDividend {
  id: string;
  symbol: string;
  isin?: string;
  date: string;       // YYYY-MM-DD
  description: string;
  grossAmount: number;
  withholdingTax: number; // <= 0 (negative tax withheld)
  netAmount: number;
  perShare?: number;
  currency: string;
}

export interface BrokerWithholdingTax {
  id: string;
  symbol: string;
  date: string;
  description: string;
  amount: number; // usually negative
  currency: string;
}

export interface BrokerOpenPosition {
  symbol: string;
  quantity: number;
  costPrice: number;
  costBasis: number;
  closePrice: number;
  marketValue: number;
  unrealizedPL: number;
  currency: string;
  assetCategory: string;
}

export interface BrokerTimelineEvent {
  id: string;
  date: string;
  dateTime: string;
  kind: 'BUY' | 'SELL' | 'DIVIDEND' | 'TAX';
  symbol: string;
  quantity?: number;
  price?: number;
  amount: number;       // cash impact or payout
  realizedPL?: number;
  commission?: number;
  description?: string;
  currency: string;
}

export interface ParsedBrokerReport {
  id: string;
  fileName: string;
  uploadedAt: string;
  broker: string;
  periodLabel: string;
  reportYear: number;
  baseCurrency: string;
  accountMasked?: string;
  trades: BrokerTrade[];
  dividends: BrokerDividend[];
  withholdingTaxes: BrokerWithholdingTax[];
  openPositions: BrokerOpenPosition[];
  timeline: BrokerTimelineEvent[];
  summary: {
    totalTrades: number;
    buyCount: number;
    sellCount: number;
    totalCommissions: number;
    soldAtProfitTotal: number;
    soldAtLossTotal: number;
    netRealizedTradesPL: number;
    grossDividendsTotal: number;
    withholdingTaxTotal: number;
    netDividendsTotal: number;
    bottomLineNet: number;   // netRealizedTradesPL + netDividendsTotal
    bottomLineGross: number; // netRealizedTradesPL + grossDividendsTotal
  };
  sectionsDetected: string[];
  warnings: string[];
  rawRowCount: number;
}

const KNOWN_CURRENCIES = new Set(['USD', 'ILS', 'EUR', 'GBP', 'CAD', 'CHF', 'JPY', 'AUD', 'HKD', 'SEK', 'NOK', 'DKK']);

const TOP_LEVEL_SECTIONS = [
  'Account Information',
  'Net Asset Value',
  'Change in NAV',
  'Mark-to-Market Performance Summary',
  'Realized & Unrealized Performance Summary',
  'Cash Report',
  'Open Positions',
  'Forex Balances',
  'Trades',
  'Transaction Fees',
  'Deposits & Withdrawals',
  'Dividends',
  'Withholding Tax',
  'Payment In Lieu of Dividends',
  'Change in Dividend Accruals',
  'Interest',
  'Interest Accruals',
  'Corporate Actions',
  'Transfers',
  'Financial Instrument Information',
  'Codes',
  'Notes/Legal Notes',
  'Notes',
];

/**
 * Normalizes IBKR / MEXEM ticker symbols to match Yahoo Finance / portfolio format.
 * Examples: "BRK B" -> "BRK-B", "  nvda " -> "NVDA".
 */
export function normalizeBrokerSymbol(raw: string): string {
  const trimmed = (raw || '').trim().toUpperCase();
  if (!trimmed) return '';
  // IBKR uses space for share classes (e.g. "BRK B", "BF B") -> convert to hyphen
  if (/^[A-Z]{1,4}\s+[A-Z]$/.test(trimmed)) {
    return trimmed.replace(/\s+/, '-');
  }
  return trimmed.replace(/\s+/g, '');
}

export function parseBrokerNumber(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw)
    .trim()
    .replace(/,/g, '')
    .replace(/\$/g, '')
    .replace(/€/g, '')
    .replace(/£/g, '')
    .replace(/₪/g, '');
  if (!cleaned || cleaned === '--' || cleaned === '-' || cleaned === 'N/A') return 0;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    const inner = Number(cleaned.slice(1, -1));
    return Number.isFinite(inner) ? -inner : 0;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function isNumericToken(token: string): boolean {
  const t = token.trim();
  if (!t || t === '--' || t === '-') return false;
  return /^-?\(?\d{1,3}(,\d{3})*(\.\d+)?\)?$/.test(t) || /^-?\d+(\.\d+)?$/.test(t);
}

function isIsoDateToken(token: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(?:[,\s]+\d{2}:\d{2}:\d{2})?$/.test(token.trim());
}

function isTimeToken(token: string): boolean {
  return /^\d{2}:\d{2}:\d{2}$/.test(token.trim());
}

function isForexPair(symbol: string): boolean {
  return /^[A-Z]{3}\.[A-Z]{3}$/.test(symbol);
}

function detectTopLevelSection(rowText: string): string | null {
  const trimmed = rowText.trim();
  if (!trimmed) return null;
  for (const sec of TOP_LEVEL_SECTIONS) {
    if (trimmed.toLowerCase() === sec.toLowerCase()) {
      return sec;
    }
  }
  // Sometimes PDF appends "(continued)" or page header artifacts
  for (const sec of TOP_LEVEL_SECTIONS) {
    const lower = trimmed.toLowerCase();
    if (
      lower === `${sec.toLowerCase()} (continued)` ||
      lower.startsWith(`${sec.toLowerCase()} - `)
    ) {
      return sec;
    }
  }
  return null;
}

function extractSymbolFromDividendDesc(desc: string): {
  symbol: string;
  isin?: string;
  perShare?: number;
} {
  // Standard IBKR format: "NVDA(US67066G1040) Cash Dividend USD 0.01 per Share (Ordinary Dividend)"
  const symMatch = desc.match(/^([A-Z0-9.\- ]{1,12})\(([A-Z0-9]{9,14})\)/i);
  let symbol = '';
  let isin: string | undefined;
  if (symMatch) {
    symbol = normalizeBrokerSymbol(symMatch[1]);
    isin = symMatch[2].toUpperCase();
  } else {
    // Fallback: first uppercase ticker token
    const fallback = desc.match(/^([A-Z]{1,6}(?:\.[A-Z])?)\b/);
    if (fallback) symbol = normalizeBrokerSymbol(fallback[1]);
  }

  let perShare: number | undefined;
  const perShareMatch = desc.match(/(?:USD|EUR|GBP|ILS|CAD)?\s*(\d+(?:\.\d+)?)\s+per\s+Share/i);
  if (perShareMatch) {
    const val = Number(perShareMatch[1]);
    if (Number.isFinite(val) && val > 0) perShare = val;
  }

  return { symbol, isin, perShare };
}

function detectPeriodAndYear(rows: string[][]): {
  periodLabel: string;
  reportYear: number | null;
  broker: string;
  baseCurrency: string;
  accountMasked?: string;
} {
  let periodLabel = '';
  let reportYear: number | null = null;
  let broker = 'MEXEM (Interactive Brokers)';
  let baseCurrency = 'USD';
  let accountMasked: string | undefined;

  const fullHead = rows.slice(0, 80).map((r) => r.join(' '));

  for (const line of fullHead) {
    const lower = line.toLowerCase();
    if (lower.includes('mexem')) {
      broker = 'MEXEM (Interactive Brokers)';
    } else if (lower.includes('interactive brokers') && !broker.includes('MEXEM')) {
      broker = 'Interactive Brokers';
    }

    // Period: "January 1, 2026 - December 31, 2026"
    const monthRange = line.match(
      /(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*(\d{4})\s*[-–]\s*(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*(\d{4})/i
    );
    if (monthRange && !periodLabel) {
      periodLabel = monthRange[0];
      reportYear = Number(monthRange[4]);
    }

    // ISO period: "2026-01-01 - 2026-12-31"
    const isoRange = line.match(/(\d{4}-\d{2}-\d{2})\s*[-–]\s*(\d{4}-\d{2}-\d{2})/);
    if (isoRange && !periodLabel) {
      periodLabel = isoRange[0];
      reportYear = Number(isoRange[2].slice(0, 4));
    }

    // Base Currency
    const baseCurrMatch = line.match(/Base\s+Currency\s+([A-Z]{3})/i);
    if (baseCurrMatch && KNOWN_CURRENCIES.has(baseCurrMatch[1].toUpperCase())) {
      baseCurrency = baseCurrMatch[1].toUpperCase();
    }

    // Account ID (mask middle digits for privacy)
    const acctMatch = line.match(/\b(U\d{5,10})\b/);
    if (acctMatch && !accountMasked) {
      const id = acctMatch[1];
      accountMasked = `${id.slice(0, 2)}***${id.slice(-3)}`;
    }
  }

  return { periodLabel, reportYear, broker, baseCurrency, accountMasked };
}

/**
 * Parses a single Trade row from an IBKR / MEXEM PDF table.
 */
function parseTradeRow(
  cells: string[],
  currentCurrency: string,
  currentAssetCategory: string,
  index: number
): BrokerTrade | null {
  const joined = cells.join(' ').trim();
  if (!joined) return null;
  if (/^(Total|Sub-?Total|Symbol|Stocks|Forex|Bonds|Equity|Options)/i.test(joined)) return null;

  // Locate the Date/Time token inside cells
  let dateIdx = -1;
  let dateStr = '';
  let timeStr = '';

  for (let i = 0; i < cells.length; i++) {
    const tok = cells[i].trim();
    const combinedMatch = tok.match(/^(\d{4}-\d{2}-\d{2})[,\s]+(\d{2}:\d{2}:\d{2})$/);
    if (combinedMatch) {
      dateIdx = i;
      dateStr = combinedMatch[1];
      timeStr = combinedMatch[2];
      break;
    }
    const dateOnlyMatch = tok.match(/^(\d{4}-\d{2}-\d{2}),?$/);
    if (dateOnlyMatch) {
      dateIdx = i;
      dateStr = dateOnlyMatch[1];
      if (i + 1 < cells.length && isTimeToken(cells[i + 1])) {
        timeStr = cells[i + 1].trim();
      }
      break;
    }
  }

  if (dateIdx < 1 || !dateStr) return null;

  // Symbol is formed by cell(s) before dateIdx
  const rawSymbol = cells.slice(0, dateIdx).join(' ').trim();
  const symbol = normalizeBrokerSymbol(rawSymbol);
  if (!symbol || isForexPair(symbol)) return null;
  if (currentAssetCategory.toLowerCase().includes('forex')) return null;

  // Skip options contracts like "NVDA 21JAN27 150 C" unless equity
  if (/^[A-Z]+\s+\d{2}[A-Z]{3}\d{2}\s+\d+/.test(rawSymbol.trim())) return null;

  // Extract remaining tokens after date (and optional separate time token)
  const afterStart = timeStr && isTimeToken(cells[dateIdx + 1] || '') ? dateIdx + 2 : dateIdx + 1;
  const trailing = cells.slice(afterStart).map((c) => c.trim()).filter(Boolean);

  // Extract numeric values in order, plus trailing IBKR trade code (e.g. "O", "C", "O;P", "C;F")
  const numbers: number[] = [];
  let code = '';

  for (const tok of trailing) {
    if (isNumericToken(tok)) {
      numbers.push(parseBrokerNumber(tok));
    } else if (/^[A-Za-z]{1,4}(;[A-Za-z]{1,4})*$/.test(tok)) {
      code = tok;
    }
  }

  // IBKR Trades columns: Quantity, T. Price, C. Price, Proceeds, Comm/Fee, Basis, Realized P/L, MTM P/L
  // Minimum needed: Quantity, T. Price
  if (numbers.length < 2) return null;

  const rawQty = numbers[0];
  if (rawQty === 0) return null;

  const type: 'BUY' | 'SELL' = rawQty > 0 ? 'BUY' : 'SELL';
  const quantity = Math.abs(rawQty);
  const price = Math.abs(numbers[1]);

  let proceeds = 0;
  let commission = 0;
  let basis = 0;
  let realizedPL = 0;

  if (numbers.length >= 7) {
    // Full IBKR layout: Qty(0), T.Price(1), C.Price(2), Proceeds(3), Comm/Fee(4), Basis(5), Realized P/L(6), [MTM P/L(7)]
    proceeds = numbers[3];
    commission = numbers[4];
    basis = numbers[5];
    realizedPL = numbers[6];
  } else if (numbers.length === 6) {
    // Layout without C.Price: Qty(0), T.Price(1), Proceeds(2), Comm/Fee(3), Basis(4), Realized P/L(5)
    proceeds = numbers[2];
    commission = numbers[3];
    basis = numbers[4];
    realizedPL = numbers[5];
  } else if (numbers.length === 5) {
    // Layout: Qty(0), T.Price(1), Proceeds(2), Comm/Fee(3), Realized P/L(4)
    proceeds = numbers[2];
    commission = numbers[3];
    realizedPL = numbers[4];
  } else if (numbers.length >= 3) {
    proceeds = numbers[2];
    if (numbers.length >= 4) commission = numbers[3];
  }

  if (proceeds === 0) {
    proceeds = type === 'BUY' ? -(quantity * price) : quantity * price;
  }

  return {
    id: `mexem-trade-${dateStr}-${symbol}-${index}`,
    symbol,
    date: dateStr,
    dateTime: timeStr ? `${dateStr} ${timeStr}` : dateStr,
    type,
    quantity,
    price,
    proceeds,
    commission,
    basis,
    realizedPL,
    code,
    currency: currentCurrency,
    assetCategory: currentAssetCategory || 'Stocks',
  };
}

/**
 * Parses a single Open Positions row from an IBKR / MEXEM PDF table.
 */
function parseOpenPositionRow(
  cells: string[],
  currentCurrency: string,
  currentAssetCategory: string
): BrokerOpenPosition | null {
  const joined = cells.join(' ').trim();
  if (!joined) return null;
  if (/^(Total|Sub-?Total|Symbol|Stocks|Forex|Bonds|Equity|Options)/i.test(joined)) return null;
  if (currentAssetCategory.toLowerCase().includes('forex')) return null;

  // Find first numeric cell index
  let firstNumIdx = -1;
  for (let i = 1; i < cells.length; i++) {
    if (isNumericToken(cells[i])) {
      firstNumIdx = i;
      break;
    }
  }
  if (firstNumIdx < 1) return null;

  const rawSymbol = cells.slice(0, firstNumIdx).join(' ').trim();
  const symbol = normalizeBrokerSymbol(rawSymbol);
  if (!symbol || isForexPair(symbol) || symbol.length > 10) return null;

  const numbers = cells
    .slice(firstNumIdx)
    .filter((c) => isNumericToken(c))
    .map((c) => parseBrokerNumber(c));

  // Standard IBKR Open Positions columns:
  // Quantity(0), Mult(1), Cost Price(2), Cost Basis(3), Close Price(4), Value(5), Unrealized P/L(6)
  // Sometimes Mult is omitted:
  // Quantity(0), Cost Price(1), Cost Basis(2), Close Price(3), Value(4), Unrealized P/L(5)
  if (numbers.length < 5) return null;

  const quantity = numbers[0];
  if (quantity === 0) return null;

  let costPrice = 0;
  let costBasis = 0;
  let closePrice = 0;
  let marketValue = 0;
  let unrealizedPL = 0;

  if (numbers.length >= 7 && numbers[1] === 1) {
    costPrice = numbers[2];
    costBasis = numbers[3];
    closePrice = numbers[4];
    marketValue = numbers[5];
    unrealizedPL = numbers[6];
  } else if (numbers.length >= 6) {
    costPrice = numbers[1];
    costBasis = numbers[2];
    closePrice = numbers[3];
    marketValue = numbers[4];
    unrealizedPL = numbers[5];
  } else {
    costPrice = numbers[1];
    costBasis = numbers[2];
    closePrice = numbers[3];
    marketValue = numbers[4];
    unrealizedPL = marketValue - costBasis;
  }

  return {
    symbol,
    quantity,
    costPrice,
    costBasis,
    closePrice,
    marketValue,
    unrealizedPL,
    currency: currentCurrency,
    assetCategory: currentAssetCategory || 'Stocks',
  };
}

/**
 * Parses a Dividend or Withholding Tax row: Date | Description | Amount
 */
function parseCashEventRow(
  cells: string[],
  currentCurrency: string
): { date: string; description: string; amount: number; currency: string } | null {
  const joined = cells.join(' ').trim();
  if (!joined) return null;
  if (/^(Total|Sub-?Total|Date|Description|Amount)/i.test(joined)) return null;

  const firstCell = cells[0]?.trim() || '';
  const dateMatch = firstCell.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!dateMatch) return null;
  const date = dateMatch[1];

  // Find last numeric cell as Amount
  let amountIdx = -1;
  for (let i = cells.length - 1; i >= 1; i--) {
    if (isNumericToken(cells[i])) {
      amountIdx = i;
      break;
    }
  }
  if (amountIdx < 1) return null;

  const amount = parseBrokerNumber(cells[amountIdx]);
  const descParts = [];
  const restOfFirst = firstCell.slice(date.length).trim();
  if (restOfFirst) descParts.push(restOfFirst);
  for (let i = 1; i < amountIdx; i++) {
    if (cells[i].trim()) descParts.push(cells[i].trim());
  }
  const description = descParts.join(' ').trim();

  return { date, description, amount, currency: currentCurrency };
}

function finalizeReport(
  meta: {
    fileName: string;
    broker: string;
    periodLabel: string;
    reportYear: number | null;
    baseCurrency: string;
    accountMasked?: string;
    rawRowCount: number;
  },
  trades: BrokerTrade[],
  rawDividends: Array<{
    date: string;
    symbol: string;
    isin?: string;
    description: string;
    grossAmount: number;
    perShare?: number;
    currency: string;
  }>,
  withholdingTaxes: BrokerWithholdingTax[],
  openPositions: BrokerOpenPosition[],
  sectionsDetected: Set<string>,
  warnings: string[]
): ParsedBrokerReport {
  // Sort trades chronologically (oldest first)
  const sortedTrades = [...trades].sort((a, b) => a.dateTime.localeCompare(b.dateTime));

  // Match withholding taxes to dividends by (symbol, date)
  const taxPool = withholdingTaxes.map((t) => ({ ...t, matched: false }));
  const dividends: BrokerDividend[] = rawDividends
    .map((d, idx) => {
      let withheld = 0;
      for (const tax of taxPool) {
        if (!tax.matched && tax.symbol === d.symbol && tax.date === d.date) {
          withheld += tax.amount;
          tax.matched = true;
        }
      }
      return {
        id: `mexem-div-${d.date}-${d.symbol}-${idx}`,
        symbol: d.symbol,
        isin: d.isin,
        date: d.date,
        description: d.description,
        grossAmount: d.grossAmount,
        withholdingTax: withheld,
        netAmount: d.grossAmount + withheld,
        perShare: d.perShare,
        currency: d.currency,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const sortedTaxes = [...withholdingTaxes].sort((a, b) => a.date.localeCompare(b.date));

  // Infer report year if not explicitly in header
  let reportYear = meta.reportYear;
  if (!reportYear) {
    const yearCounts = new Map<number, number>();
    for (const t of sortedTrades) {
      const y = Number(t.date.slice(0, 4));
      if (y >= 2000 && y <= 2100) yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
    }
    for (const d of dividends) {
      const y = Number(d.date.slice(0, 4));
      if (y >= 2000 && y <= 2100) yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
    }
    let bestYear = new Date().getFullYear();
    let bestCount = -1;
    yearCounts.forEach((cnt, yr) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestYear = yr;
      }
    });
    reportYear = bestYear;
  }

  // Build unified chronological timeline
  const timeline: BrokerTimelineEvent[] = [
    ...sortedTrades.map((t) => ({
      id: t.id,
      date: t.date,
      dateTime: t.dateTime,
      kind: t.type as 'BUY' | 'SELL',
      symbol: t.symbol,
      quantity: t.quantity,
      price: t.price,
      amount: t.proceeds,
      realizedPL: t.realizedPL,
      commission: t.commission,
      description: t.code ? `Code: ${t.code}` : undefined,
      currency: t.currency,
    })),
    ...dividends.map((d) => ({
      id: d.id,
      date: d.date,
      dateTime: `${d.date} 23:59:00`,
      kind: 'DIVIDEND' as const,
      symbol: d.symbol,
      amount: d.grossAmount,
      description: d.description,
      currency: d.currency,
    })),
    ...sortedTaxes.map((tx) => ({
      id: tx.id,
      date: tx.date,
      dateTime: `${tx.date} 23:59:30`,
      kind: 'TAX' as const,
      symbol: tx.symbol,
      amount: tx.amount,
      description: tx.description,
      currency: tx.currency,
    })),
  ].sort((a, b) => a.dateTime.localeCompare(b.dateTime));

  // Summary metrics
  const buyCount = sortedTrades.filter((t) => t.type === 'BUY').length;
  const sellCount = sortedTrades.filter((t) => t.type === 'SELL').length;
  const totalCommissions = sortedTrades.reduce((s, t) => s + t.commission, 0);

  let soldAtProfitTotal = 0;
  let soldAtLossTotal = 0;
  for (const t of sortedTrades) {
    if (t.realizedPL > 0.0001) soldAtProfitTotal += t.realizedPL;
    else if (t.realizedPL < -0.0001) soldAtLossTotal += t.realizedPL;
  }
  const netRealizedTradesPL = soldAtProfitTotal + soldAtLossTotal;
  const grossDividendsTotal = dividends.reduce((s, d) => s + d.grossAmount, 0);
  const withholdingTaxTotal = sortedTaxes.reduce((s, tx) => s + tx.amount, 0);
  const netDividendsTotal = grossDividendsTotal + withholdingTaxTotal;

  if (sortedTrades.length === 0 && dividends.length === 0 && openPositions.length === 0) {
    warnings.push(
      'No Trades, Dividends, or Open Positions rows could be recognized. Make sure this is an English MEXEM / Interactive Brokers Activity Statement (PDF or CSV).'
    );
  }

  return {
    id: `report-${reportYear}-${Date.now()}`,
    fileName: meta.fileName,
    uploadedAt: new Date().toISOString(),
    broker: meta.broker,
    periodLabel: meta.periodLabel || `Calendar Year ${reportYear}`,
    reportYear,
    baseCurrency: meta.baseCurrency,
    accountMasked: meta.accountMasked,
    trades: sortedTrades,
    dividends,
    withholdingTaxes: sortedTaxes,
    openPositions,
    timeline,
    summary: {
      totalTrades: sortedTrades.length,
      buyCount,
      sellCount,
      totalCommissions,
      soldAtProfitTotal,
      soldAtLossTotal,
      netRealizedTradesPL,
      grossDividendsTotal,
      withholdingTaxTotal,
      netDividendsTotal,
      bottomLineNet: netRealizedTradesPL + netDividendsTotal,
      bottomLineGross: netRealizedTradesPL + grossDividendsTotal,
    },
    sectionsDetected: Array.from(sectionsDetected),
    warnings,
    rawRowCount: meta.rawRowCount,
  };
}

/**
 * Parses coordinate-reconstructed rows extracted from a MEXEM (Interactive Brokers) Activity Statement PDF.
 */
export function parseMexemStatementRows(rows: string[][], fileName: string = 'statement.pdf'): ParsedBrokerReport {
  const meta = detectPeriodAndYear(rows);
  const trades: BrokerTrade[] = [];
  const rawDividends: Array<{
    date: string;
    symbol: string;
    isin?: string;
    description: string;
    grossAmount: number;
    perShare?: number;
    currency: string;
  }> = [];
  const withholdingTaxes: BrokerWithholdingTax[] = [];
  const openPositions: BrokerOpenPosition[] = [];
  const sectionsDetected = new Set<string>();
  const warnings: string[] = [];

  let currentSection = '';
  let currentAssetCategory = 'Stocks';
  let currentCurrency = meta.baseCurrency || 'USD';

  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].map((c) => c.trim()).filter(Boolean);
    if (cells.length === 0) continue;

    const rowText = cells.join(' ');

    // 1. Top-level section switch
    const detectedSection = detectTopLevelSection(rowText);
    if (detectedSection) {
      currentSection = detectedSection;
      sectionsDetected.add(detectedSection);
      currentAssetCategory = 'Stocks';
      continue;
    }

    // 2. Asset category subheaders inside Trades / Open Positions
    if (
      /^(Stocks|Equity and Index Options|Options|Forex|Bonds|Futures|Mutual Funds|Warrants)$/i.test(
        rowText
      )
    ) {
      currentAssetCategory = rowText;
      continue;
    }

    // 3. Currency subheaders (e.g. "USD", "EUR", "ILS")
    if (cells.length === 1 && KNOWN_CURRENCIES.has(cells[0].toUpperCase())) {
      currentCurrency = cells[0].toUpperCase();
      continue;
    }

    // 4. Parse rows per active section
    if (currentSection === 'Trades') {
      const trade = parseTradeRow(cells, currentCurrency, currentAssetCategory, trades.length);
      if (trade) trades.push(trade);
    } else if (
      currentSection === 'Dividends' ||
      currentSection === 'Payment In Lieu of Dividends'
    ) {
      const ev = parseCashEventRow(cells, currentCurrency);
      if (ev && ev.amount !== 0) {
        const { symbol, isin, perShare } = extractSymbolFromDividendDesc(ev.description);
        if (symbol) {
          rawDividends.push({
            date: ev.date,
            symbol,
            isin,
            description: ev.description,
            grossAmount: ev.amount,
            perShare,
            currency: ev.currency,
          });
        }
      }
    } else if (currentSection === 'Withholding Tax') {
      const ev = parseCashEventRow(cells, currentCurrency);
      if (ev && ev.amount !== 0) {
        const { symbol } = extractSymbolFromDividendDesc(ev.description);
        if (symbol) {
          withholdingTaxes.push({
            id: `mexem-tax-${ev.date}-${symbol}-${withholdingTaxes.length}`,
            symbol,
            date: ev.date,
            description: ev.description,
            amount: ev.amount,
            currency: ev.currency,
          });
        }
      }
    } else if (currentSection === 'Open Positions') {
      const pos = parseOpenPositionRow(cells, currentCurrency, currentAssetCategory);
      if (pos) openPositions.push(pos);
    }
  }

  return finalizeReport(
    { ...meta, fileName, rawRowCount: rows.length },
    trades,
    rawDividends,
    withholdingTaxes,
    openPositions,
    sectionsDetected,
    warnings
  );
}

/**
 * Splits a single CSV line respecting quoted commas.
 */
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses a standard MEXEM / Interactive Brokers Activity Statement CSV export.
 */
export function parseMexemCsv(csvText: string, fileName: string = 'statement.csv'): ParsedBrokerReport {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  const trades: BrokerTrade[] = [];
  const rawDividends: Array<{
    date: string;
    symbol: string;
    isin?: string;
    description: string;
    grossAmount: number;
    perShare?: number;
    currency: string;
  }> = [];
  const withholdingTaxes: BrokerWithholdingTax[] = [];
  const openPositions: BrokerOpenPosition[] = [];
  const sectionsDetected = new Set<string>();
  const warnings: string[] = [];

  let periodLabel = '';
  let reportYear: number | null = null;
  let broker = 'MEXEM (Interactive Brokers)';
  let baseCurrency = 'USD';
  let accountMasked: string | undefined;

  const headersBySection: Record<string, string[]> = {};

  for (const line of lines) {
    const cols = splitCsvLine(line);
    if (cols.length < 3) continue;

    const section = cols[0];
    const discriminator = cols[1];

    if (discriminator === 'Header') {
      headersBySection[section] = cols.slice(2);
      sectionsDetected.add(section);
      continue;
    }

    if (discriminator !== 'Data') continue;
    sectionsDetected.add(section);

    const headers = headersBySection[section] || [];
    const dataCols = cols.slice(2);
    const getCol = (name: string): string => {
      const idx = headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
      return idx >= 0 && idx < dataCols.length ? dataCols[idx] : '';
    };

    if (section === 'Statement') {
      const fieldName = dataCols[0] || '';
      const fieldVal = dataCols[1] || '';
      if (/period/i.test(fieldName)) {
        periodLabel = fieldVal;
        const yrMatch = fieldVal.match(/(\d{4})\s*$/);
        if (yrMatch) reportYear = Number(yrMatch[1]);
      }
      if (/broker/i.test(fieldName) && fieldVal) {
        broker = fieldVal;
      }
    } else if (section === 'Account Information') {
      const fieldName = dataCols[0] || '';
      const fieldVal = dataCols[1] || '';
      if (/base\s+currency/i.test(fieldName) && KNOWN_CURRENCIES.has(fieldVal.toUpperCase())) {
        baseCurrency = fieldVal.toUpperCase();
      }
      if (/account/i.test(fieldName) && /^U\d{5,}/i.test(fieldVal)) {
        accountMasked = `${fieldVal.slice(0, 2)}***${fieldVal.slice(-3)}`;
      }
    } else if (section === 'Trades') {
      const dataDisc = getCol('DataDiscriminator') || dataCols[0];
      if (dataDisc && dataDisc !== 'Order' && dataDisc !== 'Trade') continue;

      const assetCategory = getCol('Asset Category') || 'Stocks';
      if (assetCategory.toLowerCase().includes('forex') || assetCategory.toLowerCase().includes('option')) {
        continue;
      }

      const symbol = normalizeBrokerSymbol(getCol('Symbol'));
      const rawDateTime = getCol('Date/Time');
      const dateMatch = rawDateTime.match(/(\d{4}-\d{2}-\d{2})/);
      if (!symbol || !dateMatch || isForexPair(symbol)) continue;

      const rawQty = parseBrokerNumber(getCol('Quantity'));
      if (rawQty === 0) continue;

      const type: 'BUY' | 'SELL' = rawQty > 0 ? 'BUY' : 'SELL';
      const quantity = Math.abs(rawQty);
      const price = Math.abs(parseBrokerNumber(getCol('T. Price')));
      const proceeds = parseBrokerNumber(getCol('Proceeds'));
      const commission = parseBrokerNumber(getCol('Comm/Fee'));
      const basis = parseBrokerNumber(getCol('Basis'));
      const realizedPL = parseBrokerNumber(getCol('Realized P/L'));
      const code = getCol('Code');
      const currency = getCol('Currency') || baseCurrency;

      trades.push({
        id: `mexem-csv-trade-${dateMatch[1]}-${symbol}-${trades.length}`,
        symbol,
        date: dateMatch[1],
        dateTime: rawDateTime.replace(',', '').trim(),
        type,
        quantity,
        price,
        proceeds: proceeds || (type === 'BUY' ? -(quantity * price) : quantity * price),
        commission,
        basis,
        realizedPL,
        code,
        currency,
        assetCategory,
      });
    } else if (section === 'Dividends' || section === 'Payment In Lieu of Dividends') {
      const currency = getCol('Currency') || dataCols[0] || baseCurrency;
      if (/^total/i.test(currency)) continue;
      const dateStr = getCol('Date') || dataCols[1] || '';
      const dateMatch = dateStr.match(/(\d{4}-\d{2}-\d{2})/);
      if (!dateMatch) continue;
      const desc = getCol('Description') || dataCols[2] || '';
      const amount = parseBrokerNumber(getCol('Amount') || dataCols[3]);
      if (amount === 0) continue;

      const { symbol, isin, perShare } = extractSymbolFromDividendDesc(desc);
      if (symbol) {
        rawDividends.push({
          date: dateMatch[1],
          symbol,
          isin,
          description: desc,
          grossAmount: amount,
          perShare,
          currency: KNOWN_CURRENCIES.has(currency.toUpperCase()) ? currency.toUpperCase() : baseCurrency,
        });
      }
    } else if (section === 'Withholding Tax') {
      const currency = getCol('Currency') || dataCols[0] || baseCurrency;
      if (/^total/i.test(currency)) continue;
      const dateStr = getCol('Date') || dataCols[1] || '';
      const dateMatch = dateStr.match(/(\d{4}-\d{2}-\d{2})/);
      if (!dateMatch) continue;
      const desc = getCol('Description') || dataCols[2] || '';
      const amount = parseBrokerNumber(getCol('Amount') || dataCols[3]);
      if (amount === 0) continue;

      const { symbol } = extractSymbolFromDividendDesc(desc);
      if (symbol) {
        withholdingTaxes.push({
          id: `mexem-csv-tax-${dateMatch[1]}-${symbol}-${withholdingTaxes.length}`,
          symbol,
          date: dateMatch[1],
          description: desc,
          amount,
          currency: KNOWN_CURRENCIES.has(currency.toUpperCase()) ? currency.toUpperCase() : baseCurrency,
        });
      }
    } else if (section === 'Open Positions') {
      const dataDisc = getCol('DataDiscriminator');
      if (dataDisc && dataDisc !== 'Summary') continue;
      const assetCategory = getCol('Asset Category') || 'Stocks';
      if (assetCategory.toLowerCase().includes('forex') || assetCategory.toLowerCase().includes('option')) {
        continue;
      }
      const symbol = normalizeBrokerSymbol(getCol('Symbol'));
      if (!symbol || isForexPair(symbol)) continue;
      const quantity = parseBrokerNumber(getCol('Quantity'));
      if (quantity === 0) continue;

      openPositions.push({
        symbol,
        quantity,
        costPrice: parseBrokerNumber(getCol('Cost Price')),
        costBasis: parseBrokerNumber(getCol('Cost Basis')),
        closePrice: parseBrokerNumber(getCol('Close Price')),
        marketValue: parseBrokerNumber(getCol('Value')),
        unrealizedPL: parseBrokerNumber(getCol('Unrealized P/L')),
        currency: getCol('Currency') || baseCurrency,
        assetCategory,
      });
    }
  }

  return finalizeReport(
    { fileName, broker, periodLabel, reportYear, baseCurrency, accountMasked, rawRowCount: lines.length },
    trades,
    rawDividends,
    withholdingTaxes,
    openPositions,
    sectionsDetected,
    warnings
  );
}
