import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/prisma';
import yf from 'yahoo-finance2';
import { requireAuthenticatedUser } from '@/lib/authGuard';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ watchlist: [] });

    const watchlistItems = await prisma.watchlist.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });

    if (watchlistItems.length === 0) {
      return NextResponse.json({ watchlist: [] });
    }

    const symbols = watchlistItems.map((item: any) => item.symbol);
    
    const yahooFinance = new (yf.YahooFinance || yf)();
    
    const quotesMap: Record<string, any> = {};
    try {
      const batchQuotes = await yahooFinance.quote(symbols);
      const quoteList = Array.isArray(batchQuotes) ? batchQuotes : (batchQuotes ? [batchQuotes] : []);
      quoteList.forEach((q: any) => {
        if (q && q.symbol) {
          quotesMap[q.symbol] = {
            price: q.regularMarketPrice || q.postMarketPrice || 0,
            change: q.regularMarketChangePercent || 0,
            changeAbs: q.regularMarketChange || 0,
            name: q.shortName || q.longName || q.symbol,
            currency: q.currency || 'USD',
            sector: "Unknown",
            industry: "Unknown",
            explanation: "",
          };
        }
      });
    } catch (err) {
      console.error('Batch watchlist quote error:', err);
    }

    await Promise.all(symbols.map(async (sym: string) => {
      try {
        const summary = await yahooFinance.quoteSummary(sym, { modules: ['assetProfile'] }) as any;
        if (quotesMap[sym]) {
          quotesMap[sym].sector = summary.assetProfile?.sector || "Unknown";
          quotesMap[sym].industry = summary.assetProfile?.industry || "Unknown";
          quotesMap[sym].explanation = summary.assetProfile?.longBusinessSummary || "";
        }
      } catch (e) {
        // Ignore if assetProfile is unavailable for index/crypto/ETF
      }
    }));

    const enrichedWatchlist = watchlistItems.map((item: any) => {
      const q = quotesMap[item.symbol];
      const currentPrice = q?.price || 0;
      let sinceAddedChange = 0;
      let sinceAddedChangePct = 0;
      
      if (item.addedPrice && currentPrice > 0) {
        sinceAddedChange = currentPrice - item.addedPrice;
        sinceAddedChangePct = (sinceAddedChange / item.addedPrice) * 100;
      }

      return {
        id: item.id,
        symbol: item.symbol,
        isStarred: item.isStarred,
        addedPrice: item.addedPrice,
        sinceAddedChange,
        sinceAddedChangePct,
        name: q?.name || item.symbol,
        price: currentPrice,
        change: q?.change || 0,
        changeAbs: q?.changeAbs || 0,
        currency: q?.currency || 'USD',
        sector: q?.sector || "Unknown",
        industry: q?.industry || "Unknown",
        explanation: q?.explanation || "",
      };
    });

    return NextResponse.json({ watchlist: enrichedWatchlist });
  } catch (error: any) {
    console.error('Error fetching watchlist:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authResult = await requireAuthenticatedUser();
    if (!authResult.authorized) return authResult.response;
    const { userId } = authResult;

    const body = await request.json();
    const { action, symbol, id } = body;

    if (action === 'add') {
      if (!symbol) return NextResponse.json({ error: 'Symbol is required' }, { status: 400 });
      
      const existing = await prisma.watchlist.findUnique({
        where: {
          userId_symbol: {
            userId,
            symbol: symbol.toUpperCase()
          }
        }
      });

      if (!existing) {
        let addedPrice = null;
        try {
          const yahooFinance = new (yf.YahooFinance || yf)();
          const q = await yahooFinance.quote(symbol.toUpperCase());
          addedPrice = q?.regularMarketPrice || null;
        } catch (e) {}

        await prisma.watchlist.create({
          data: {
            userId,
            symbol: symbol.toUpperCase(),
            addedPrice
          }
        });
      }
    } else if (action === 'remove') {
      if (id) {
        await prisma.watchlist.deleteMany({
          where: { id, userId }
        });
      } else if (symbol) {
        await prisma.watchlist.deleteMany({
          where: { symbol: symbol.toUpperCase(), userId }
        });
      }
    } else if (action === 'star') {
      const starredCount = await prisma.watchlist.count({
        where: { userId, isStarred: true }
      });

      if (starredCount >= 3) {
        return NextResponse.json({ error: 'You can only star up to 3 stocks' }, { status: 400 });
      }

      if (id) {
        await prisma.watchlist.updateMany({
          where: { id, userId },
          data: { isStarred: true }
        });
      } else if (symbol) {
        await prisma.watchlist.updateMany({
          where: { symbol: symbol.toUpperCase(), userId },
          data: { isStarred: true }
        });
      }
    } else if (action === 'unstar') {
      if (id) {
        await prisma.watchlist.updateMany({
          where: { id, userId },
          data: { isStarred: false }
        });
      } else if (symbol) {
        await prisma.watchlist.updateMany({
          where: { symbol: symbol.toUpperCase(), userId },
          data: { isStarred: false }
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error in POST /api/watchlist:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
