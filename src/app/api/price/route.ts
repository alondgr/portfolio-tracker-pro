import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import yf from 'yahoo-finance2';
import { validateUtcTimestampDrift } from '@/lib/marketFetch';
import { parse23HourEquityTick } from '@/lib/quoteNormalizer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const reqTimestamp = request.headers.get('X-Request-Timestamp');
  const driftCheck = validateUtcTimestampDrift(reqTimestamp);
  if (!driftCheck.valid) {
    return NextResponse.json(
      { error: 'Invalid Timestamp: request clock drift exceeds 30s UTC window', driftMs: driftCheck.driftMs },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');
  
  if (!symbol) {
    return NextResponse.json({ error: 'Symbol is required' }, { status: 400 });
  }

  try {
    // Public API - allowed for Ghost users

    const yahooFinance = new (yf.YahooFinance || yf)();
    const quote = await yahooFinance.quote(symbol);
    const normalized = parse23HourEquityTick(quote);
    return NextResponse.json({
      price: normalized.price,
      prevClose: normalized.prevClose,
      tradeDate: normalized.tradeDate,
      sessionStatus: normalized.sessionStatus,
      isDailyMaintenanceBreak: normalized.isDailyMaintenanceBreak,
      timestampUtc: driftCheck.timestampUtc,
    });
  } catch (error: any) {
    console.error('Price API Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
