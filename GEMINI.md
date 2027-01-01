---
description: Project-specific deployment and financial accounting invariants for Portfolio Tracker Pro.
---

# Portfolio Tracker Pro — Project Guardrails

## Vercel & Build Compatibility
- **`engines.node` format**: Always use a Vercel-supported `major.x` string (e.g., `"22.x"`) in `package.json`. Never set exact/patch `>=` ranges (such as `>=22.23.5`), as Vercel rejects them before install.
- **TypeScript & Peer Dependencies**: Keep `tsconfig.json` `compilerOptions.target` at `es2017` or newer (TypeScript 7 removed `es5`), and keep `vercel.json` `installCommand` set to `npm install --legacy-peer-deps`.

## Portfolio Accounting Invariants
- **Dividend Piggy Bank**: Cash dividends already received can never leave the piggy bank. Always compute `totalPortfolioDividends` across **all holdings (both open and closed positions)** using `calculatePiggyBankDividends`.
- **Calendar-Year Realized P/L**: Compute annual realized bottom line by combining profitable sales + losing sales + dividends received in that calendar year using timezone-safe UTC year extraction (`extractCalendarYear`).
