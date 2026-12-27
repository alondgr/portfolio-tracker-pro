import {
  computeHoldingMetrics,
  extractCalendarYear,
  normalizeIsoDate,
  RawTransaction,
} from './portfolioMath';

export interface RealizedSaleItem {
  id?: string;
  symbol: string;
  name: string;
  date: string;
  year: number;
  quantity: number;
  avgCost: number;
  sellPrice: number;
  costBasis: number;
  proceeds: number;
  realizedPL: number;
  returnPct: number;
  currency: string;
}

export interface RealizedDividendItem {
  symbol: string;
  name: string;
  date: string;
  year: number;
  shares: number;
  amountPerShare: number;
  totalPayout: number;
  currency: string;
}

export interface RealizedSymbolSummary {
  symbol: string;
  name: string;
  soldProfit: number;
  soldLoss: number;
  netSalesPL: number;
  dividends: number;
  bottomLine: number;
  salesCount: number;
  dividendCount: number;
}

export interface CalendarYearRealizedReport {
  year: number | 'ALL';
  soldAtProfitTotal: number;
  soldAtLossTotal: number;
  netSalesPL: number;
  dividendsTotal: number;
  bottomLine: number;
  totalProceeds: number;
  totalCostBasisSold: number;
  winningSalesCount: number;
  losingSalesCount: number;
  breakevenSalesCount: number;
  sales: RealizedSaleItem[];
  dividends: RealizedDividendItem[];
  bySymbol: RealizedSymbolSummary[];
}

export interface HoldingForRealizedPL {
  symbol: string;
  name?: string;
  currency?: string;
  transactions?: RawTransaction[];
  dividendHistory?: Array<{
    symbol?: string;
    date: string | Date;
    shares: number;
    amountPerShare: number;
    totalPayout: number;
    currency?: string;
  }>;
}

/**
 * Returns all calendar years that have either a SELL transaction or a received dividend,
 * always including `currentYear`, sorted newest first.
 */
export function getAvailableRealizedYears(
  holdings: HoldingForRealizedPL[],
  currentYear: number = new Date().getFullYear()
): number[] {
  const years = new Set<number>([currentYear]);

  for (const h of holdings) {
    if (Array.isArray(h.transactions)) {
      for (const t of h.transactions) {
        if (t.type === 'SELL' && t.date) {
          years.add(extractCalendarYear(t.date));
        }
      }
    }
    if (Array.isArray(h.dividendHistory)) {
      for (const d of h.dividendHistory) {
        if (d.date) {
          years.add(extractCalendarYear(d.date));
        }
      }
    }
  }

  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Computes the complete Realized Profit/Loss report for a given calendar year (or 'ALL'):
 * - Separates positions sold at a profit vs positions sold at a loss
 * - Sums all dividends received during that calendar year
 * - Computes the bottom line = Sold at Profit + Sold at Loss + Dividends Received
 */
export function calculateCalendarYearRealizedPL(
  holdings: HoldingForRealizedPL[],
  selectedYear: number | 'ALL',
  convertValue: (val: number, fromCurrency?: string) => number = (v) => v
): CalendarYearRealizedReport {
  const sales: RealizedSaleItem[] = [];
  const dividends: RealizedDividendItem[] = [];
  const symbolMap = new Map<string, RealizedSymbolSummary>();

  const ensureSymbol = (symbol: string, name: string): RealizedSymbolSummary => {
    let existing = symbolMap.get(symbol);
    if (!existing) {
      existing = {
        symbol,
        name,
        soldProfit: 0,
        soldLoss: 0,
        netSalesPL: 0,
        dividends: 0,
        bottomLine: 0,
        salesCount: 0,
        dividendCount: 0,
      };
      symbolMap.set(symbol, existing);
    }
    return existing;
  };

  for (const h of holdings) {
    const symbol = h.symbol;
    const name = h.name || h.symbol;
    const holdingCurrency = h.currency || 'USD';

    // 1. Replay transactions chronologically to extract exact per-sale realized P/L
    if (Array.isArray(h.transactions) && h.transactions.length > 0) {
      const { realizedSales } = computeHoldingMetrics(h.transactions);
      for (const s of realizedSales) {
        if (selectedYear !== 'ALL' && s.year !== selectedYear) continue;

        const avgCost = convertValue(s.avgCost, holdingCurrency);
        const sellPrice = convertValue(s.sellPrice, holdingCurrency);
        const costBasis = convertValue(s.costBasis, holdingCurrency);
        const proceeds = convertValue(s.proceeds, holdingCurrency);
        const realizedPL = convertValue(s.realizedPL, holdingCurrency);

        sales.push({
          id: s.id,
          symbol,
          name,
          date: s.date,
          year: s.year,
          quantity: s.quantity,
          avgCost,
          sellPrice,
          costBasis,
          proceeds,
          realizedPL,
          returnPct: s.returnPct,
          currency: holdingCurrency,
        });

        const symSummary = ensureSymbol(symbol, name);
        symSummary.salesCount += 1;
        if (realizedPL > 0) symSummary.soldProfit += realizedPL;
        else if (realizedPL < 0) symSummary.soldLoss += realizedPL;
        symSummary.netSalesPL += realizedPL;
        symSummary.bottomLine += realizedPL;
      }
    }

    // 2. Gather dividends received during the selected calendar year
    if (Array.isArray(h.dividendHistory) && h.dividendHistory.length > 0) {
      for (const d of h.dividendHistory) {
        const divYear = extractCalendarYear(d.date);
        if (selectedYear !== 'ALL' && divYear !== selectedYear) continue;

        const divCurrency = d.currency || holdingCurrency;
        const amountPerShare = convertValue(Number(d.amountPerShare) || 0, divCurrency);
        const totalPayout = convertValue(Number(d.totalPayout) || 0, divCurrency);

        dividends.push({
          symbol: d.symbol || symbol,
          name,
          date: normalizeIsoDate(d.date),
          year: divYear,
          shares: Number(d.shares) || 0,
          amountPerShare,
          totalPayout,
          currency: divCurrency,
        });

        const symSummary = ensureSymbol(symbol, name);
        symSummary.dividendCount += 1;
        symSummary.dividends += totalPayout;
        symSummary.bottomLine += totalPayout;
      }
    }
  }

  let soldAtProfitTotal = 0;
  let soldAtLossTotal = 0;
  let totalProceeds = 0;
  let totalCostBasisSold = 0;
  let winningSalesCount = 0;
  let losingSalesCount = 0;
  let breakevenSalesCount = 0;

  for (const s of sales) {
    totalProceeds += s.proceeds;
    totalCostBasisSold += s.costBasis;
    if (s.realizedPL > 0.0001) {
      soldAtProfitTotal += s.realizedPL;
      winningSalesCount += 1;
    } else if (s.realizedPL < -0.0001) {
      soldAtLossTotal += s.realizedPL;
      losingSalesCount += 1;
    } else {
      breakevenSalesCount += 1;
    }
  }

  const netSalesPL = soldAtProfitTotal + soldAtLossTotal;
  const dividendsTotal = dividends.reduce((sum, d) => sum + d.totalPayout, 0);
  const bottomLine = netSalesPL + dividendsTotal;

  sales.sort((a, b) => b.date.localeCompare(a.date));
  dividends.sort((a, b) => b.date.localeCompare(a.date));

  const bySymbol = Array.from(symbolMap.values()).sort(
    (a, b) => Math.abs(b.bottomLine) - Math.abs(a.bottomLine)
  );

  return {
    year: selectedYear,
    soldAtProfitTotal,
    soldAtLossTotal,
    netSalesPL,
    dividendsTotal,
    bottomLine,
    totalProceeds,
    totalCostBasisSold,
    winningSalesCount,
    losingSalesCount,
    breakevenSalesCount,
    sales,
    dividends,
    bySymbol,
  };
}
