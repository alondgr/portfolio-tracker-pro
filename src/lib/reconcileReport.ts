import { extractCalendarYear, normalizeIsoDate } from './portfolioMath';
import { calculateCalendarYearRealizedPL, HoldingForRealizedPL } from './realizedPL';
import { normalizeBrokerSymbol, ParsedBrokerReport } from './mexemParser';

export type TradeDiscrepancyStatus =
  | 'MATCHED'
  | 'MISSING_IN_MANUAL'
  | 'EXTRA_IN_MANUAL'
  | 'QTY_MISMATCH'
  | 'PRICE_MISMATCH'
  | 'QTY_AND_PRICE_MISMATCH';

export interface TradeReconciliationItem {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  date: string;
  status: TradeDiscrepancyStatus;
  brokerQty?: number;
  brokerPrice?: number;
  brokerDate?: string;
  brokerFillsCount?: number;
  manualQty?: number;
  manualPrice?: number;
  manualDate?: string;
  qtyDelta: number;    // broker - manual
  priceDelta: number;  // broker - manual
  note: string;
}

export type PositionDiscrepancyStatus =
  | 'MATCHED'
  | 'MISSING_IN_MANUAL'
  | 'EXTRA_IN_MANUAL'
  | 'QTY_MISMATCH'
  | 'COST_MISMATCH';

export interface PositionReconciliationItem {
  symbol: string;
  status: PositionDiscrepancyStatus;
  brokerQty: number;
  manualQty: number;
  qtyDelta: number;
  brokerCostPrice: number;
  manualAvgPrice: number;
  costDelta: number;
  currency: string;
  note: string;
}

export interface DividendReconciliationItem {
  symbol: string;
  brokerGross: number;
  brokerTax: number;
  brokerNet: number;
  manualGross: number;
  deltaVsGross: number; // brokerGross - manualGross
  deltaVsNet: number;   // brokerNet - manualGross
  hasDiscrepancy: boolean;
}

export interface ReconciliationResult {
  year: number;
  trades: TradeReconciliationItem[];
  positions: PositionReconciliationItem[];
  dividends: DividendReconciliationItem[];
  counts: {
    totalDiscrepancies: number;
    tradeDiscrepancies: number;
    missingInManual: number;
    extraInManual: number;
    mismatches: number;
    matchedTrades: number;
    positionDiscrepancies: number;
    dividendDiscrepancies: number;
  };
  totals: {
    brokerRealizedTradesPL: number;
    manualRealizedTradesPL: number;
    realizedTradesDelta: number;
    brokerGrossDividends: number;
    brokerNetDividends: number;
    manualDividends: number;
    dividendsGrossDelta: number;
    dividendsNetDelta: number;
    brokerBottomLineNet: number;
    manualBottomLine: number;
    bottomLineDelta: number;
  };
}

interface GroupedTrade {
  key: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  date: string;
  quantity: number;
  weightedPrice: number;
  fillsCount: number;
}

function dayDiffAbs(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00Z`).getTime();
  const b = new Date(`${dateB}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 9999;
  return Math.abs(a - b) / (1000 * 60 * 60 * 24);
}

/**
 * Groups split fills on the same (symbol, type, date) into a single net execution
 * so IBKR's partial fills don't cause false-positive discrepancies against manual entries.
 */
function groupDailyTrades(
  items: Array<{ symbol: string; type: 'BUY' | 'SELL'; date: string; quantity: number; price: number }>
): GroupedTrade[] {
  const map = new Map<string, { symbol: string; type: 'BUY' | 'SELL'; date: string; totalQty: number; totalCost: number; fillsCount: number }>();

  for (const item of items) {
    const sym = normalizeBrokerSymbol(item.symbol);
    const key = `${sym}|${item.type}|${item.date}`;
    const existing = map.get(key);
    if (existing) {
      existing.totalQty += item.quantity;
      existing.totalCost += item.quantity * item.price;
      existing.fillsCount += 1;
    } else {
      map.set(key, {
        symbol: sym,
        type: item.type,
        date: item.date,
        totalQty: item.quantity,
        totalCost: item.quantity * item.price,
        fillsCount: 1,
      });
    }
  }

  return Array.from(map.entries()).map(([key, v]) => ({
    key,
    symbol: v.symbol,
    type: v.type,
    date: v.date,
    quantity: v.totalQty,
    weightedPrice: v.totalQty > 0 ? v.totalCost / v.totalQty : 0,
    fillsCount: v.fillsCount,
  }));
}

export interface ManualHoldingSnapshot extends HoldingForRealizedPL {
  quantity?: number;
  avgBuyPrice?: number;
}

/**
 * Pure read-only reconciliation engine comparing a parsed MEXEM (IBKR) yearly PDF/CSV report
 * against the user's manual portfolio data for that calendar year. Never mutates any inputs.
 */
export function reconcileBrokerReport(
  report: ParsedBrokerReport,
  manualHoldings: ManualHoldingSnapshot[],
  convertValue: (val: number, fromCurrency?: string) => number = (v) => v
): ReconciliationResult {
  const year = report.reportYear;

  // 1. Group broker trades in report year
  const brokerGrouped = groupDailyTrades(
    report.trades
      .filter((t) => extractCalendarYear(t.date) === year)
      .map((t) => ({
        symbol: t.symbol,
        type: t.type,
        date: t.date,
        quantity: t.quantity,
        price: t.price,
      }))
  );

  // 2. Group manual BUY / SELL transactions in report year
  const manualRawTrades: Array<{ symbol: string; type: 'BUY' | 'SELL'; date: string; quantity: number; price: number }> = [];
  for (const h of manualHoldings) {
    const sym = normalizeBrokerSymbol(h.symbol);
    if (!Array.isArray(h.transactions)) continue;
    for (const t of h.transactions) {
      if (t.type !== 'BUY' && t.type !== 'SELL') continue;
      if (extractCalendarYear(t.date) !== year) continue;
      const qty = Math.abs(Number(t.quantity) || 0);
      const price = Math.abs(Number(t.price) || 0);
      if (qty <= 0) continue;
      manualRawTrades.push({
        symbol: sym,
        type: t.type,
        date: normalizeIsoDate(t.date),
        quantity: qty,
        price,
      });
    }
  }
  const manualGrouped = groupDailyTrades(manualRawTrades);

  // Match broker grouped trades to manual grouped trades (±1 calendar day tolerance)
  const usedManualIndices = new Set<number>();
  const tradeResults: TradeReconciliationItem[] = [];

  for (let bIdx = 0; bIdx < brokerGrouped.length; bIdx++) {
    const b = brokerGrouped[bIdx];
    let bestIdx = -1;
    let bestScore = Infinity;

    for (let mIdx = 0; mIdx < manualGrouped.length; mIdx++) {
      if (usedManualIndices.has(mIdx)) continue;
      const m = manualGrouped[mIdx];
      if (m.symbol !== b.symbol || m.type !== b.type) continue;

      const dDiff = dayDiffAbs(b.date, m.date);
      if (dDiff > 1.5) continue; // ±1 day tolerance for ET vs local/UTC date shift

      const qtyDiff = Math.abs(b.quantity - m.quantity);
      const priceDiff = Math.abs(b.weightedPrice - m.weightedPrice);
      const score = dDiff * 1000 + qtyDiff * 100 + priceDiff;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = mIdx;
      }
    }

    if (bestIdx === -1) {
      tradeResults.push({
        id: `disc-missing-${b.symbol}-${b.date}-${bIdx}`,
        symbol: b.symbol,
        type: b.type,
        date: b.date,
        status: 'MISSING_IN_MANUAL',
        brokerQty: b.quantity,
        brokerPrice: b.weightedPrice,
        brokerDate: b.date,
        brokerFillsCount: b.fillsCount,
        qtyDelta: b.quantity,
        priceDelta: b.weightedPrice,
        note: `Executed in MEXEM (${b.quantity} @ ${b.weightedPrice.toFixed(2)}) but not logged in your manual portfolio.`,
      });
    } else {
      usedManualIndices.add(bestIdx);
      const m = manualGrouped[bestIdx];
      const qtyDelta = b.quantity - m.quantity;
      const priceDelta = b.weightedPrice - m.weightedPrice;
      const qtyMismatch = Math.abs(qtyDelta) > 0.005;
      const priceTolerance = Math.max(0.05, b.weightedPrice * 0.005); // 0.5% or $0.05
      const priceMismatch = Math.abs(priceDelta) > priceTolerance;

      let status: TradeDiscrepancyStatus = 'MATCHED';
      let note = 'Matches your manual entry.';
      if (qtyMismatch && priceMismatch) {
        status = 'QTY_AND_PRICE_MISMATCH';
        note = `Both shares (Δ ${qtyDelta > 0 ? '+' : ''}${qtyDelta.toFixed(4)}) and execution price (Δ ${priceDelta > 0 ? '+' : ''}${priceDelta.toFixed(2)}) differ.`;
      } else if (qtyMismatch) {
        status = 'QTY_MISMATCH';
        note = `Share count differs by ${qtyDelta > 0 ? '+' : ''}${qtyDelta.toFixed(4)} shares.`;
      } else if (priceMismatch) {
        status = 'PRICE_MISMATCH';
        note = `Execution price differs by ${priceDelta > 0 ? '+' : ''}${priceDelta.toFixed(2)} per share.`;
      }

      tradeResults.push({
        id: `disc-pair-${b.symbol}-${b.date}-${bIdx}`,
        symbol: b.symbol,
        type: b.type,
        date: b.date,
        status,
        brokerQty: b.quantity,
        brokerPrice: b.weightedPrice,
        brokerDate: b.date,
        brokerFillsCount: b.fillsCount,
        manualQty: m.quantity,
        manualPrice: m.weightedPrice,
        manualDate: m.date,
        qtyDelta,
        priceDelta,
        note,
      });
    }
  }

  // Remaining manual trades not found in MEXEM report
  for (let mIdx = 0; mIdx < manualGrouped.length; mIdx++) {
    if (usedManualIndices.has(mIdx)) continue;
    const m = manualGrouped[mIdx];
    tradeResults.push({
      id: `disc-extra-${m.symbol}-${m.date}-${mIdx}`,
      symbol: m.symbol,
      type: m.type,
      date: m.date,
      status: 'EXTRA_IN_MANUAL',
      manualQty: m.quantity,
      manualPrice: m.weightedPrice,
      manualDate: m.date,
      qtyDelta: -m.quantity,
      priceDelta: -m.weightedPrice,
      note: `Logged manually (${m.quantity} @ ${m.weightedPrice.toFixed(2)}) in ${year}, but not found in MEXEM report.`,
    });
  }

  tradeResults.sort((a, b) => a.date.localeCompare(b.date));

  // 3. Reconcile Year-End Open Positions (when present in report)
  const positions: PositionReconciliationItem[] = [];
  if (report.openPositions.length > 0) {
    const brokerPosMap = new Map<string, { qty: number; costPrice: number; currency: string }>();
    for (const p of report.openPositions) {
      const sym = normalizeBrokerSymbol(p.symbol);
      const prev = brokerPosMap.get(sym);
      if (prev) {
        const totalQty = prev.qty + p.quantity;
        const avgCost =
          totalQty > 0 ? (prev.qty * prev.costPrice + p.quantity * p.costPrice) / totalQty : 0;
        brokerPosMap.set(sym, { qty: totalQty, costPrice: avgCost, currency: p.currency });
      } else {
        brokerPosMap.set(sym, { qty: p.quantity, costPrice: p.costPrice, currency: p.currency });
      }
    }

    const manualPosMap = new Map<string, { qty: number; avgPrice: number; currency: string }>();
    for (const h of manualHoldings) {
      const qty = Number(h.quantity) || 0;
      if (qty <= 0.0001) continue;
      const sym = normalizeBrokerSymbol(h.symbol);
      manualPosMap.set(sym, {
        qty,
        avgPrice: Number(h.avgBuyPrice) || 0,
        currency: h.currency || 'USD',
      });
    }

    const allPosSymbols = Array.from(new Set([...brokerPosMap.keys(), ...manualPosMap.keys()])).sort();
    for (const sym of allPosSymbols) {
      const b = brokerPosMap.get(sym);
      const m = manualPosMap.get(sym);
      const brokerQty = b?.qty || 0;
      const manualQty = m?.qty || 0;
      const brokerCostPrice = b?.costPrice || 0;
      const manualAvgPrice = m?.avgPrice || 0;
      const qtyDelta = brokerQty - manualQty;
      const costDelta = brokerCostPrice - manualAvgPrice;
      const currency = b?.currency || m?.currency || 'USD';

      let status: PositionDiscrepancyStatus = 'MATCHED';
      let note = 'Open share count & avg cost match.';

      if (b && !m) {
        status = 'MISSING_IN_MANUAL';
        note = `Held in MEXEM (${brokerQty} shares) but not currently open in manual portfolio.`;
      } else if (!b && m) {
        status = 'EXTRA_IN_MANUAL';
        note = `Open in manual portfolio (${manualQty} shares) but not listed in MEXEM year-end positions.`;
      } else if (Math.abs(qtyDelta) > 0.005) {
        status = 'QTY_MISMATCH';
        note = `Share count differs by ${qtyDelta > 0 ? '+' : ''}${qtyDelta.toFixed(4)} shares.`;
      } else if (
        brokerCostPrice > 0 &&
        manualAvgPrice > 0 &&
        Math.abs(costDelta) > Math.max(0.25, brokerCostPrice * 0.01)
      ) {
        status = 'COST_MISMATCH';
        note = `Avg cost differs by ${costDelta > 0 ? '+' : ''}${costDelta.toFixed(2)}/sh (commissions or FX basis).`;
      }

      positions.push({
        symbol: sym,
        status,
        brokerQty,
        manualQty,
        qtyDelta,
        brokerCostPrice,
        manualAvgPrice,
        costDelta,
        currency,
        note,
      });
    }
  }

  // 4. Reconcile Dividends & Annual Realized P/L
  const manualYearReport = calculateCalendarYearRealizedPL(manualHoldings, year, convertValue);

  const brokerDivBySym = new Map<string, { gross: number; tax: number; net: number }>();
  for (const d of report.dividends) {
    const sym = normalizeBrokerSymbol(d.symbol);
    const gross = convertValue(d.grossAmount, d.currency);
    const tax = convertValue(d.withholdingTax, d.currency);
    const prev = brokerDivBySym.get(sym) || { gross: 0, tax: 0, net: 0 };
    brokerDivBySym.set(sym, {
      gross: prev.gross + gross,
      tax: prev.tax + tax,
      net: prev.net + gross + tax,
    });
  }
  // Account for any unmatched withholding taxes in symbol map
  for (const tx of report.withholdingTaxes) {
    const sym = normalizeBrokerSymbol(tx.symbol);
    const hasMatchInDiv = report.dividends.some((d) => d.symbol === sym && d.date === tx.date);
    if (!hasMatchInDiv) {
      const tax = convertValue(tx.amount, tx.currency);
      const prev = brokerDivBySym.get(sym) || { gross: 0, tax: 0, net: 0 };
      brokerDivBySym.set(sym, { gross: prev.gross, tax: prev.tax + tax, net: prev.net + tax });
    }
  }

  const manualDivBySym = new Map<string, number>();
  for (const d of manualYearReport.dividends) {
    const sym = normalizeBrokerSymbol(d.symbol);
    manualDivBySym.set(sym, (manualDivBySym.get(sym) || 0) + d.totalPayout);
  }

  const allDivSymbols = Array.from(new Set([...brokerDivBySym.keys(), ...manualDivBySym.keys()])).sort();
  const dividends: DividendReconciliationItem[] = allDivSymbols.map((sym) => {
    const b = brokerDivBySym.get(sym) || { gross: 0, tax: 0, net: 0 };
    const manualGross = manualDivBySym.get(sym) || 0;
    const deltaVsGross = b.gross - manualGross;
    const deltaVsNet = b.net - manualGross;
    const hasDiscrepancy = Math.abs(deltaVsGross) > 0.5 && Math.abs(deltaVsNet) > 0.5;
    return {
      symbol: sym,
      brokerGross: b.gross,
      brokerTax: b.tax,
      brokerNet: b.net,
      manualGross,
      deltaVsGross,
      deltaVsNet,
      hasDiscrepancy,
    };
  });

  // Totals in selected currency
  const brokerRealizedTradesPL = report.trades.reduce(
    (sum, t) => sum + convertValue(t.realizedPL, t.currency),
    0
  );
  const brokerGrossDividends = report.dividends.reduce(
    (sum, d) => sum + convertValue(d.grossAmount, d.currency),
    0
  );
  const brokerWithholdingTax = report.withholdingTaxes.reduce(
    (sum, tx) => sum + convertValue(tx.amount, tx.currency),
    0
  );
  const brokerNetDividends = brokerGrossDividends + brokerWithholdingTax;
  const brokerBottomLineNet = brokerRealizedTradesPL + brokerNetDividends;

  const missingInManual = tradeResults.filter((t) => t.status === 'MISSING_IN_MANUAL').length;
  const extraInManual = tradeResults.filter((t) => t.status === 'EXTRA_IN_MANUAL').length;
  const mismatches = tradeResults.filter(
    (t) =>
      t.status === 'QTY_MISMATCH' ||
      t.status === 'PRICE_MISMATCH' ||
      t.status === 'QTY_AND_PRICE_MISMATCH'
  ).length;
  const matchedTrades = tradeResults.filter((t) => t.status === 'MATCHED').length;
  const tradeDiscrepancies = missingInManual + extraInManual + mismatches;
  const positionDiscrepancies = positions.filter((p) => p.status !== 'MATCHED').length;
  const dividendDiscrepancies = dividends.filter((d) => d.hasDiscrepancy).length;

  return {
    year,
    trades: tradeResults,
    positions,
    dividends,
    counts: {
      totalDiscrepancies: tradeDiscrepancies + positionDiscrepancies + dividendDiscrepancies,
      tradeDiscrepancies,
      missingInManual,
      extraInManual,
      mismatches,
      matchedTrades,
      positionDiscrepancies,
      dividendDiscrepancies,
    },
    totals: {
      brokerRealizedTradesPL,
      manualRealizedTradesPL: manualYearReport.netSalesPL,
      realizedTradesDelta: brokerRealizedTradesPL - manualYearReport.netSalesPL,
      brokerGrossDividends,
      brokerNetDividends,
      manualDividends: manualYearReport.dividendsTotal,
      dividendsGrossDelta: brokerGrossDividends - manualYearReport.dividendsTotal,
      dividendsNetDelta: brokerNetDividends - manualYearReport.dividendsTotal,
      brokerBottomLineNet,
      manualBottomLine: manualYearReport.bottomLine,
      bottomLineDelta: brokerBottomLineNet - manualYearReport.bottomLine,
    },
  };
}
