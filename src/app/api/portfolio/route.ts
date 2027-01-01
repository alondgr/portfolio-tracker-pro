export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/prisma';
import yf from 'yahoo-finance2';
import { calculateDividends } from '@/lib/dividends';
import { computeHoldingMetrics } from '@/lib/portfolioMath';
import { calculateRSI, extractValidCloses } from '@/lib/rsi';
import { requireAuthenticatedUser } from '@/lib/authGuard';
import { evaluateQuoteFreshness, normalizeTradingSession } from '@/lib/marketSession';
import { parse23HourEquityTick, resolveQuoteTickTimestampIso } from '@/lib/quoteNormalizer';

// Helper to reliably read holdings from database
async function getHoldings(userId: string) {
  try {
    const dbTransactions = await prisma.transaction.findMany({
      where: { userId },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }]
    });

    // Group transactions by symbol
    const holdingsMap: Record<string, any> = {};
    
    dbTransactions.forEach(t => {
      if (!holdingsMap[t.symbol]) {
        holdingsMap[t.symbol] = {
          symbol: t.symbol,
          transactions: []
        };
      }
      
      holdingsMap[t.symbol].transactions.push({
        id: t.id,
        type: t.type,
        date: t.date,
        quantity: t.quantity,
        price: t.avgBuyPrice,
        createdAt: t.createdAt
      });
    });

    return Object.values(holdingsMap);
  } catch (error) {
    console.error('Error reading from database:', error);
    return [];
  }
}

// GET: Fetch our holdings, compute aggregate values from transactions, and get real-time quotes
export async function GET() {
  const yahooFinance = new (yf.YahooFinance || yf)();
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ holdings: [] });

    const rawHoldings = await getHoldings(userId);
    
    if (rawHoldings.length === 0) {
      return NextResponse.json({ holdings: [] });
    }

    // Process transactions into aggregates
    const holdings = rawHoldings.map((h: any) => {
      const { quantity, avgBuyPrice, realizedPL, ledgerTxns } = computeHoldingMetrics(h.transactions || []);

      return {
        ...h,
        quantity,
        avgBuyPrice,
        realizedPL,
        transactions: ledgerTxns
      };
    }).filter((h: any) => h.transactions.length > 0);

    const symbols = holdings.map((h: any) => h.symbol);
    
    const quotes = await yahooFinance.quote(symbols);
    
    const quotesMap: Record<string, any> = {};
    if (Array.isArray(quotes)) {
      (quotes as any[]).forEach((q: any) => quotesMap[q.symbol] = q);
    } else if (quotes) {
      quotesMap[(quotes as any).symbol] = quotes;
    }

    const enrichedHoldings = await Promise.all(holdings.map(async (holding: any) => {
      const q = quotesMap[holding.symbol];
      const normalized = q ? parse23HourEquityTick(q) : null;
      const currentPrice = (normalized && normalized.price > 0)
        ? normalized.price
        : (q?.regularMarketPrice || q?.postMarketPrice || holding.avgBuyPrice);
      const name = q?.longName || q?.shortName || holding.symbol;
      const sessionState = normalized
        ? (normalized.sessionStatus.state === 'WEEKEND_HOLIDAY_CLOSED'
            ? 'CLOSED'
            : normalized.sessionStatus.state === 'DAILY_BREAK'
              ? 'DAILY_BREAK'
              : normalized.sessionStatus.state === 'LIVE_REGULAR'
                ? 'REGULAR'
                : normalizeTradingSession(q?.market_status ?? q?.marketState))
        : 'CLOSED';
      const rawTime = (q && normalized)
        ? resolveQuoteTickTimestampIso(q, normalized.sessionStatus)
        : new Date().toISOString();
      const freshness = evaluateQuoteFreshness(rawTime, sessionState);
      
      let sector = "Unknown";
      let industry = "Unknown";
      let explanation = "";
      let yieldPct = 0;
      let exDividendDate = null;
      let dividendDate = null;
      
      try {
        const summary = (await yahooFinance.quoteSummary(holding.symbol, { modules: ['assetProfile', 'summaryDetail', 'calendarEvents'] })) as any;
        sector = summary.assetProfile?.sector || "Unknown";
        industry = summary.assetProfile?.industry || "Unknown";
        explanation = summary.assetProfile?.longBusinessSummary || "";
        yieldPct = summary.summaryDetail?.dividendYield ? summary.summaryDetail.dividendYield * 100 : 0;
        exDividendDate = summary.summaryDetail?.exDividendDate || summary.calendarEvents?.exDividendDate || null;
        dividendDate = summary.calendarEvents?.dividendDate || null;
      } catch (e) {
        console.log(`Failed fetching assetProfile for ${holding.symbol}`);
      }
      
      const marketValue = currentPrice * holding.quantity;
      const costBasis = holding.avgBuyPrice * holding.quantity;
      const unrealizedPL = marketValue - costBasis;
      const unrealizedPLPercent = costBasis !== 0 ? (unrealizedPL / costBasis) * 100 : 0;
      
      const isOvernightOverride =
        normalized?.sessionStatus.state === 'LIVE_OVERNIGHT' &&
        q?.regularMarketPrice != null &&
        normalized.price !== Number(q.regularMarketPrice);
      const dailyChange = isOvernightOverride
        ? normalized!.dailyChange
        : (q?.regularMarketChange ?? normalized?.dailyChange ?? 0);
      const dailyChangePct = isOvernightOverride
        ? normalized!.dailyChangePct
        : (q?.regularMarketChangePercent ?? normalized?.dailyChangePct ?? 0);
      
      let totalDividendsReceived = 0;
      let dividendHistory: any[] = [];
      let rsi14: number | null = null;
      try {
        const rsiLookbackDate = new Date();
        rsiLookbackDate.setDate(rsiLookbackDate.getDate() - 180);
        const rsiStartStr = rsiLookbackDate.toISOString().split('T')[0];

        let chartStartStr = rsiStartStr;
        if (holding.transactions && holding.transactions.length > 0) {
          const earliestDateStr = holding.transactions.reduce(
            (min: string, t: any) => (new Date(t.date) < new Date(min) ? t.date : min),
            holding.transactions[0].date
          );
          if (new Date(earliestDateStr) < rsiLookbackDate) {
            chartStartStr = earliestDateStr;
          }
        }

        const chartData = await yahooFinance.chart(holding.symbol, {
          period1: chartStartStr,
          interval: '1d',
          events: 'div',
        });

        const closes = extractValidCloses(chartData?.quotes as any[]);
        rsi14 = calculateRSI(closes, 14);

        if (holding.transactions && holding.transactions.length > 0 && chartData.events && chartData.events.dividends) {
          const divResult = calculateDividends(
            holding.transactions,
            chartData.events.dividends as any[],
            holding.symbol,
            q?.currency || 'USD'
          );
          totalDividendsReceived = divResult.totalDividendsReceived;
          dividendHistory = divResult.dividendHistory;
        }
      } catch (e: any) {
        console.log(`Failed fetching chart/dividends/RSI for ${holding.symbol}:`, e.message);
      }
      
      return {
        ...holding,
        name,
        currentPrice,
        currency: q?.currency || 'USD',
        marketValue,
        unrealizedPL,
        unrealizedPLPercent,
        dailyChange,
        dailyChangePct,
        rsi14,
        totalDividendsReceived,
        dividendHistory,
        sector,
        industry,
        explanation,
        yieldPct,
        exDividendDate,
        dividendDate,
        marketDate: q?.regularMarketTime || null,
        sessionState,
        sessionStatus: normalized?.sessionStatus || { state: 'WEEKEND_HOLIDAY_CLOSED', activeTradeDate: new Date().toISOString().slice(0, 10) },
        isQuoteStale: freshness.isStale,
        freshnessLabel: freshness.label,
      };
    }));

    return NextResponse.json({ holdings: enrichedHoldings });
  } catch (error: any) {
    console.error('Error in GET /api/portfolio:', error);
    return NextResponse.json({ error: 'Failed to fetch portfolio data: ' + error.message }, { status: 500 });
  }
}

// POST: Add new holding, add transaction, or delete transaction
export async function POST(request: Request) {
  try {
    const authResult = await requireAuthenticatedUser();
    if (!authResult.authorized) return authResult.response;
    const { userId } = authResult;

    const body = await request.json();
    const { action, symbol, type, quantity, price, date, transactionId } = body;
    
    if (action === 'deleteTransaction') {
      if (transactionId) {
        await prisma.transaction.deleteMany({
          where: { id: transactionId, userId }
        });
      }
    } else if (action === 'editTransaction') {
      if (transactionId) {
        await prisma.transaction.updateMany({
          where: { id: transactionId, userId },
          data: {
            type: type || 'BUY',
            quantity: Number(quantity),
            avgBuyPrice: Number(price),
            date: date
          }
        });
      }
    } else {
      if (!symbol) {
        return NextResponse.json({ error: 'Symbol is required' }, { status: 400 });
      }
      
      await prisma.transaction.create({
        data: {
          userId,
          symbol: symbol.toUpperCase(),
          type: type || 'BUY',
          quantity: Number(quantity),
          avgBuyPrice: Number(price),
          date: date || new Date().toISOString().split('T')[0]
        }
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error in POST /api/portfolio:', error);
    return NextResponse.json({ error: 'Failed to save transaction: ' + error.message }, { status: 500 });
  }
}
