"use client";

import React, { useState } from 'react';
import { Edit2, Info, Plus, Sparkles, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { getRsiSignal } from '@/lib/rsi';

interface MobileAssetSheetProps {
  holding: any | null;
  onClose: () => void;
  aiResults: any[];
  totalMarketValue: number;
  hideValues: boolean;
  convertValue: (val: number, fromCurrency?: string) => number;
  formatCurrency: (val: number, noDecimals?: boolean) => string;
  onSelectExplanation: (symbol: string) => void;
  txnFormActiveSymbol: string | null;
  setTxnFormActiveSymbol: (symbol: string | null) => void;
  txnForm: { type: string; quantity: string; price: string; date: string };
  setTxnForm: React.Dispatch<
    React.SetStateAction<{ type: string; quantity: string; price: string; date: string }>
  >;
  handleAddTransaction: (e: React.FormEvent, symbol: string) => Promise<void>;
  editingTxnId: string | null;
  setEditingTxnId: (id: string | null) => void;
  editTxnForm: { type: string; quantity: string; price: string; date: string };
  setEditTxnForm: React.Dispatch<
    React.SetStateAction<{ type: string; quantity: string; price: string; date: string }>
  >;
  handleEditTransactionSubmit: (e: React.FormEvent | React.MouseEvent, symbol: string) => Promise<void>;
  handleDeleteTransaction: (symbol: string, transactionId: string) => Promise<void>;
  submitLoading: boolean;
}

export default function MobileAssetSheet({
  holding,
  onClose,
  aiResults,
  totalMarketValue,
  hideValues,
  convertValue,
  formatCurrency,
  onSelectExplanation,
  txnFormActiveSymbol,
  setTxnFormActiveSymbol,
  txnForm,
  setTxnForm,
  handleAddTransaction,
  editingTxnId,
  setEditingTxnId,
  editTxnForm,
  setEditTxnForm,
  handleEditTransactionSubmit,
  handleDeleteTransaction,
  submitLoading,
}: MobileAssetSheetProps) {
  const [showLedger, setShowLedger] = useState(false);
  const [showAiLegend, setShowAiLegend] = useState(false);

  if (!holding) return null;

  const h = holding;
  const isRowProfit = (h.unrealizedPL || 0) >= 0;
  const dailyPct = h.dailyChangePct || 0;
  const isUp = dailyPct >= 0;
  const convertedMarketValue = convertValue(h.marketValue || 0, h.currency);
  const convertedCostBasis = convertValue((h.avgBuyPrice || 0) * (h.quantity || 0), h.currency);
  const convertedAvgPrice = convertValue(h.avgBuyPrice || 0, h.currency);
  const convertedCurrentPrice = convertValue(h.currentPrice || 0, h.currency);
  const convertedDailyDollar = convertValue((h.dailyChange || 0) * (h.quantity || 0), h.currency);
  const convertedUnrealizedPL = convertValue(h.unrealizedPL || 0, h.currency);
  const convertedDividends = convertValue(h.totalDividendsReceived || 0, h.currency);
  const weightPct =
    totalMarketValue > 0 && h.marketValue ? (convertedMarketValue / totalMarketValue) * 100 : 0;

  const aiData = aiResults.find((r) => r.symbol === h.symbol);
  const isTrinity =
    aiData && aiData.garpScore >= 75 && aiData.moatScore >= 75 && aiData.valueScore >= 75;
  const isConfluence =
    aiData &&
    !isTrinity &&
    [aiData.garpScore, aiData.moatScore, aiData.valueScore].filter((s: number) => s >= 75)
      .length >= 2;

  return (
    <div
      className="fixed inset-0 z-[120] md:hidden flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[84vh] overflow-y-auto rounded-t-3xl border-t border-slate-700/80 bg-[#0d1320] px-4 pt-2.5 pb-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-700" />

        {/* Sheet Header */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800/80">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-mono text-2xl font-extrabold text-white tracking-tight">
                {h.symbol}
              </h3>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                {hideValues ? '****' : `${h.quantity} sh`} · {weightPct.toFixed(1)}%
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate max-w-[230px] mt-0.5">
              {h.name || h.sector || 'Equity Holding'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right font-mono">
              <div className="text-lg font-bold text-white leading-tight">
                {formatCurrency(convertedCurrentPrice)}
              </div>
              <div
                className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                  isUp ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {isUp ? '+' : ''}
                {dailyPct.toFixed(2)}%
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-slate-800/90 text-slate-400 hover:text-white"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Key Numbers 2x3 Grid */}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Market Value</div>
            <div className="font-mono text-base font-bold text-white">
              {hideValues ? '****' : formatCurrency(convertedMarketValue)}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Today P/L</div>
            <div
              className={`font-mono text-base font-bold ${
                isUp ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {hideValues ? '****' : `${isUp ? '+' : ''}${formatCurrency(convertedDailyDollar)}`}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Cost Basis / Avg
            </div>
            <div className="font-mono text-xs font-semibold text-slate-200 mt-0.5">
              {hideValues ? '****' : formatCurrency(convertedCostBasis)}
              <span className="block text-[11px] text-slate-400 font-normal">
                Avg {hideValues ? '****' : formatCurrency(convertedAvgPrice)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Open P/L</div>
            <div
              className={`font-mono text-sm font-bold ${
                isRowProfit ? 'text-fintech-profit' : 'text-fintech-loss'
              }`}
            >
              {hideValues
                ? '****'
                : `${isRowProfit ? '+' : ''}${formatCurrency(convertedUnrealizedPL)}`}
              <span className="block text-[11px] opacity-85">
                {isRowProfit ? '+' : ''}
                {(h.unrealizedPLPercent ?? h.unrealizedPLPct ?? 0).toFixed(2)}%
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Dividends</div>
            <div className="font-mono text-sm font-bold text-[#00FF88]">
              {hideValues ? '****' : formatCurrency(convertedDividends)}
              <span className="ml-1 text-[11px] text-slate-400 font-normal">
                ({(h.yieldPct || 0).toFixed(2)}%)
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Sector</div>
            <div className="text-xs font-semibold text-slate-200 truncate mt-0.5">
              {h.sector || 'Unknown'}
            </div>
          </div>

          {typeof h.rsi14 === 'number' && Number.isFinite(h.rsi14) && (() => {
            const sig = getRsiSignal(h.rsi14);
            const clamped = Math.max(0, Math.min(100, h.rsi14));
            return (
              <div className="col-span-2 rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">
                    14-Day RSI Momentum
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className={`font-mono text-sm font-bold ${sig.textClass}`}>
                      {h.rsi14.toFixed(1)}
                    </span>
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider ${sig.badgeClass}`}>
                      {sig.shortLabel}
                    </span>
                  </div>
                </div>
                <div className="relative w-full h-1.5 rounded-full bg-slate-800 overflow-visible">
                  <div className="absolute inset-y-0 left-0 w-[30%] rounded-l-full bg-emerald-500/25" />
                  <div className="absolute inset-y-0 right-0 w-[30%] rounded-r-full bg-rose-500/25" />
                  <div className="absolute top-0 bottom-0 left-[30%] w-px bg-emerald-400/50" />
                  <div className="absolute top-0 bottom-0 left-[70%] w-px bg-rose-400/50" />
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-slate-950 ${sig.dotClass}`}
                    style={{ left: `${clamped}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9px] font-mono text-slate-500 mt-1">
                  <span>0</span>
                  <span className="text-emerald-400/80">30 Oversold</span>
                  <span className="text-rose-400/80">70 Overbought</span>
                  <span>100</span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* AI Conviction Bar (if available) */}
        {aiData && (
          <div className="mt-3 rounded-xl bg-indigo-950/30 border border-indigo-500/25 p-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-300">
                  <Sparkles size={12} /> AI Fundamental Score
                </span>
                <button
                  type="button"
                  onClick={() => setShowAiLegend(!showAiLegend)}
                  className="text-indigo-400/80 hover:text-indigo-200 p-0.5 rounded-full"
                  aria-label="Explain G, M, V metrics"
                >
                  <Info size={12} />
                </button>
              </div>
              {(isTrinity || isConfluence) && (
                <span
                  className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                    isTrinity
                      ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-white'
                      : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white'
                  }`}
                >
                  {isTrinity ? 'TRINITY' : 'CONFLUENCE'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs">
              <div className="rounded-lg bg-slate-900/80 py-1">
                <div className="text-[10px] text-indigo-300">GARP (G)</div>
                <div className="font-bold text-white">{aiData.garpScore}</div>
              </div>
              <div className="rounded-lg bg-slate-900/80 py-1">
                <div className="text-[10px] text-purple-300">MOAT (M)</div>
                <div className="font-bold text-white">{aiData.moatScore}</div>
              </div>
              <div className="rounded-lg bg-slate-900/80 py-1">
                <div className="text-[10px] text-amber-300">VALUE (V)</div>
                <div className="font-bold text-white">{aiData.valueScore}</div>
              </div>
            </div>
            {showAiLegend && (
              <div className="mt-2 pt-2 border-t border-indigo-500/20 space-y-1 text-[11px] text-slate-300 leading-snug">
                <p>
                  <strong className="text-indigo-300">G (GARP):</strong> Growth at a reasonable price (revenue growth, margins, ROE, forward P/E).
                </p>
                <p>
                  <strong className="text-purple-300">M (Moat):</strong> Cash-flow yield, low debt, ROA &amp; defensive stability.
                </p>
                <p>
                  <strong className="text-amber-300">V (Value):</strong> Valuation discount (P/B, EV/EBITDA, P/S &amp; dividend yield).
                </p>
                <p className="text-[10px] text-slate-400">
                  Scored 10–99 (50 neutral). 75+ on 2 = Confluence; 75+ on all 3 = Trinity.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Action Row */}
        <div className="grid grid-cols-3 gap-2 mt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectExplanation(h.symbol);
            }}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-xs font-semibold text-slate-100 active:scale-[0.98]"
          >
            <Info size={14} className="text-fintech-accent" /> Thesis
          </button>

          <button
            type="button"
            onClick={async () => {
              if (txnFormActiveSymbol === h.symbol) {
                setTxnFormActiveSymbol(null);
              } else {
                setTxnFormActiveSymbol(h.symbol);
                setTxnForm((prev) => ({
                  ...prev,
                  price: h.currentPrice ? h.currentPrice.toString() : '',
                }));
                try {
                  const res = await fetch(`/api/price?symbol=${h.symbol}`);
                  const data = await res.json();
                  if (data.price) {
                    setTxnForm((prev) => ({ ...prev, price: data.price.toString() }));
                  }
                } catch (err) {
                  console.error('Failed to fetch real-time price', err);
                }
              }
            }}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-fintech-accent text-white text-xs font-bold active:scale-[0.98]"
          >
            <Plus size={14} /> {txnFormActiveSymbol === h.symbol ? 'Cancel' : 'Log Trade'}
          </button>

          <button
            type="button"
            onClick={() => setShowLedger(!showLedger)}
            className="flex items-center justify-center gap-1 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-xs font-semibold text-slate-200 active:scale-[0.98]"
          >
            Ledger ({h.transactions?.length || 0})
          </button>
        </div>

        {/* Inline Add Trade / Override Avg Form */}
        {txnFormActiveSymbol === h.symbol && (
          <form
            onSubmit={(e) => handleAddTransaction(e, h.symbol)}
            className="mt-3 p-3 rounded-xl border border-fintech-border bg-slate-900/90 space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Action</label>
                <select
                  value={txnForm.type}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setTxnForm((prev) => ({
                      ...prev,
                      type: nextType,
                      price:
                        nextType === 'SET_AVG_PRICE' && h.avgBuyPrice
                          ? Number(h.avgBuyPrice.toFixed(2)).toString()
                          : prev.price,
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                >
                  <option value="BUY">Buy</option>
                  <option value="SELL">Sell</option>
                  <option value="SET_AVG_PRICE">Override Avg Price</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={txnForm.date}
                  onChange={(e) => setTxnForm({ ...txnForm, date: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {txnForm.type !== 'SET_AVG_PRICE' && (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Shares</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={txnForm.quantity}
                    onChange={(e) => setTxnForm({ ...txnForm, quantity: e.target.value })}
                    placeholder="e.g. 5"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                  />
                </div>
              )}
              <div className={txnForm.type === 'SET_AVG_PRICE' ? 'col-span-2' : ''}>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {txnForm.type === 'SET_AVG_PRICE' ? 'New Avg Price' : 'Price'}
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={txnForm.price}
                  onChange={(e) => setTxnForm({ ...txnForm, price: e.target.value })}
                  placeholder="150.00"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitLoading}
              className="w-full bg-fintech-profit hover:bg-emerald-600 text-white font-bold py-2 rounded-lg text-xs disabled:opacity-50"
            >
              {submitLoading ? 'Saving...' : 'Save Record'}
            </button>
          </form>
        )}

        {/* Collapsible Transaction Ledger */}
        {showLedger && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            {h.transactions && h.transactions.length > 0 ? (
              <div className="divide-y divide-slate-800/80">
                {h.transactions.map((t: any) => {
                  if (editingTxnId === t.id) {
                    return (
                      <form
                        key={t.id}
                        onSubmit={(e) => handleEditTransactionSubmit(e, h.symbol)}
                        className="p-2.5 space-y-2 bg-slate-800/60"
                      >
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="date"
                            required
                            value={editTxnForm.date}
                            onChange={(e) =>
                              setEditTxnForm({ ...editTxnForm, date: e.target.value })
                            }
                            className="bg-slate-950 border border-slate-600 rounded px-2 py-1 text-xs text-slate-200"
                          />
                          <select
                            value={editTxnForm.type}
                            onChange={(e) =>
                              setEditTxnForm({ ...editTxnForm, type: e.target.value })
                            }
                            className="bg-slate-950 border border-slate-600 rounded px-2 py-1 text-xs text-white"
                          >
                            <option value="BUY">BUY</option>
                            <option value="SELL">SELL</option>
                            <option value="SET_AVG_PRICE">OVERRIDE AVG</option>
                          </select>
                        </div>
                        <div className="flex gap-1.5">
                          {editTxnForm.type !== 'SET_AVG_PRICE' && (
                            <input
                              type="number"
                              step="any"
                              required
                              placeholder="Shares"
                              value={editTxnForm.quantity}
                              onChange={(e) =>
                                setEditTxnForm({ ...editTxnForm, quantity: e.target.value })
                              }
                              className="w-1/2 bg-slate-950 border border-slate-600 rounded px-2 py-1 text-xs text-white"
                            />
                          )}
                          <input
                            type="number"
                            step="any"
                            required
                            placeholder="Price"
                            value={editTxnForm.price}
                            onChange={(e) =>
                              setEditTxnForm({ ...editTxnForm, price: e.target.value })
                            }
                            className="flex-1 bg-slate-950 border border-slate-600 rounded px-2 py-1 text-xs text-white"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingTxnId(null)}
                            className="px-2.5 py-1 bg-slate-700 text-white text-xs rounded"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={submitLoading}
                            className="px-2.5 py-1 bg-fintech-profit text-white text-xs rounded font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            t.type === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : t.type === 'SELL'
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-slate-600/30 text-slate-300'
                          }`}
                        >
                          {t.type === 'SET_AVG_PRICE' ? 'AVG' : t.type}
                        </span>
                        <span className="text-slate-400 font-mono text-[11px]">
                          {new Date(t.date).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-slate-200 text-[11px]">
                          {t.type === 'SET_AVG_PRICE'
                            ? hideValues
                              ? '****'
                              : formatCurrency(convertValue(t.price, h.currency))
                            : hideValues
                              ? '****'
                              : `${t.quantity} × ${formatCurrency(convertValue(t.price, h.currency))}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTxnId(t.id);
                            setEditTxnForm({
                              type: t.type,
                              quantity: t.quantity.toString(),
                              price: t.price.toString(),
                              date: t.date,
                            });
                          }}
                          className="text-slate-500 hover:text-fintech-accent p-0.5"
                          title="Edit"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTransaction(h.symbol, t.id)}
                          className="text-slate-500 hover:text-rose-400 p-0.5"
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 text-center text-xs text-slate-500 italic">
                No transactions logged yet.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
