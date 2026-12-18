"use client";

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Flame, Grid2x2, List, Snowflake } from 'lucide-react';
import { getRsiSignal } from '@/lib/rsi';

interface MobileHoldingsViewProps {
  holdings: any[];
  closedHoldings: any[];
  totalMarketValue: number;
  totalCostBasis: number;
  totalUnrealizedPL: number;
  totalPortfolioDividends: number;
  totalDailyChange: number;
  avgYield: number;
  latestMarketDateStr: string;
  hideValues: boolean;
  convertValue: (val: number, fromCurrency?: string) => number;
  formatCurrency: (val: number, noDecimals?: boolean) => string;
  onSelectHolding: (holding: any) => void;
  onOpenDividends: () => void;
  sortConfig: { key: string; direction: 'asc' | 'desc' } | null;
  setSortConfig: (cfg: { key: string; direction: 'asc' | 'desc' } | null) => void;
}

function getHeatmapTileStyle(pct: number): string {
  if (pct >= 3) return 'bg-emerald-500/35 border-emerald-400/50 text-emerald-100';
  if (pct >= 1) return 'bg-emerald-500/22 border-emerald-500/40 text-emerald-200';
  if (pct > 0) return 'bg-emerald-500/12 border-emerald-500/25 text-emerald-300';
  if (pct <= -3) return 'bg-rose-500/35 border-rose-400/50 text-rose-100';
  if (pct <= -1) return 'bg-rose-500/22 border-rose-500/40 text-rose-200';
  if (pct < 0) return 'bg-rose-500/12 border-rose-500/25 text-rose-300';
  return 'bg-slate-800/70 border-slate-700/60 text-slate-200';
}

export default function MobileHoldingsView({
  holdings,
  closedHoldings,
  totalMarketValue,
  totalCostBasis,
  totalUnrealizedPL,
  totalPortfolioDividends,
  totalDailyChange,
  avgYield,
  latestMarketDateStr,
  hideValues,
  convertValue,
  formatCurrency,
  onSelectHolding,
  onOpenDividends,
  sortConfig,
  setSortConfig,
}: MobileHoldingsViewProps) {
  const [viewMode, setViewMode] = useState<'heatmap' | 'list'>('heatmap');
  const [metricMode, setMetricMode] = useState<'daily' | 'alltime'>('daily');
  const [filterMood, setFilterMood] = useState<'all' | 'up' | 'down'>('all');
  const [showClosed, setShowClosed] = useState(false);

  const isDailyProfit = totalDailyChange >= 0;
  const isProfit = totalUnrealizedPL >= 0;
  const dailyPct = totalMarketValue > 0 ? (totalDailyChange / totalMarketValue) * 100 : 0;
  const openPlPct = totalCostBasis > 0 ? (totalUnrealizedPL / totalCostBasis) * 100 : 0;

  // Daily breadth & MVP / Drag for the fun scoreboard
  const getMetricPct = (h: any) =>
    metricMode === 'daily'
      ? Number(h.dailyChangePct || 0)
      : Number(h.unrealizedPLPercent ?? h.unrealizedPLPct ?? 0);

  const upCount = holdings.filter((h) => getMetricPct(h) > 0).length;
  const downCount = holdings.filter((h) => getMetricPct(h) < 0).length;
  const breadthPct = holdings.length > 0 ? (upCount / holdings.length) * 100 : 50;

  const sortedByMetric = [...holdings].sort((a, b) => getMetricPct(b) - getMetricPct(a));
  const mvpHolding = sortedByMetric.length > 0 && getMetricPct(sortedByMetric[0]) > 0 ? sortedByMetric[0] : null;
  const dragHolding =
    sortedByMetric.length > 0 && getMetricPct(sortedByMetric[sortedByMetric.length - 1]) < 0
      ? sortedByMetric[sortedByMetric.length - 1]
      : null;

  const visibleHoldings = holdings.filter((h) => {
    const pct = getMetricPct(h);
    if (filterMood === 'up') return pct > 0;
    if (filterMood === 'down') return pct < 0;
    return true;
  });

  // Sort heatmap by weight descending unless user picked a custom sort
  const heatmapHoldings = sortConfig
    ? visibleHoldings
    : [...visibleHoldings].sort(
        (a, b) => convertValue(b.marketValue || 0, b.currency) - convertValue(a.marketValue || 0, a.currency)
      );

  return (
    <div className="md:hidden space-y-2.5">
      {/* Live Ambient Mood Hero Card */}
      <div
        className={`relative overflow-hidden rounded-2xl border p-3 shadow-lg ${
          isDailyProfit
            ? 'border-emerald-500/30 bg-gradient-to-br from-emerald-950/60 via-[#101827] to-[#0d1320]'
            : 'border-rose-500/30 bg-gradient-to-br from-rose-950/55 via-[#101827] to-[#0d1320]'
        }`}
      >
        {/* Top Line: Net Worth + Daily Change */}
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Net Worth</span>
              <span suppressHydrationWarning className="opacity-60">· {latestMarketDateStr}</span>
            </div>
            <div className="font-mono text-2xl font-extrabold text-white tracking-tight leading-tight mt-0.5">
              {hideValues ? '****' : formatCurrency(totalMarketValue, true)}
            </div>
          </div>

          <div className="text-right font-mono">
            <div
              className={`text-sm font-bold leading-tight ${
                isDailyProfit ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {hideValues
                ? '****'
                : `${isDailyProfit ? '+' : ''}${formatCurrency(totalDailyChange)}`}
            </div>
            <span
              className={`inline-block mt-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                isDailyProfit
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {isDailyProfit ? '+' : ''}
              {dailyPct.toFixed(2)}% today
            </span>
          </div>
        </div>

        {/* 4-Column Ultra-Compact Secondary Metrics Row (Zero scroll, single row) */}
        <div className="grid grid-cols-4 gap-1.5 mt-2.5 pt-2 border-t border-white/10 text-center">
          <div className="rounded-lg bg-black/25 px-1 py-1">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">Invested</div>
            <div className="font-mono text-[11px] font-bold text-slate-100 truncate">
              {hideValues ? '****' : formatCurrency(totalCostBasis, true)}
            </div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">Open P/L</div>
            <div
              className={`font-mono text-[11px] font-bold truncate ${
                isProfit ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isProfit ? '+' : ''}
              {openPlPct.toFixed(1)}%
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDividends}
            className="rounded-lg bg-black/25 px-1 py-1 active:bg-emerald-500/15"
          >
            <div className="text-[9px] uppercase tracking-wider text-slate-400">Divs</div>
            <div className="font-mono text-[11px] font-bold text-[#00FF88] truncate">
              {hideValues ? '****' : formatCurrency(totalPortfolioDividends, true)}
            </div>
          </button>
          <div className="rounded-lg bg-black/25 px-1 py-1">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">Yield</div>
            <div className="font-mono text-[11px] font-bold text-slate-100">
              {avgYield.toFixed(2)}%
            </div>
          </div>
        </div>

        {/* Daily Scoreboard: Breadth Bar + Clickable MVP & Drag Chips */}
        {holdings.length > 0 && (
          <div className="mt-2 pt-2 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
              <span className="text-emerald-400 font-bold">{upCount}▲</span>
              <div className="flex-1 h-1.5 rounded-full bg-rose-500/40 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${breadthPct}%` }}
                />
              </div>
              <span className="text-rose-400 font-bold">{downCount}▼</span>
            </div>

            {(mvpHolding || dragHolding) && (
              <div className="flex items-center justify-between gap-1.5">
                {mvpHolding ? (
                  <button
                    type="button"
                    onClick={() => onSelectHolding(mvpHolding)}
                    className="flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono text-emerald-300 active:scale-95"
                  >
                    <Flame size={11} className="text-amber-400 shrink-0" />
                    <span className="font-bold">{mvpHolding.symbol}</span>
                    <span>+{getMetricPct(mvpHolding).toFixed(1)}%</span>
                  </button>
                ) : (
                  <span />
                )}

                {dragHolding && (
                  <button
                    type="button"
                    onClick={() => onSelectHolding(dragHolding)}
                    className="flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-mono text-rose-300 active:scale-95"
                  >
                    <Snowflake size={11} className="text-sky-300 shrink-0" />
                    <span className="font-bold">{dragHolding.symbol}</span>
                    <span>{getMetricPct(dragHolding).toFixed(1)}%</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Control Strip: Heatmap/List + Today/All-Time + Mood Filter */}
      <div className="flex items-center justify-between gap-1.5">
        {/* Heatmap vs List Toggle */}
        <div className="flex bg-slate-900 border border-fintech-border rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('heatmap')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
              viewMode === 'heatmap'
                ? 'bg-fintech-accent text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Grid2x2 size={12} /> Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
              viewMode === 'list'
                ? 'bg-fintech-accent text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <List size={12} /> List
          </button>
        </div>

        {/* Today % vs All-Time P/L % Toggle */}
        <div className="flex bg-slate-900 border border-fintech-border rounded-lg p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setMetricMode('daily')}
            className={`px-2 py-1 rounded-md transition-colors ${
              metricMode === 'daily'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('alltime')}
            className={`px-2 py-1 rounded-md transition-colors ${
              metricMode === 'alltime'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Total P/L
          </button>
        </div>

        {/* Quick Mood Filter or Sort */}
        {viewMode === 'list' ? (
          <select
            aria-label="Sort holdings"
            value={sortConfig?.key || ''}
            onChange={(e) => {
              const key = e.target.value;
              if (!key) setSortConfig(null);
              else setSortConfig({ key, direction: key === 'symbol' ? 'asc' : 'desc' });
            }}
            className="bg-slate-900 border border-fintech-border rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-200"
          >
            <option value="">Sort</option>
            <option value="marketValue">Value</option>
            <option value="dailyChange">Daily %</option>
            <option value="unrealizedPL">Open P/L</option>
            <option value="rsi14">RSI (14)</option>
            <option value="symbol">A–Z</option>
          </select>
        ) : (
          <div className="flex bg-slate-900 border border-fintech-border rounded-lg p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setFilterMood('all')}
              className={`px-1.5 py-1 rounded ${
                filterMood === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterMood(filterMood === 'up' ? 'all' : 'up')}
              className={`px-1.5 py-1 rounded ${
                filterMood === 'up' ? 'bg-emerald-500/30 text-emerald-300' : 'text-emerald-400/70'
              }`}
            >
              ▲
            </button>
            <button
              type="button"
              onClick={() => setFilterMood(filterMood === 'down' ? 'all' : 'down')}
              className={`px-1.5 py-1 rounded ${
                filterMood === 'down' ? 'bg-rose-500/30 text-rose-300' : 'text-rose-400/70'
              }`}
            >
              ▼
            </button>
          </div>
        )}
      </div>

      {/* Main Content: Interactive Zero-Scroll Heatmap Mosaic OR Ultra-Dense List */}
      {visibleHoldings.length === 0 ? (
        <div className="rounded-2xl border border-fintech-border bg-fintech-card p-6 text-center text-xs text-fintech-muted">
          {holdings.length === 0
            ? 'No holdings yet. Tap + in the top bar to track your first stock.'
            : 'No holdings match this filter.'}
        </div>
      ) : viewMode === 'heatmap' ? (
        <div>
          <div className="grid grid-cols-3 gap-1.5">
            {heatmapHoldings.map((h, idx) => {
              const pct = getMetricPct(h);
              const val = convertValue(h.marketValue || 0, h.currency);
              const weight = totalMarketValue > 0 ? (val / totalMarketValue) * 100 : 0;
              // Largest position gets subtle prominence if weight >= 18% and >= 5 holdings
              const isAnchorTile = idx === 0 && weight >= 18 && heatmapHoldings.length >= 5;

              return (
                <button
                  key={h.symbol}
                  type="button"
                  onClick={() => onSelectHolding(h)}
                  className={`${
                    isAnchorTile ? 'col-span-2' : 'col-span-1'
                  } rounded-xl border px-2 py-2 text-left transition-transform active:scale-[0.96] flex flex-col justify-between min-h-[66px] ${getHeatmapTileStyle(
                    pct
                  )}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-extrabold text-white tracking-tight truncate">
                      {h.symbol}
                    </span>
                    <span className="text-[9px] font-mono opacity-75">{weight.toFixed(0)}%</span>
                  </div>

                  <div className="mt-1">
                    <div className="font-mono text-sm font-extrabold leading-none">
                      {pct >= 0 ? '+' : ''}
                      {pct.toFixed(2)}%
                    </div>
                    <div className="font-mono text-[10px] opacity-75 truncate mt-0.5">
                      {hideValues ? '****' : formatCurrency(val, true)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-center text-[10px] text-slate-500 mt-1.5">
            Tap any tile for details, AI score &amp; trades
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-fintech-border bg-fintech-card divide-y divide-slate-800/80 overflow-hidden">
          {visibleHoldings.map((h) => {
            const pct = getMetricPct(h);
            const isUp = pct >= 0;
            const val = convertValue(h.marketValue || 0, h.currency);
            return (
              <button
                key={h.symbol}
                type="button"
                onClick={() => onSelectHolding(h)}
                className="flex w-full items-center justify-between px-3 py-2 text-left active:bg-slate-800/70"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      isUp ? 'bg-emerald-400' : 'bg-rose-400'
                    }`}
                  />
                  <span className="font-mono text-sm font-bold text-white">{h.symbol}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {hideValues ? '****' : `${h.quantity} sh`}
                  </span>
                  {typeof h.rsi14 === 'number' && Number.isFinite(h.rsi14) && (() => {
                    const sig = getRsiSignal(h.rsi14);
                    return (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-mono font-bold ${sig.badgeClass}`}
                        title={sig.description}
                      >
                        RSI {Math.round(h.rsi14)}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-2 font-mono shrink-0">
                  <span className="text-xs font-semibold text-slate-100">
                    {hideValues ? '****' : formatCurrency(val, true)}
                  </span>
                  <span
                    className={`min-w-[58px] text-right rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                      isUp
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {isUp ? '+' : ''}
                    {pct.toFixed(2)}%
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Collapsed Closed Positions Pill (never pads the screen unless tapped) */}
      {closedHoldings.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowClosed(!showClosed)}
            className="flex w-full items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-xs font-semibold text-slate-400"
          >
            <span>Closed Positions ({closedHoldings.length})</span>
            {showClosed ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {showClosed && (
            <div className="mt-1.5 rounded-xl border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70 overflow-hidden">
              {closedHoldings.map((h, i) => {
                const isClosedProfit = (h.realizedPL || 0) >= 0;
                return (
                  <div
                    key={`closed-pill-${i}`}
                    className="flex items-center justify-between px-3 py-2 text-xs font-mono"
                  >
                    <div>
                      <span className="font-bold text-slate-200">{h.symbol}</span>
                      <span className="ml-2 text-[10px] text-slate-500">
                        {h.transactions?.length || 0} trades
                      </span>
                    </div>
                    <span
                      className={`font-bold ${
                        isClosedProfit ? 'text-fintech-profit' : 'text-fintech-loss'
                      }`}
                    >
                      {hideValues
                        ? '****'
                        : `${isClosedProfit ? '+' : ''}${formatCurrency(
                            convertValue(h.realizedPL || 0, h.currency)
                          )}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
