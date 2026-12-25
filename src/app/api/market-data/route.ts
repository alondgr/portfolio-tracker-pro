import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import yf from 'yahoo-finance2';
import { validateUtcTimestampDrift } from '@/lib/marketFetch';
import { evaluateQuoteFreshness, normalizeTradingSession } from '@/lib/marketSession';
import {
  computeActiveTradeDateET,
  parse23HourEquityTick,
  resolveQuoteTickTimestampIso,
} from '@/lib/quoteNormalizer';
import { calculateRSI, extractValidCloses } from '@/lib/rsi';

export const dynamic = 'force-dynamic';

const QUOTE_CACHE_TTL_MS = 60 * 1000;
const quoteBatchCache = new Map<string, { timestamp: number; tradeDate: string; results: any[] }>();

export async function GET(request: Request) {
  try {
    const reqTimestamp = request.headers.get('X-Request-Timestamp');
    const driftCheck = validateUtcTimestampDrift(reqTimestamp);
    if (!driftCheck.valid) {
      return NextResponse.json(
        { error: 'Invalid Timestamp: request clock drift exceeds 30s UTC window', driftMs: driftCheck.driftMs },
        { status: 403 }
      );
    }

    // Public API - allowed for Ghost users
    const { searchParams } = new URL(request.url);
    const querySymbols = searchParams.get('symbols');

    const yahooFinance = new (yf.YahooFinance || yf)();
    
    // Global Indices and major assets OR requested user symbols
    const symbols = querySymbols ? querySymbols.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) : [
      '^GSPC', // S&P 500
      '^IXIC', // NASDAQ
      '^DJI',  // Dow Jones
      'BTC-USD', 
      'ETH-USD', 
      'GC=F',   // Gold
      'SI=F',   // Silver
      'HG=F',   // Copper
      'CL=F',   // WTI Crude Oil
      'VNQ',    // Real Estate
      '^VIX',   // VIX
      '^TNX',   // 10Y Yield
      'DX-Y.NYB' // DXY
    ];

    const activeTradeDate = computeActiveTradeDateET();
    const cacheKey = `${activeTradeDate}|${symbols.slice().sort((a, b) => a.localeCompare(b)).join(',')}`;
    const cached = quoteBatchCache.get(cacheKey);
    if (
      cached &&
      cached.tradeDate === activeTradeDate &&
      Date.now() - cached.timestamp < QUOTE_CACHE_TTL_MS
    ) {
      return NextResponse.json(
        { results: cached.results, cached: true, tradeDate: activeTradeDate },
        { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' } }
      );
    }

    // Single batch request for all symbols to respect provider burst rate limits
    const quotes = await yahooFinance.quote(symbols);
    
    let results = (Array.isArray(quotes) ? quotes : [quotes]).map((q: any) => {
      const normalized = parse23HourEquityTick(q);
      // Derive freshness session from normalized 23/5 sessionStatus so pre-holiday
      // cutoffs and holiday-closed states never falsely flash Delayed Quote
      const sessionState =
        normalized.sessionStatus.state === 'WEEKEND_HOLIDAY_CLOSED'
          ? 'CLOSED'
          : normalized.sessionStatus.state === 'DAILY_BREAK'
            ? 'DAILY_BREAK'
            : normalized.sessionStatus.state === 'LIVE_REGULAR'
              ? 'REGULAR'
              : normalizeTradingSession(q.market_status ?? q.marketState);
      const rawTime = resolveQuoteTickTimestampIso(q, normalized.sessionStatus);
      const freshness = evaluateQuoteFreshness(rawTime, sessionState);
      const isOvernightOverride =
        normalized.sessionStatus.state === 'LIVE_OVERNIGHT' &&
        q.regularMarketPrice != null &&
        normalized.price !== Number(q.regularMarketPrice);

      return {
        symbol: normalized.ticker,
        price: normalized.price,
        prevClose: normalized.prevClose,
        change: isOvernightOverride
          ? normalized.dailyChangePct
          : q.regularMarketChangePercent ?? normalized.dailyChangePct,
        changeAbs: isOvernightOverride
          ? normalized.dailyChange
          : q.regularMarketChange ?? normalized.dailyChange,
        tradeDate: normalized.tradeDate,
        isDailyMaintenanceBreak: normalized.isDailyMaintenanceBreak,
        sessionStatus: normalized.sessionStatus,
        name: q.shortName || normalized.ticker,
        currency: q.currency || 'USD',
        sessionState,
        isQuoteStale: freshness.isStale,
        freshnessLabel: freshness.label,
      };
    });

    if (querySymbols) {
      const rsiLookbackDate = new Date();
      rsiLookbackDate.setDate(rsiLookbackDate.getDate() - 180);
      const rsiStartStr = rsiLookbackDate.toISOString().split('T')[0];

      results = await Promise.all(results.map(async (r: any) => {
        let sector = "Unknown";
        let industry = "Unknown";
        let explanation = "";
        let rsi14: number | null = null;
        await Promise.all([
          (async () => {
            try {
              const summary = (await yahooFinance.quoteSummary(r.symbol, { modules: ['assetProfile'] })) as any;
              sector = summary.assetProfile?.sector || "Unknown";
              industry = summary.assetProfile?.industry || "Unknown";
              explanation = summary.assetProfile?.longBusinessSummary || "";
            } catch (e) {
              // ignore error if profile not found
            }
          })(),
          (async () => {
            try {
              const chartData = await yahooFinance.chart(r.symbol, { period1: rsiStartStr, interval: '1d' });
              rsi14 = calculateRSI(extractValidCloses(chartData?.quotes as any[]), 14);
            } catch (e) {
              // ignore error if chart history not found
            }
          })(),
        ]);
        return { ...r, sector, industry, explanation, rsi14 };
      }));
    }

    quoteBatchCache.set(cacheKey, { timestamp: Date.now(), tradeDate: activeTradeDate, results });

    return NextResponse.json(
      { results, isStale: false, lastGoodTimestamp: Date.now(), tradeDate: activeTradeDate },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' } }
    );
  } catch (error: any) {
    console.error('Market Data API Error:', error);
    // Serve last-known-good cached quotes tagged with isStale: true instead of zeroing UI metrics
    const { searchParams } = new URL(request.url);
    const querySymbols = searchParams.get('symbols');
    const fallbackSymbols = querySymbols
      ? querySymbols.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
      : ['^GSPC', '^IXIC', '^DJI', 'BTC-USD', 'ETH-USD', 'GC=F', 'SI=F', 'HG=F', 'CL=F', 'VNQ', '^VIX', '^TNX', 'DX-Y.NYB'];
    const fallbackKey = `${computeActiveTradeDateET()}|${fallbackSymbols.slice().sort((a, b) => a.localeCompare(b)).join(',')}`;
    const staleEntry = quoteBatchCache.get(fallbackKey);
    if (staleEntry) {
      return NextResponse.json({
        results: staleEntry.results,
        isStale: true,
        lastGoodTimestamp: staleEntry.timestamp,
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
