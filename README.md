# SolTrack — Solana Portfolio Tracker

Track any Solana wallet at a glance: SOL + every SPL token, live USD prices, a
value chart, recent transactions and a watchlist. Built for the **Superteam Earn
Build Station Vietnam** bounty (Winter Challenge, Dec 2026 – Jan 2027).

**Live demo:** deploy to Vercel (see below) — no backend, no sign-up, no API key.

## Features

- **Paste-address lookup** — any Solana address, no wallet needed. Invalid
  addresses get a clear error; RPC failures show a retry.
- **Wallet connect** — Phantom and Solflare via `@solana/wallet-adapter`
  (read-only: the app only reads the connected public address, never asks for
  a signature). Connecting auto-loads your portfolio.
- **Holdings** — SOL + all SPL token accounts (Token program **and** Token-2022),
  sorted by USD value, with search/filter, hide-dust toggle (< $1), token logos
  (DexScreener) and share-of-portfolio bars.
- **Live prices** — DexScreener batch API (primary, up to 30 mints/call) with a
  CoinGecko free-API fallback. Tokens with no live price show "—" and are
  excluded from the total — never a fake number.
- **Charts** — portfolio value history, SOL price, and per-token price (click any
  holding row), 7D / 30D ranges, via CoinGecko free market charts. Portfolio
  history is built from real per-token history; tokens without history are held
  at current value and the chart says so.
- **Recent transactions** — latest 8 signatures, decoded: SOL in/out and SPL
  token deltas, with Solscan links.
- **Watchlist** — save addresses in localStorage, one-click reload.
- **Dark, responsive UI** — works on phone and desktop; loading skeletons,
  progress text while pricing thousands of tokens, empty states.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc + vite build -> dist/
npm run preview  # serve the production build locally
```

## Deploy (Vercel)

The repo is deploy-ready: `vercel.json` sets the Vite framework and SPA
rewrites. Either import the repo in the Vercel dashboard (framework: Vite,
build command `npm run build`, output `dist`) or run `vercel` from this
directory. No environment variables are needed — all data comes from public
endpoints. **Not deployed yet** — deployment is a separate decision.

## Data sources (all free, no key)

| Data | Source | Status (verified 2026-12-11 from this VM) |
|---|---|---|
| SOL + SPL balances | Solana mainnet RPC `api.mainnet-beta.solana.com` (fallback `solana-rpc.publicnode.com`) | ✅ `getHealth` ok |
| Token prices | DexScreener `api.dexscreener.com/tokens/v1/solana/` (batch) | ✅ SOL $57.75 live |
| Price fallback | CoinGecko free API `simple/token_price` (1 mint/call on free tier) | ✅ works, rate-limited |
| Price history | CoinGecko `market_chart` (SOL + per-token contract) | ✅ 200 |
| Jupiter Price API | `api.jup.ag/price/v2`, `price.jup.ag/v6`, `lite-api.jup.ag` | ❌ unreachable from this VM (404 / connection failed) — **not used** |
| Token logos | DexScreener pair `info.imageUrl`, letter avatar fallback | ✅ |

## Verified test wallets (live, 2026-12-11)

| Wallet | SOL | Result |
|---|---|---|
| Binance Cold Wallet `9WzDXw…AWWM` | 9,000,003.432443311 | ✅ matches Solscan `9,000,003.432443312` (1 lamport float rounding); 3,152 token accounts; total ~$1.50B priced |
| Binance Cold Wallet (small) `c5f9zf…Qkk` | 1.064961213 | ✅ exact match with Solscan; 12 token accounts; total $61.30 |
| Fresh empty wallet `3NS9Rq…rXDQ` | 0 | ✅ 0 SOL, 0 tokens, $0, empty state shown |

## Known limits

- **Whale wallets are slow on slow networks**: pricing 3,153 mints took 34 s
  through this VM's proxy (DexScreener ~1.9 s/request there); on a normal
  connection it is a few seconds. The UI shows live batch progress while it
  works. Typical wallets load in 2–5 s.
- **CoinGecko free tier**: 1 contract address per price call and ~10–30
  calls/min — the app only uses it for up to 5 unpriced mints and for charts.
  Very large portfolios may hit chart rate limits; the chart shows an error
  state with a retry instead of stale data.
- **Wallet connect** is wired (Phantom/Solflare adapters + modal) and the
  production build passes, but a live connect could not be tested in this VM
  (no browser extension here) — test it once in a real browser.
- **In-VM headless Chromium cannot reach the internet**: the VM egress proxy
  rejects its CONNECT tunnels (`ERR_TUNNEL_CONNECTION_FAILED`), so the
  in-browser E2E run could not complete here. The same data path was verified
  in Node (see `BUILD-NOTE.md`) and the app's error state was confirmed in
  the browser (it shows "Could not load this wallet: Failed to fetch" + Retry).
- Bundle is ~825 kB minified (mostly `@solana/web3.js`); code-splitting the
  wallet-adapter chunk is a v2 improvement.

## Project layout

```
src/
  lib/
    solana.ts    # RPC: portfolio + tx history
    prices.ts    # DexScreener batch + CoinGecko fallback
    charts.ts    # CoinGecko market charts + portfolio history
    format.ts    # number / date formatting
    watchlist.ts # localStorage watchlist
    examples.ts  # verified demo addresses
  components/    # PriceChart, HoldingsTable, TxHistory, Watchlist
  App.tsx        # composition + state
  main.tsx       # wallet-adapter providers
  index.css      # dark theme
```

## License

MIT — built for the Superteam Vietnam Winter Challenge.
