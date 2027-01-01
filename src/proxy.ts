import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

// Note (Next.js 16.5+ / Vercel Dec 2026 Policy): Proxy/middleware is routing convenience only,
// NOT a security boundary. Every protected API Route Handler enforces session auth directly
// at the handler/data-access layer via `requireAuthenticatedUser()` / `auth()`.
const isPublicRoute = createRouteMatcher([
  '/',
  '/reports',
  '/api/health',
  '/api/price',
  '/api/market-data',
  '/api/exchange-rates',
  '/api/fx',
  '/api/top-market-cap',
  '/api/portfolio',
  '/api/performance',
  '/api/search',
  '/api/parse-broker-report'
]);

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request)) {
    await auth.protect();
  }
});

export const config = {
  matcher: ['/((?!.+\\.[\\w]+$|_next).*)', '/', '/(api|trpc)(.*)'],
};
