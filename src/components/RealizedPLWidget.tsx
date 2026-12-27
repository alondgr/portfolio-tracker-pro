"use client";

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  Coins,
  ChevronDown,
  ChevronUp,
  Equal,
  Plus,
  Info,
} from 'lucide-react';
import {
  calculateCalendarYearRealizedPL,
  getAvailableRealizedYears,
  HoldingForRealizedPL,
} from '@/lib/realizedPL';

interface RealizedPLWidgetProps {
  holdings: HoldingForRealizedPL[];
  hideValues: boolean;
  convertValue: (value: number, fromCurrency?: string) => number;
  formatCurrency: (value: number, noDecimals?: boolean) => string;
  onSelectSymbol?: (symbol: string) => void;
}

export default function RealizedPLWidget({
  holdings,
  hideValues,
  convertValue,
  formatCurrency,
  onSelectSymbol,
}: RealizedPLWidgetProps) {
  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(
    () => getAvailableRealizedYears(holdings, currentYear),
    [holdings, currentYear]
  );

  const [selectedYear, setSelectedYear] = useState<number | 'ALL'>(currentYear);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'symbol' | 'sales' | 'dividends'>('symbol');
  const [salesFilter, setSalesFilter] = useState<'all' | 'profit' | 'loss'>('all');

  const report = useMemo(
    () => calculateCalendarYearRealizedPL(holdings, selectedYear, convertValue),
    [holdings, selectedYear, convertValue]
  );

  const isBottomLineProfit = report.bottomLine >= 0;
  const isNetSalesProfit = report.netSalesPL >= 0;

  const filteredSales = useMemo(() => {
    if (salesFilter === 'profit') return report.sales.filter((s) => s.realizedPL > 0.0001);
    if (salesFilter === 'loss') return report.sales.filter((s) => s.realizedPL < -0.0001);
    return report.sales;
  }, [report.sales, salesFilter]);

  const formatSigned = (val: number) => {
    if (hideValues) return '****';
    if (Math.abs(val) < 0.005) return formatCurrency(0);
    return `${val > 0 ? '+' : '-'}${formatCurrency(Math.abs(val))}`;
  };

  const openSection = (tab: 'symbol' | 'sales' | 'dividends', filter: 'all' | 'profit' | 'loss' = 'all') => {
    setActiveTab(tab);
    setSalesFilter(filter);
    setIsExpanded(true);
  };

  const yearLabel = selectedYear === 'ALL' ? 'All-Time' : String(selectedYear);

  return (
    <div className="bg-fintech-card border border-fintech-border rounded-2xl p-5 sm:p-6 shadow-xl mb-8">
      {/* Header & Year Selector */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <Calendar size={20} className="text-fintech-accent" />
            <h3 className="text-lg font-semibold text-fintech-text uppercase tracking-widest opacity-85">
              Realized Profit / Loss ({yearLabel})
            </h3>
          </div>
          <p className="text-xs text-fintech-muted mt-1">
            Sold positions at profit + sold positions at loss + dividends received in{' '}
            {selectedYear === 'ALL' ? 'all years' : selectedYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-end md:self-auto">
          <div className="flex items-center bg-fintech-bg border border-fintech-border rounded-xl p-1 gap-1">
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedYear === yr
                    ? 'bg-fintech-accent text-white shadow-sm'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                {yr}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedYear('ALL')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                selectedYear === 'ALL'
                  ? 'bg-fintech-accent text-white shadow-sm'
                  : 'text-fintech-muted hover:text-white'
              }`}
            >
              All
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fintech-bg border border-fintech-border text-xs font-semibold text-slate-200 hover:border-fintech-accent hover:text-white transition-colors"
          >
            <span>{isExpanded ? 'Hide Details' : 'Breakdown'}</span>
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* 4-Card Equation Grid: Sold at Profit + Sold at Loss + Dividends = Bottom Line */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 relative">
        {/* 1. Sold at Profit */}
        <button
          type="button"
          onClick={() => openSection('sales', 'profit')}
          className="text-left rounded-xl p-4 bg-fintech-bg/60 border border-emerald-500/25 hover:border-emerald-400/60 transition-all relative group"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-fintech-muted">
              Sold at Profit
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <TrendingUp size={10} />
              {report.winningSalesCount} {report.winningSalesCount === 1 ? 'sale' : 'sales'}
            </span>
          </div>
          <div className="text-2xl font-extrabold font-mono text-fintech-profit">
            {hideValues ? '****' : `+${formatCurrency(report.soldAtProfitTotal)}`}
          </div>
          <div className="text-[11px] text-fintech-muted mt-1">
            Realized capital gains
          </div>
          <span className="hidden xl:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-5 h-5 rounded-full bg-slate-900 border border-fintech-border items-center justify-center text-slate-400">
            <Plus size={11} />
          </span>
        </button>

        {/* 2. Sold at Loss */}
        <button
          type="button"
          onClick={() => openSection('sales', 'loss')}
          className="text-left rounded-xl p-4 bg-fintech-bg/60 border border-rose-500/25 hover:border-rose-400/60 transition-all relative group"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-fintech-muted">
              Sold at Loss
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <TrendingDown size={10} />
              {report.losingSalesCount} {report.losingSalesCount === 1 ? 'sale' : 'sales'}
            </span>
          </div>
          <div className="text-2xl font-extrabold font-mono text-fintech-loss">
            {hideValues
              ? '****'
              : report.soldAtLossTotal < -0.005
              ? `-${formatCurrency(Math.abs(report.soldAtLossTotal))}`
              : formatCurrency(0)}
          </div>
          <div className="text-[11px] text-fintech-muted mt-1">
            Realized capital losses
          </div>
          <span className="hidden xl:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-5 h-5 rounded-full bg-slate-900 border border-fintech-border items-center justify-center text-slate-400">
            <Plus size={11} />
          </span>
        </button>

        {/* 3. Dividends Received */}
        <button
          type="button"
          onClick={() => openSection('dividends')}
          className="text-left rounded-xl p-4 bg-fintech-bg/60 border border-[#00FF88]/25 hover:border-[#00FF88]/60 transition-all relative group"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-fintech-muted">
              Dividends ({yearLabel})
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#00FF88]/15 text-[#00FF88] border border-[#00FF88]/30">
              <Coins size={10} />
              {report.dividends.length} {report.dividends.length === 1 ? 'payout' : 'payouts'}
            </span>
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#00FF88]">
            {hideValues ? '****' : `+${formatCurrency(report.dividendsTotal)}`}
          </div>
          <div className="text-[11px] text-fintech-muted mt-1">
            Cash dividends collected
          </div>
          <span className="hidden xl:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-5 h-5 rounded-full bg-slate-900 border border-fintech-border items-center justify-center text-slate-400">
            <Equal size={11} />
          </span>
        </button>

        {/* 4. Bottom Line (Net Realized P/L) */}
        <button
          type="button"
          onClick={() => openSection('symbol')}
          className={`text-left rounded-xl p-4 border transition-all relative overflow-hidden ${
            isBottomLineProfit
              ? 'bg-gradient-to-br from-emerald-950/60 via-fintech-bg/90 to-fintech-bg border-emerald-400/50 hover:border-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
              : 'bg-gradient-to-br from-rose-950/60 via-fintech-bg/90 to-fintech-bg border-rose-400/50 hover:border-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.12)]'
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-white">
              Bottom Line
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                isBottomLineProfit
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              }`}
            >
              {isBottomLineProfit ? 'Net Profit' : 'Net Loss'}
            </span>
          </div>
          <div
            className={`text-2xl font-extrabold font-mono ${
              isBottomLineProfit ? 'text-fintech-profit' : 'text-fintech-loss'
            }`}
          >
            {formatSigned(report.bottomLine)}
          </div>
          <div className="text-[11px] text-slate-300/80 mt-1 font-mono">
            Sales:{' '}
            <span className={isNetSalesProfit ? 'text-emerald-400' : 'text-rose-400'}>
              {formatSigned(report.netSalesPL)}
            </span>{' '}
            · Divs:{' '}
            <span className="text-[#00FF88]">
              {hideValues ? '****' : `+${formatCurrency(report.dividendsTotal)}`}
            </span>
          </div>
        </button>
      </div>

      {/* Expandable Detailed Breakdown */}
      {isExpanded && (
        <div className="mt-5 pt-5 border-t border-fintech-border/70">
          {/* Breakdown Tabs */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
            <div className="flex bg-fintech-bg border border-fintech-border rounded-xl p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('symbol')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  activeTab === 'symbol'
                    ? 'bg-fintech-accent text-white'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                By Symbol ({report.bySymbol.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sales')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  activeTab === 'sales'
                    ? 'bg-fintech-accent text-white'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                Sold Positions ({report.sales.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dividends')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  activeTab === 'dividends'
                    ? 'bg-fintech-accent text-white'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                Dividends ({report.dividends.length})
              </button>
            </div>

            {activeTab === 'sales' && report.sales.length > 0 && (
              <div className="flex bg-slate-900 border border-fintech-border rounded-lg p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setSalesFilter('all')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    salesFilter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({report.sales.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSalesFilter('profit')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    salesFilter === 'profit'
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'text-slate-400 hover:text-emerald-300'
                  }`}
                >
                  Profits ({report.winningSalesCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSalesFilter('loss')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    salesFilter === 'loss'
                      ? 'bg-rose-500/25 text-rose-300'
                      : 'text-slate-400 hover:text-rose-300'
                  }`}
                >
                  Losses ({report.losingSalesCount})
                </button>
              </div>
            )}
          </div>

          {/* Tab 1: Summary By Symbol */}
          {activeTab === 'symbol' && (
            report.bySymbol.length === 0 ? (
              <div className="py-8 text-center text-sm text-fintech-muted italic bg-fintech-bg/40 rounded-xl border border-dashed border-fintech-border">
                No realized sales or dividends recorded in {yearLabel}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-fintech-border/70 bg-fintech-bg/40">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-900/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                      <th className="py-2.5 px-4 font-semibold">Symbol</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Sold at Profit</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Sold at Loss</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Dividends</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Bottom Line</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {report.bySymbol.map((row) => {
                      const rowProfit = row.bottomLine >= 0;
                      return (
                        <tr
                          key={row.symbol}
                          onClick={() => onSelectSymbol && onSelectSymbol(row.symbol)}
                          className="hover:bg-slate-800/40 transition-colors cursor-pointer group"
                        >
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-white flex items-center gap-1.5 group-hover:text-fintech-accent transition-colors">
                              <span>{row.symbol}</span>
                              <Info size={11} className="opacity-0 group-hover:opacity-100 text-fintech-accent" />
                            </div>
                            <div className="text-[11px] text-fintech-muted truncate max-w-[180px]">
                              {row.name}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-fintech-profit">
                            {row.soldProfit > 0.005
                              ? hideValues
                                ? '****'
                                : `+${formatCurrency(row.soldProfit)}`
                              : <span className="text-slate-600">—</span>}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-fintech-loss">
                            {row.soldLoss < -0.005
                              ? hideValues
                                ? '****'
                                : `-${formatCurrency(Math.abs(row.soldLoss))}`
                              : <span className="text-slate-600">—</span>}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-[#00FF88]">
                            {row.dividends > 0.005
                              ? hideValues
                                ? '****'
                                : `+${formatCurrency(row.dividends)}`
                              : <span className="text-slate-600">—</span>}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-bold ${
                              rowProfit ? 'text-fintech-profit' : 'text-fintech-loss'
                            }`}
                          >
                            {formatSigned(row.bottomLine)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-900/80 border-t border-fintech-border font-bold">
                      <td className="py-3 px-4 text-xs uppercase tracking-wider text-white">
                        Total ({yearLabel})
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-fintech-profit">
                        {hideValues ? '****' : `+${formatCurrency(report.soldAtProfitTotal)}`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-fintech-loss">
                        {hideValues
                          ? '****'
                          : report.soldAtLossTotal < -0.005
                          ? `-${formatCurrency(Math.abs(report.soldAtLossTotal))}`
                          : formatCurrency(0)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#00FF88]">
                        {hideValues ? '****' : `+${formatCurrency(report.dividendsTotal)}`}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-base ${
                          isBottomLineProfit ? 'text-fintech-profit' : 'text-fintech-loss'
                        }`}
                      >
                        {formatSigned(report.bottomLine)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          )}

          {/* Tab 2: Individual Sold Positions */}
          {activeTab === 'sales' && (
            filteredSales.length === 0 ? (
              <div className="py-8 text-center text-sm text-fintech-muted italic bg-fintech-bg/40 rounded-xl border border-dashed border-fintech-border">
                No sold positions match this filter for {yearLabel}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-fintech-border/70 bg-fintech-bg/40">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-900/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                      <th className="py-2.5 px-4 font-semibold">Date</th>
                      <th className="py-2.5 px-4 font-semibold">Symbol</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Shares</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Avg Cost</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Sell Price</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Realized P/L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredSales.map((s, idx) => {
                      const isGain = s.realizedPL >= 0;
                      return (
                        <tr key={s.id || `${s.symbol}-${s.date}-${idx}`} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 text-slate-300 font-mono text-xs">
                            {s.date ? new Date(s.date + 'T00:00:00Z').toLocaleDateString('en-GB') : '—'}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-white">{s.symbol}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-300">
                            {hideValues ? '****' : s.quantity}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-fintech-muted">
                            {hideValues ? '****' : formatCurrency(s.avgCost)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-200">
                            {hideValues ? '****' : formatCurrency(s.sellPrice)}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-bold ${
                              isGain ? 'text-fintech-profit' : 'text-fintech-loss'
                            }`}
                          >
                            <div>{formatSigned(s.realizedPL)}</div>
                            <div className="text-[11px] opacity-80">
                              {isGain ? '+' : ''}
                              {s.returnPct.toFixed(2)}%
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* Tab 3: Dividends Received in Year */}
          {activeTab === 'dividends' && (
            report.dividends.length === 0 ? (
              <div className="py-8 text-center text-sm text-fintech-muted italic bg-fintech-bg/40 rounded-xl border border-dashed border-fintech-border">
                No dividends received in {yearLabel}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-fintech-border/70 bg-fintech-bg/40">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-900/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                      <th className="py-2.5 px-4 font-semibold">Date</th>
                      <th className="py-2.5 px-4 font-semibold">Symbol</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Shares</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Per Share</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Payout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {report.dividends.map((d, idx) => (
                      <tr key={`${d.symbol}-${d.date}-${idx}`} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-slate-300 font-mono text-xs">
                          {d.date ? new Date(d.date + 'T00:00:00Z').toLocaleDateString('en-GB') : '—'}
                        </td>
                        <td className="py-2.5 px-4 font-bold text-white">{d.symbol}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-300">
                          {hideValues ? '****' : d.shares}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-fintech-muted">
                          {hideValues ? '****' : formatCurrency(d.amountPerShare)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-[#00FF88]">
                          {hideValues ? '****' : `+${formatCurrency(d.totalPayout)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
