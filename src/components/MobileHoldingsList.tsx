"use client";

import React from 'react';
import { ChevronDown, ChevronUp, Edit2, Info, Plus, Trash2 } from 'lucide-react';

interface MobileHoldingsListProps {
  holdings: any[];
  aiResults: any[];
  totalMarketValue: number;
  hideValues: boolean;
  convertValue: (val: number, fromCurrency?: string) => number;
  formatCurrency: (val: number, noDecimals?: boolean) => string;
  expandedRows: Record<string, boolean>;
  toggleRow: (symbol: string) => void;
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

export default function MobileHoldingsList({
  holdings,
  aiResults,
  totalMarketValue,
  hideValues,
  convertValue,
  formatCurrency,
  expandedRows,
  toggleRow,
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
}: MobileHoldingsListProps) {
  if (holdings.length === 0) {
    return (
      <div className="md:hidden p-6 text-center text-sm text-fintech-muted">
        No holdings found. Tap &quot;+ Add&quot; to start tracking.
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800/80 md:hidden">
      {holdings.map((h) => {
        const isRowProfit = (h.unrealizedPL || 0) >= 0;
        const dailyPct = h.dailyChangePct || 0;
        const isUp = dailyPct >= 0;
        const isExpanded = expandedRows[h.symbol] || false;
        const convertedMarketValue = convertValue(h.marketValue || 0, h.currency);
        const convertedCostBasis = convertValue((h.avgBuyPrice || 0) * (h.quantity || 0), h.currency);
        const convertedAvgPrice = convertValue(h.avgBuyPrice || 0, h.currency);
        const convertedCurrentPrice = convertValue(h.currentPrice || 0, h.currency);
        const convertedUnrealizedPL = convertValue(h.unrealizedPL || 0, h.currency);
        const convertedDividends = convertValue(h.totalDividendsReceived || 0, h.currency);
        const weightPct =
          totalMarketValue > 0 && h.marketValue
            ? (convertedMarketValue / totalMarketValue) * 100
            : 0;
        const aiData = aiResults.find((r) => r.symbol === h.symbol);
        const isTrinity =
          aiData && aiData.garpScore >= 75 && aiData.moatScore >= 75 && aiData.valueScore >= 75;
        const isConfluence =
          aiData &&
          !isTrinity &&
          [aiData.garpScore, aiData.moatScore, aiData.valueScore].filter((s: number) => s >= 75)
            .length >= 2;

        return (
          <div key={h.symbol} className={isExpanded ? 'bg-slate-900/50' : ''}>
            {/* Dense Single-Line Row: Ticker/Shares on Left, Market Value / Daily % on Right */}
            <button
              type="button"
              onClick={() => toggleRow(h.symbol)}
              className="flex w-full items-center justify-between py-2.5 px-3 text-left active:bg-slate-800/60 transition-colors"
            >
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="font-mono text-sm font-bold tracking-tight"
                    style={{
                      color: isRowProfit
                        ? 'rgba(138, 255, 213, 0.92)'
                        : 'rgba(243, 129, 129, 0.92)',
                    }}
                  >
                    {h.symbol}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {hideValues ? '****' : `${h.quantity} sh`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right font-mono">
                  <div className="text-sm font-semibold text-slate-100 leading-tight">
                    {hideValues ? '****' : formatCurrency(convertedMarketValue)}
                  </div>
                  <div
                    className={`text-[11px] font-semibold leading-tight ${
                      isUp ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isUp ? '+' : ''}
                    {dailyPct.toFixed(2)}%
                  </div>
                </div>
                <span className="text-slate-500">
                  {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>
              </div>
            </button>

            {/* Expanded Inline Accordion: Core Metrics + Transaction Ledger */}
            {isExpanded && (
              <div className="px-3 pb-3 pt-1.5 border-t border-slate-800/70 bg-slate-950/50 space-y-2.5">
                {/* 2x3 Compact Metrics Grid */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Cost Basis
                    </div>
                    <div className="font-mono font-semibold text-slate-100">
                      {hideValues ? '****' : formatCurrency(convertedCostBasis)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Avg / Curr Price
                    </div>
                    <div className="font-mono font-semibold text-slate-100 truncate">
                      {hideValues ? '****' : formatCurrency(convertedAvgPrice)}{' '}
                      <span className="text-slate-400 font-normal">
                        / {formatCurrency(convertedCurrentPrice)}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Open P/L ({weightPct.toFixed(1)}% wt)
                    </div>
                    <div
                      className={`font-mono font-bold ${
                        isRowProfit ? 'text-fintech-profit' : 'text-fintech-loss'
                      }`}
                    >
                      {hideValues
                        ? '****'
                        : `${isRowProfit ? '+' : ''}${formatCurrency(convertedUnrealizedPL)}`}{' '}
                      <span className="text-[11px] opacity-85">
                        ({isRowProfit ? '+' : ''}
                        {(h.unrealizedPLPercent ?? h.unrealizedPLPct ?? 0).toFixed(2)}%)
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Dividends
                    </div>
                    <div className="font-mono font-semibold text-[#00FF88]">
                      {hideValues ? '****' : formatCurrency(convertedDividends)}{' '}
                      <span className="text-[10px] text-slate-400 font-normal">
                        ({(h.yieldPct || 0).toFixed(2)}%)
                      </span>
                    </div>
                  </div>
                </div>

                {/* AI Score Row + Quick Actions */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-slate-400 font-medium">AI:</span>
                    {aiData ? (
                      <>
                        <span className="font-mono text-indigo-300">G:{aiData.garpScore}</span>
                        <span className="font-mono text-purple-300">M:{aiData.moatScore}</span>
                        <span className="font-mono text-amber-300">V:{aiData.valueScore}</span>
                        {(isTrinity || isConfluence) && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                              isTrinity
                                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-white'
                                : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white'
                            }`}
                          >
                            {isTrinity ? 'TRINITY' : 'CONF'}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-500">Not scored</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectExplanation(h.symbol);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] text-slate-200 hover:text-white"
                    >
                      <Info size={12} className="text-fintech-accent" /> Thesis
                    </button>
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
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
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-fintech-accent/20 text-fintech-accent text-[11px] font-semibold"
                    >
                      <Plus size={12} /> {txnFormActiveSymbol === h.symbol ? 'Cancel' : 'Trade'}
                    </button>
                  </div>
                </div>

                {/* Inline Add Transaction Form */}
                {txnFormActiveSymbol === h.symbol && (
                  <form
                    onSubmit={(e) => handleAddTransaction(e, h.symbol)}
                    className="p-2.5 rounded-lg border border-fintech-border bg-slate-900/90 space-y-2"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Action</label>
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
                          className="w-full bg-slate-950 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-white"
                        >
                          <option value="BUY">Buy</option>
                          <option value="SELL">Sell</option>
                          <option value="SET_AVG_PRICE">Override Avg</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Date</label>
                        <input
                          type="date"
                          required
                          value={txnForm.date}
                          onChange={(e) => setTxnForm({ ...txnForm, date: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-200"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {txnForm.type !== 'SET_AVG_PRICE' && (
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">Shares</label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={txnForm.quantity}
                            onChange={(e) => setTxnForm({ ...txnForm, quantity: e.target.value })}
                            placeholder="e.g. 5"
                            className="w-full bg-slate-950 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-white"
                          />
                        </div>
                      )}
                      <div className={txnForm.type === 'SET_AVG_PRICE' ? 'col-span-2' : ''}>
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {txnForm.type === 'SET_AVG_PRICE' ? 'New Avg Price' : 'Price'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={txnForm.price}
                          onChange={(e) => setTxnForm({ ...txnForm, price: e.target.value })}
                          placeholder="150.00"
                          className="w-full bg-slate-950 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-white"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitLoading}
                      className="w-full bg-fintech-accent hover:bg-blue-600 text-white font-semibold py-1.5 rounded-md text-xs disabled:opacity-50"
                    >
                      {submitLoading ? 'Saving...' : 'Save Transaction'}
                    </button>
                  </form>
                )}

                {/* Compact Mobile Transaction Ledger */}
                {h.transactions && h.transactions.length > 0 && (
                  <div className="rounded-lg border border-slate-800/80 bg-slate-900/60 overflow-hidden">
                    <div className="px-2.5 py-1.5 bg-slate-800/50 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Transactions ({h.transactions.length})
                    </div>
                    <div className="divide-y divide-slate-800/70">
                      {h.transactions.map((t: any) => {
                        if (editingTxnId === t.id) {
                          return (
                            <form
                              key={t.id}
                              onSubmit={(e) => handleEditTransactionSubmit(e, h.symbol)}
                              className="p-2 space-y-1.5 bg-slate-800/60"
                            >
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="date"
                                  required
                                  value={editTxnForm.date}
                                  onChange={(e) =>
                                    setEditTxnForm({ ...editTxnForm, date: e.target.value })
                                  }
                                  className="bg-slate-950 border border-slate-600 rounded px-1.5 py-1 text-[11px] text-slate-200"
                                />
                                <select
                                  value={editTxnForm.type}
                                  onChange={(e) =>
                                    setEditTxnForm({ ...editTxnForm, type: e.target.value })
                                  }
                                  className="bg-slate-950 border border-slate-600 rounded px-1.5 py-1 text-[11px] text-white"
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
                                    className="w-1/2 bg-slate-950 border border-slate-600 rounded px-1.5 py-1 text-[11px] text-white"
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
                                  className="flex-1 bg-slate-950 border border-slate-600 rounded px-1.5 py-1 text-[11px] text-white"
                                />
                              </div>
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingTxnId(null)}
                                  className="px-2 py-1 bg-slate-700 text-white text-[11px] rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={submitLoading}
                                  className="px-2 py-1 bg-fintech-profit text-white text-[11px] rounded font-semibold"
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
                            className="flex items-center justify-between px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  t.type === 'BUY'
                                    ? 'bg-fintech-profit/20 text-emerald-400'
                                    : t.type === 'SELL'
                                      ? 'bg-rose-500/20 text-rose-400'
                                      : 'bg-slate-600/30 text-slate-300'
                                }`}
                              >
                                {t.type === 'SET_AVG_PRICE' ? 'AVG' : t.type}
                              </span>
                              <span className="text-slate-400 font-mono">
                                {new Date(t.date).toLocaleDateString('en-GB', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: '2-digit',
                                })}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-mono">
                              <span className="text-slate-200">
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
                                <Edit2 size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTransaction(h.symbol, t.id)}
                                className="text-slate-500 hover:text-rose-400 p-0.5"
                                title="Delete"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
