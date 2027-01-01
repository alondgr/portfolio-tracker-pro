import { NextResponse } from 'next/server';

export type AuthSession = {
  userId: string | null | undefined;
};

export type AuthGuardResult =
  | { authorized: true; userId: string }
  | { authorized: false; response: NextResponse };

/**
 * Pure Data-Access Layer (DAL) authorization evaluator.
 * Next.js 16.5+ Proxy/Middleware is NOT a security boundary (Vercel Dec 2026 policy):
 * every protected Route Handler and mutation MUST verify an authenticated session
 * directly at the handler / data-access layer.
 */
export function evaluateAuthSession(session: AuthSession | null | undefined): AuthGuardResult {
  const userId = session?.userId;
  if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  return { authorized: true, userId };
}

/**
 * Verifies the active Clerk session directly inside a protected Route Handler or
 * Server Action without relying on middleware / Proxy as a security boundary.
 */
export async function requireAuthenticatedUser(
  getSession?: () => Promise<AuthSession>
): Promise<AuthGuardResult> {
  if (getSession) {
    return evaluateAuthSession(await getSession());
  }
  const { auth } = await import('@clerk/nextjs/server');
  const session = await auth();
  return evaluateAuthSession(session);
}
