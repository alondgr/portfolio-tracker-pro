export type RsiTone = 'oversold' | 'low' | 'neutral' | 'warm' | 'overbought' | 'unknown';

export interface RsiSignal {
  tone: RsiTone;
  label: string;
  shortLabel: string;
  description: string;
  textClass: string;
  badgeClass: string;
  dotClass: string;
}

/**
 * Extracts valid finite positive closing prices from Yahoo Finance chart quotes.
 */
export function extractValidCloses(quotes: Array<{ close?: number | null }> | null | undefined): number[] {
  if (!Array.isArray(quotes)) return [];
  const closes: number[] = [];
  for (const q of quotes) {
    if (q && typeof q.close === 'number' && Number.isFinite(q.close) && q.close > 0) {
      closes.push(q.close);
    }
  }
  return closes;
}

/**
 * Computes Wilder's Relative Strength Index (default 14-period) from chronological closing prices.
 * Matches standard TradingView / Yahoo Finance RSI-14 calculation.
 * Returns null if fewer than `period + 1` valid closes are provided.
 */
export function calculateRSI(closes: number[], period: number = 14): number | null {
  if (!Array.isArray(closes) || period <= 0) return null;

  const validCloses = closes.filter((c) => typeof c === 'number' && Number.isFinite(c) && c > 0);
  if (validCloses.length < period + 1) return null;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const change = validCloses[i] - validCloses[i - 1];
    if (change > 0) gainSum += change;
    else if (change < 0) lossSum += -change;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < validCloses.length; i++) {
    const change = validCloses[i] - validCloses[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) {
    return avgGain === 0 ? 50 : 100;
  }

  const rs = avgGain / avgLoss;
  const rsi = 100 - 100 / (1 + rs);
  return Math.round(rsi * 10) / 10;
}

/**
 * Classifies an RSI value into an intuitive technical momentum zone with styling classes.
 */
export function getRsiSignal(rsi: number | null | undefined): RsiSignal {
  if (rsi === null || rsi === undefined || !Number.isFinite(rsi)) {
    return {
      tone: 'unknown',
      label: 'N/A',
      shortLabel: 'N/A',
      description: 'Not enough daily price history yet to compute 14-day RSI.',
      textClass: 'text-fintech-muted',
      badgeClass: 'bg-slate-800/80 text-slate-400 border border-slate-700/60',
      dotClass: 'bg-slate-500',
    };
  }

  if (rsi <= 30) {
    return {
      tone: 'oversold',
      label: 'Oversold',
      shortLabel: 'OVERSOLD',
      description: `14-day RSI ${rsi.toFixed(1)} (≤30): Oversold — heavy recent selling pressure; potential rebound zone.`,
      textClass: 'text-emerald-400',
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
      dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
    };
  }

  if (rsi < 40) {
    return {
      tone: 'low',
      label: 'Approaching Oversold',
      shortLabel: 'LOW',
      description: `14-day RSI ${rsi.toFixed(1)} (30–40): Cooling momentum — approaching oversold territory.`,
      textClass: 'text-teal-300',
      badgeClass: 'bg-teal-500/15 text-teal-300 border border-teal-500/30',
      dotClass: 'bg-teal-300',
    };
  }

  if (rsi <= 60) {
    return {
      tone: 'neutral',
      label: 'Neutral',
      shortLabel: 'NEUTRAL',
      description: `14-day RSI ${rsi.toFixed(1)} (40–60): Balanced momentum — neither overbought nor oversold.`,
      textClass: 'text-slate-200',
      badgeClass: 'bg-slate-700/60 text-slate-300 border border-slate-600/60',
      dotClass: 'bg-slate-300',
    };
  }

  if (rsi < 70) {
    return {
      tone: 'warm',
      label: 'Approaching Overbought',
      shortLabel: 'WARM',
      description: `14-day RSI ${rsi.toFixed(1)} (60–70): Strong upward momentum — approaching overbought territory.`,
      textClass: 'text-amber-300',
      badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/35',
      dotClass: 'bg-amber-400',
    };
  }

  return {
    tone: 'overbought',
    label: 'Overbought',
    shortLabel: 'OVERBOUGHT',
    description: `14-day RSI ${rsi.toFixed(1)} (≥70): Overbought — extended rally; potential pullback or consolidation zone.`,
    textClass: 'text-rose-400',
    badgeClass: 'bg-rose-500/20 text-rose-300 border border-rose-500/40',
    dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]',
  };
}
