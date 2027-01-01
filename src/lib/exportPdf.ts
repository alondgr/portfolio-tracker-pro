import { getRsiSignal } from './rsi';
import { calculateCalendarYearRealizedPL } from './realizedPL';
import { ParsedBrokerReport } from './mexemParser';
import { ReconciliationResult } from './reconcileReport';

export interface PortfolioPdfExportParams {
  holdings: any[];
  allHoldings?: any[]; // open + closed for Calendar-Year Realized P/L summary
  watchlist: any[];
  aiResults: any[];
  selectedCurrency: string;
  convertValue: (val: number, fromCurrency?: string) => number;
  totalMarketValue: number;
  totalCostBasis: number;
  totalUnrealizedPL: number;
  totalPortfolioDividends: number;
  totalDailyChange: number;
  avgYield: number;
  isFiltered?: boolean;
}

export interface BrokerReportPdfExportParams {
  report: ParsedBrokerReport;
  reconciliation: ReconciliationResult;
  selectedCurrency: string;
  convertValue: (val: number, fromCurrency?: string) => number;
}

/**
 * Formats currency using Helvetica-safe ASCII/Latin-1 symbols so built-in PDF fonts
 * never render garbled glyphs (e.g., uses "ILS " instead of "₪").
 */
export function formatPdfCurrency(
  value: number,
  currency: string = 'USD',
  noDecimals: boolean = false
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const upper = (currency || 'USD').toUpperCase();
  const prefix =
    upper === 'USD'
      ? '$'
      : upper === 'EUR'
      ? 'EUR '
      : upper === 'GBP'
      ? 'GBP '
      : upper === 'ILS'
      ? 'ILS '
      : `${upper} `;

  const formatted = Math.abs(safeVal).toLocaleString('en-US', {
    minimumFractionDigits: noDecimals ? 0 : 2,
    maximumFractionDigits: noDecimals ? 0 : 2,
  });

  return safeVal < 0 ? `-${prefix}${formatted}` : `${prefix}${formatted}`;
}

export function formatPdfSignedCurrency(
  value: number,
  currency: string = 'USD',
  noDecimals: boolean = false
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  if (Math.abs(safeVal) < 0.005) return formatPdfCurrency(0, currency, noDecimals);
  const base = formatPdfCurrency(Math.abs(safeVal), currency, noDecimals);
  return safeVal > 0 ? `+${base}` : `-${base}`;
}

function addPdfFooters(doc: any, label: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 36, pageHeight - 20);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 36, pageHeight - 20, { align: 'right' });
  }
}

function drawKpiBoxes(
  doc: any,
  boxes: Array<{ label: string; value: string; sub?: string; color?: [number, number, number] }>,
  startY: number
): number {
  const marginX = 36;
  const pageWidth = doc.internal.pageSize.getWidth();
  const gap = 10;
  const totalWidth = pageWidth - marginX * 2;
  const boxWidth = (totalWidth - gap * (boxes.length - 1)) / boxes.length;
  const boxHeight = 52;

  boxes.forEach((box, idx) => {
    const x = marginX + idx * (boxWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, startY, boxWidth, boxHeight, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label.toUpperCase(), x + 10, startY + 15);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    const [r, g, b] = box.color || [15, 23, 42];
    doc.setTextColor(r, g, b);
    doc.text(box.value, x + 10, startY + 33);

    if (box.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(box.sub, x + 10, startY + 45);
    }
  });

  return startY + boxHeight + 18;
}

/**
 * Generates and downloads a clean, multi-page Portfolio Statement PDF 100% locally in the browser.
 */
export async function exportPortfolioToPdf(params: PortfolioPdfExportParams): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const {
    holdings,
    allHoldings,
    watchlist,
    aiResults,
    selectedCurrency,
    convertValue,
    totalMarketValue,
    totalCostBasis,
    totalUnrealizedPL,
    totalPortfolioDividends,
    totalDailyChange,
    avgYield,
    isFiltered,
  } = params;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const dateStr = new Date().toISOString().split('T')[0];
  const displayDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  // Executive Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('Portfolio Tracker Pro — Portfolio Statement', 36, 33);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated: ${displayDate}   |   Currency: ${selectedCurrency}   |   View: ${
      isFiltered ? 'Filtered Assets' : 'All Portfolio Assets'
    }`,
    36,
    52
  );

  const openPlPct = totalCostBasis > 0 ? (totalUnrealizedPL / totalCostBasis) * 100 : 0;
  const dailyPct = totalMarketValue > 0 ? (totalDailyChange / totalMarketValue) * 100 : 0;

  let cursorY = drawKpiBoxes(
    doc,
    [
      {
        label: 'Capital Invested',
        value: formatPdfCurrency(totalCostBasis, selectedCurrency, true),
      },
      {
        label: 'Total Market Value',
        value: formatPdfCurrency(totalMarketValue, selectedCurrency, true),
        color: [37, 99, 235],
      },
      {
        label: 'Open Unrealized P/L',
        value: formatPdfSignedCurrency(totalUnrealizedPL, selectedCurrency),
        sub: `${openPlPct >= 0 ? '+' : ''}${openPlPct.toFixed(2)}%`,
        color: totalUnrealizedPL >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
      {
        label: 'Dividend Piggy Bank',
        value: formatPdfSignedCurrency(totalPortfolioDividends, selectedCurrency),
        sub: `Avg Yield: ${avgYield.toFixed(2)}%`,
        color: [5, 150, 105],
      },
      {
        label: 'Daily Change',
        value: formatPdfSignedCurrency(totalDailyChange, selectedCurrency),
        sub: `${dailyPct >= 0 ? '+' : ''}${dailyPct.toFixed(2)}%`,
        color: totalDailyChange >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
    ],
    84
  );

  // Open Holdings Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`Open Holdings (${holdings.length})`, 36, cursorY);
  cursorY += 8;

  const holdingBody = holdings.map((h) => {
    const avgBuy = convertValue(h.avgBuyPrice || 0, h.currency);
    const curPrice = convertValue(h.currentPrice || 0, h.currency);
    const mktVal = convertValue(h.marketValue || 0, h.currency);
    const portPct = totalMarketValue > 0 && h.marketValue ? (mktVal / totalMarketValue) * 100 : 0;
    const dailyPctRow = h.dailyChangePct || 0;
    const unrlPL = convertValue(h.unrealizedPL || 0, h.currency);
    const unrlPct = h.unrealizedPLPercent ?? h.unrealizedPLPct ?? 0;
    const divs = convertValue(h.totalDividendsReceived || 0, h.currency);
    const hasRsi = typeof h.rsi14 === 'number' && Number.isFinite(h.rsi14);
    const rsiText = hasRsi ? `${h.rsi14.toFixed(1)} (${getRsiSignal(h.rsi14).shortLabel})` : '-';
    const aiData = aiResults.find((r) => r.symbol === h.symbol);
    const aiText = aiData ? `G:${aiData.garpScore} M:${aiData.moatScore} V:${aiData.valueScore}` : '-';

    return [
      h.symbol || '',
      Number((h.quantity || 0).toFixed(4)).toString(),
      formatPdfCurrency(avgBuy, selectedCurrency),
      formatPdfCurrency(curPrice, selectedCurrency),
      `${portPct.toFixed(1)}%`,
      formatPdfCurrency(mktVal, selectedCurrency),
      `${dailyPctRow >= 0 ? '+' : ''}${dailyPctRow.toFixed(2)}%`,
      `${formatPdfSignedCurrency(unrlPL, selectedCurrency)} (${unrlPct >= 0 ? '+' : ''}${unrlPct.toFixed(1)}%)`,
      rsiText,
      aiText,
      formatPdfCurrency(divs, selectedCurrency),
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 36, right: 36 },
    head: [[
      'Symbol',
      'Shares',
      'Avg Price',
      'Current',
      'Port %',
      'Mkt Value',
      'Daily %',
      'Unrealized P/L',
      'RSI (14)',
      'AI (G/M/V)',
      'Divs',
    ]],
    body: holdingBody,
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
    },
    didParseCell: (hookData: any) => {
      if (hookData.section !== 'body') return;
      const text = String(hookData.cell.raw || '');
      if (hookData.column.index === 6 || hookData.column.index === 7) {
        if (text.startsWith('+')) hookData.cell.styles.textColor = [5, 150, 105];
        else if (text.startsWith('-')) hookData.cell.styles.textColor = [225, 29, 72];
      }
      if (hookData.column.index === 8) {
        if (text.includes('OVERSOLD')) hookData.cell.styles.textColor = [5, 150, 105];
        else if (text.includes('OVERBOUGHT')) hookData.cell.styles.textColor = [225, 29, 72];
      }
    },
  });

  cursorY = (doc as any).lastAutoTable.finalY + 22;

  // Calendar-Year Realized P/L Summary (Current Year or Previous Year if Jan)
  const realizedSource = allHoldings && allHoldings.length > 0 ? allHoldings : holdings;
  const nowYear = new Date().getFullYear();
  let realizedReport = calculateCalendarYearRealizedPL(realizedSource, nowYear, convertValue);
  let realizedYearLabel = String(nowYear);
  if (realizedReport.sales.length === 0 && realizedReport.dividends.length === 0) {
    const prevYearReport = calculateCalendarYearRealizedPL(realizedSource, nowYear - 1, convertValue);
    if (prevYearReport.sales.length > 0 || prevYearReport.dividends.length > 0) {
      realizedReport = prevYearReport;
      realizedYearLabel = String(nowYear - 1);
    }
  }

  if (realizedReport.sales.length > 0 || realizedReport.dividends.length > 0) {
    if (cursorY > doc.internal.pageSize.getHeight() - 120) {
      doc.addPage();
      cursorY = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`Calendar-Year Realized P/L Summary (${realizedYearLabel})`, 36, cursorY);
    cursorY += 8;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 36, right: 36 },
      head: [['Sold at Profit', 'Sold at Loss', 'Net Capital Sales', `Dividends (${realizedYearLabel})`, 'Net Bottom Line']],
      body: [[
        formatPdfSignedCurrency(realizedReport.soldAtProfitTotal, selectedCurrency),
        formatPdfSignedCurrency(realizedReport.soldAtLossTotal, selectedCurrency),
        formatPdfSignedCurrency(realizedReport.netSalesPL, selectedCurrency),
        formatPdfSignedCurrency(realizedReport.dividendsTotal, selectedCurrency),
        formatPdfSignedCurrency(realizedReport.bottomLine, selectedCurrency),
      ]],
      styles: { fontSize: 9.5, cellPadding: 8, halign: 'right', fontStyle: 'bold' },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], halign: 'right' },
      didParseCell: (hookData: any) => {
        if (hookData.section !== 'body') return;
        const text = String(hookData.cell.raw || '');
        if (text.startsWith('+')) hookData.cell.styles.textColor = [5, 150, 105];
        else if (text.startsWith('-')) hookData.cell.styles.textColor = [225, 29, 72];
      },
    });
    cursorY = (doc as any).lastAutoTable.finalY + 22;
  }

  // Watchlist Table (if present)
  if (watchlist && watchlist.length > 0) {
    if (cursorY > doc.internal.pageSize.getHeight() - 130) {
      doc.addPage();
      cursorY = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`Watchlist (${watchlist.length})`, 36, cursorY);
    cursorY += 8;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 36, right: 36 },
      head: [['Symbol', 'Name', 'Current Price', 'Daily %', 'Sector']],
      body: watchlist.map((w) => [
        w.symbol || '',
        w.name || w.symbol || '',
        formatPdfCurrency(convertValue(w.price || 0, w.currency), selectedCurrency),
        `${(w.change || 0) >= 0 ? '+' : ''}${(w.change || 0).toFixed(2)}%`,
        w.sector || 'Unknown',
      ]),
      styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { fontStyle: 'bold' },
        2: { halign: 'right' },
        3: { halign: 'right' },
      },
    });
  }

  addPdfFooters(doc, 'Portfolio Tracker Pro · Generated locally in your browser');
  doc.save(`portfolio_report_${dateStr}.pdf`);
}

/**
 * Generates and downloads a MEXEM (IBKR) Annual Report & Discrepancy Audit PDF
 * 100% locally in the browser—zero server transmission.
 */
export async function exportBrokerReportToPdf(params: BrokerReportPdfExportParams): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const { report, reconciliation, selectedCurrency, convertValue } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const dateStr = new Date().toISOString().split('T')[0];

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(255, 255, 255);
  doc.text(`${report.broker} — ${report.reportYear} Annual Audit Report`, 36, 33);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Period: ${report.periodLabel}   |   Source: ${report.fileName}   |   Currency: ${selectedCurrency}   |   100% Local Audit`,
    36,
    52
  );

  let cursorY = drawKpiBoxes(
    doc,
    [
      {
        label: `Trades (${report.reportYear})`,
        value: String(report.summary.totalTrades),
        sub: `${report.summary.buyCount} Buys / ${report.summary.sellCount} Sells`,
      },
      {
        label: 'Broker Realized Trades P/L',
        value: formatPdfSignedCurrency(reconciliation.totals.brokerRealizedTradesPL, selectedCurrency),
        color: reconciliation.totals.brokerRealizedTradesPL >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
      {
        label: 'Net Dividends (After Tax)',
        value: formatPdfSignedCurrency(reconciliation.totals.brokerNetDividends, selectedCurrency),
        sub: `Gross: ${formatPdfCurrency(reconciliation.totals.brokerGrossDividends, selectedCurrency)}`,
        color: [5, 150, 105],
      },
      {
        label: 'Broker Bottom Line',
        value: formatPdfSignedCurrency(reconciliation.totals.brokerBottomLineNet, selectedCurrency),
        sub: 'Realized Trades + Net Divs',
        color: reconciliation.totals.brokerBottomLineNet >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
      {
        label: 'Discrepancies vs Manual',
        value: String(reconciliation.counts.totalDiscrepancies),
        sub: `${reconciliation.counts.matchedTrades} matched trades`,
        color: reconciliation.counts.totalDiscrepancies > 0 ? [217, 119, 6] : [5, 150, 105],
      },
    ],
    84
  );

  // Section 1: Discrepancy Findings
  const tradeDiffs = reconciliation.trades.filter((t) => t.status !== 'MATCHED');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`Trade Discrepancies vs Manual Tracker (${tradeDiffs.length})`, 36, cursorY);
  cursorY += 8;

  if (tradeDiffs.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(5, 150, 105);
    doc.text('All broker trades matched your manual portfolio entries.', 36, cursorY + 10);
    cursorY += 28;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: 36, right: 36 },
      head: [['Date', 'Symbol', 'Side', 'Status', 'MEXEM (Qty @ Price)', 'Manual (Qty @ Price)', 'Note']],
      body: tradeDiffs.map((d) => [
        d.date,
        d.symbol,
        d.type,
        d.status.replace(/_/g, ' '),
        d.brokerQty !== undefined
          ? `${Number(d.brokerQty.toFixed(4))} @ ${formatPdfCurrency(d.brokerPrice || 0, selectedCurrency)}`
          : '-',
        d.manualQty !== undefined
          ? `${Number(d.manualQty.toFixed(4))} @ ${formatPdfCurrency(d.manualPrice || 0, selectedCurrency)}`
          : '-',
        d.note,
      ]),
      styles: { fontSize: 7.5, cellPadding: 4.5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 1: { fontStyle: 'bold' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    });
    cursorY = (doc as any).lastAutoTable.finalY + 20;
  }

  // Section 2: Year-End Open Positions
  if (report.openPositions.length > 0) {
    if (cursorY > doc.internal.pageSize.getHeight() - 130) {
      doc.addPage();
      cursorY = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`Year-End Open Positions (${report.openPositions.length})`, 36, cursorY);
    cursorY += 8;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 36, right: 36 },
      head: [['Symbol', 'Shares', 'Cost Price', 'Cost Basis', 'Close Price', 'Year-End Value', 'Unrealized P/L']],
      body: report.openPositions.map((p) => [
        p.symbol,
        Number(p.quantity.toFixed(4)).toString(),
        formatPdfCurrency(convertValue(p.costPrice, p.currency), selectedCurrency),
        formatPdfCurrency(convertValue(p.costBasis, p.currency), selectedCurrency),
        formatPdfCurrency(convertValue(p.closePrice, p.currency), selectedCurrency),
        formatPdfCurrency(convertValue(p.marketValue, p.currency), selectedCurrency),
        formatPdfSignedCurrency(convertValue(p.unrealizedPL, p.currency), selectedCurrency),
      ]),
      styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });
    cursorY = (doc as any).lastAutoTable.finalY + 20;
  }

  // Section 3: Chronological Activity Ledger
  if (report.timeline.length > 0) {
    doc.addPage();
    cursorY = 44;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`Chronological Activity Ledger (${report.timeline.length} Events)`, 36, cursorY);
    cursorY += 8;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 36, right: 36 },
      head: [['Date / Time', 'Event', 'Symbol', 'Shares', 'Price', 'Amount / Proceeds', 'Fee', 'Realized P/L']],
      body: report.timeline.map((ev) => [
        ev.dateTime,
        ev.kind === 'TAX' ? 'US TAX' : ev.kind,
        ev.symbol,
        ev.quantity !== undefined ? Number(ev.quantity.toFixed(4)).toString() : '-',
        ev.price !== undefined ? formatPdfCurrency(convertValue(ev.price, ev.currency), selectedCurrency) : '-',
        formatPdfSignedCurrency(convertValue(ev.amount, ev.currency), selectedCurrency),
        ev.commission ? formatPdfCurrency(convertValue(ev.commission, ev.currency), selectedCurrency) : '-',
        ev.realizedPL && Math.abs(ev.realizedPL) > 0.005
          ? formatPdfSignedCurrency(convertValue(ev.realizedPL, ev.currency), selectedCurrency)
          : '-',
      ]),
      styles: { fontSize: 7.5, cellPadding: 4, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  addPdfFooters(doc, `Portfolio Tracker Pro · ${report.reportYear} Broker Audit · Generated locally in browser`);
  doc.save(`mexem_report_${report.reportYear}_${dateStr}.pdf`);
}
