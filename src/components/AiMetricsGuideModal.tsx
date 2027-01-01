"use client";

import React from 'react';
import { Sparkles, X, TrendingUp, Shield, Gem } from 'lucide-react';

interface AiMetricsGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export default function AiMetricsGuideModal({ open, onClose }: AiMetricsGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-fintech-card border border-fintech-border w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-fintech-border flex items-center justify-between bg-slate-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-indigo-500/30 flex items-center justify-center">
              <Sparkles size={18} className="text-indigo-300" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white leading-tight">
                AI Fundamental Metrics (G · M · V)
              </h2>
              <p className="text-xs text-fintech-muted">
                Scored 10–99 per pillar · 50 is neutral · 75+ signals high conviction
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-fintech-muted hover:text-white transition-colors p-1 rounded-lg hover:bg-slate-800"
            aria-label="Close AI Metrics Guide"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-3.5">
          {/* G — GARP */}
          <div className="rounded-xl p-4 bg-indigo-950/25 border border-indigo-500/30">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-indigo-500/25 border border-indigo-400/40 text-indigo-300 font-mono font-extrabold text-xs flex items-center justify-center">
                  G
                </span>
                <span className="font-bold text-indigo-200 text-sm flex items-center gap-1.5">
                  <TrendingUp size={14} className="text-indigo-400" />
                  GARP — Growth at a Reasonable Price
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Evaluates sustainable growth without extreme overvaluation. Rewards strong{' '}
              <strong className="text-white">revenue growth (&gt;15%)</strong>, high{' '}
              <strong className="text-white">operating margins (&gt;20%)</strong> &amp;{' '}
              <strong className="text-white">ROE (&gt;15%)</strong>, sensible{' '}
              <strong className="text-white">Forward P/E</strong>, and institutional Buy consensus.
            </p>
          </div>

          {/* M — Fortress Moat */}
          <div className="rounded-xl p-4 bg-purple-950/25 border border-purple-500/30">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-purple-500/25 border border-purple-400/40 text-purple-300 font-mono font-extrabold text-xs flex items-center justify-center">
                  M
                </span>
                <span className="font-bold text-purple-200 text-sm flex items-center gap-1.5">
                  <Shield size={14} className="text-purple-400" />
                  Fortress Moat — Durability &amp; Safety
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Measures balance-sheet resilience and cash generation. Rewards high{' '}
              <strong className="text-white">Free Cash Flow yield (&gt;5–8%)</strong>, low{' '}
              <strong className="text-white">Debt-to-Equity (&lt;50%)</strong>, strong{' '}
              <strong className="text-white">Return on Assets (&gt;15%)</strong>, and defensive low volatility{' '}
              <strong className="text-white">(Beta &lt; 1.0)</strong>.
            </p>
          </div>

          {/* V — Deep Value */}
          <div className="rounded-xl p-4 bg-amber-950/20 border border-amber-500/30">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-amber-500/25 border border-amber-400/40 text-amber-300 font-mono font-extrabold text-xs flex items-center justify-center">
                  V
                </span>
                <span className="font-bold text-amber-200 text-sm flex items-center gap-1.5">
                  <Gem size={14} className="text-amber-400" />
                  Deep Value — Margin of Safety
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Spots stocks trading at a discount to underlying fundamentals. Rewards low{' '}
              <strong className="text-white">Price-to-Book (&lt;1.5–3x)</strong>, low{' '}
              <strong className="text-white">EV/EBITDA (&lt;8–12x)</strong>, low{' '}
              <strong className="text-white">Price-to-Sales (&lt;2x)</strong>, and high{' '}
              <strong className="text-white">dividend yield (&gt;4%)</strong>.
            </p>
          </div>

          {/* Tier Badges */}
          <div className="rounded-xl p-3.5 bg-slate-900/70 border border-fintech-border space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-fintech-muted">
              Conviction Badges
            </div>
            <div className="flex items-start gap-2.5 text-xs text-slate-300">
              <span className="shrink-0 text-[9px] font-bold px-2 py-0.5 rounded bg-gradient-to-r from-emerald-500 to-teal-500 text-white">
                CONFLUENCE
              </span>
              <span>
                Scores <strong className="text-white">75+</strong> on any <strong className="text-white">2</strong> of the 3 metrics (G, M, V).
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-xs text-slate-300">
              <span className="shrink-0 text-[9px] font-bold px-2 py-0.5 rounded bg-gradient-to-r from-amber-400 to-orange-500 text-white">
                TRINITY
              </span>
              <span>
                Rare top-tier pick scoring <strong className="text-white">75+</strong> across <strong className="text-white">all 3</strong> pillars simultaneously.
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-fintech-border bg-slate-900/50">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold transition-colors border border-slate-700/60"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
