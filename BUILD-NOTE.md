# SolTrack — Build Note (2026-12-11)

Maximal build for the Superteam Earn Build Station Vietnam bounty. All work in
the VM, free-only, no API keys, no fake data.

## Commands run

```bash
node --version            # v24.22.1
npm --version             # 10.9.4
npm create vite@latest soltrack -- --template react-ts
npm install                                  # base template deps
npm install @solana/web3.js lightweight-charts@4.2.3
npm install --legacy-peer-deps @solana/wallet-adapter-base @solana/wallet-adapter-react \
  @solana/wallet-adapter-react-ui @solana/wallet-adapter-phantom @solana/wallet-adapter-solflare
npm run build             # tsc -b && vite build
npm run preview -- --port 4173 --host 127.0.0.1
```

Notes:
- The first `npm install @solana/wallet-adapter-*` (with the `-wallets`
  meta-package) stalled >9 min with no output and was killed; the lean set
  (individual Phantom/Solflare adapters) installed in ~3 min. The meta-package
  pulls dozens of wallet SDKs and is not needed.
- `--legacy-peer-deps` is required: wallet-adapter-react-ui 0.9.40 peers on
  React 17/18, the Vite template ships React 19.
- `web3.js` v3 notes: `Keypair.generate()` is async (returns a Promise);
  `getBalance` returns `bigint` lamports; `getTransaction` takes no `encoding`
  — use `getParsedTransaction({ maxSupportedTransactionVersion: 0 })`;
  `preBalances`/`postBalances` are `bigint[]`; `blockTime` is a branded
  `UnixTimestamp` (wrap with `Number()`). All fixed during the build.
- Design stack (lucian-uxui / magic-ui) was **not** used: hand-rolled dark CSS
  was faster and a closer fit for a data-dense dashboard; no component from
  the stack matched the holdings-table/chart layout better than custom code.

## Endpoints verified live from the VM (2026-12-11, UTC 05:27–05:50)

| Endpoint | Result |
|---|---|
| `POST api.mainnet-beta.solana.com` `getHealth` | ✅ `{"result":"ok"}` |
| `api.jup.ag/price/v2?ids=...` | ❌ HTTP 404 |
| `price.jup.ag/v6/price?ids=...` | ❌ curl 000 (connection failed) |
| `lite-api.jup.ag/price/v2?ids=...` | ❌ HTTP 404 |
| `api.jup.ag/tokens/v1/tagged/verified` | ❌ HTTP 404 |
| `token.jup.ag/strict` | ❌ curl 000 |
| `api.dexscreener.com/tokens/v1/solana/{mints}` | ✅ 200, `priceUsd` SOL $57.75, batch ≤30 |
| `api.coingecko.com/api/v3/simple/price?ids=solana` | ✅ 200, SOL $57.76 |
| `api.coingecko.com/api/v3/simple/token_price/solana` | ⚠️ works but **1 contract address/call** on free tier (error 10012 for 2) |
| `api.coingecko.com/api/v3/coins/solana/market_chart?days=7` | ✅ 200 |
| `cdn.jsdelivr.net/gh/solana-labs/token-list@main/...` | ✅ 200, 6,016,519 B (not used at runtime; DexScreener covers logos) |

## Build output (final)

```
> soltrack@0.0.0 build
> tsc -b && vite build
vite v8.4.2 building client environment for production...
✓ 299 modules transformed.
dist/index.html                    0.65 kB │ gzip: 0.40 kB
dist/assets/index-*.css           13.76 kB │ gzip: 3.54 kB
dist/assets/index-*.js           824.65 kB │ gzip: 254.62 kB
✓ built in 1.55s   (0 TypeScript errors)
```

Preview: `http://127.0.0.1:4173/` → HTTP 200 (running during the session).

## Live data tests (Node, same calls as the app)

`test-live.mjs` — RPC + DexScreener for all 3 demo addresses:

| Wallet | SOL (RPC) | Token accounts | Total USD (priced) | Recent txs |
|---|---|---|---|---|
| Binance Cold Wallet `9WzDXw…AWWM` | 9,000,003.432443311 | 3,152 | $1,499,606,660.35 | 3 found |
| Binance Cold Wallet (small) `c5f9zf…Qkk` | 1.064961213 | 12 | $61.30 | 3 found |
| Fresh empty `3NS9Rq…rXDQ` | 0 | 0 | $0 | 0 |

Top whale holdings: USD1 $499.4M, BNSOL $251.4M, TRUMP $41.8M, PUMP $30.4M.
Small wallet: most tokens unpriced (no DEX pair) — correctly excluded, not faked.

`test-whale-prices.mjs` — the app's real compiled `fetchPrices` on 3,153 mints:
`34.2 s | priced 240/3153 (dexscreener 244, coingecko 0) | SOL $57.55`.
The 34 s is the VM proxy's ~1.9 s/request DexScreener latency, not the app
(106 chunks / 8-way concurrency). A progress indicator was added after this
measurement so whale loads show live batch progress.

## Solscan cross-check (browser.open, 2026-12-11 12:49 WIB)

- Whale: Solscan SOL Balance `9,000,003.432443312` vs app RPC
  `9,000,003.432443311` — **match** (1 lamport float rounding).
- Small: Solscan `1.064961213` vs app `1.064961213` — **exact match**.
- Empty: fresh keypair, never funded — 0 by construction.

## Browser check (headless Chromium, Playwright)

- Hero renders correctly (screenshot `01-hero.png` in the E2E run): dark theme,
  header, lookup card, demo chips, footer. No `pageerror` on load.
- **In-browser data load could NOT be completed in this VM**: the egress proxy
  rejects headless Chromium's CONNECT tunnels with
  `net::ERR_TUNNEL_CONNECTION_FAILED` for every external host (RPC,
  DexScreener, even Google Fonts). curl/Node through the same proxy work.
  This is a VM test-environment limitation, not an app bug: the app's error
  path was confirmed in-browser (red alert "Could not load this wallet:
  Failed to fetch" + Retry button, screenshot `09-diag-small.png`).
- The production build must be re-checked in a real browser (with a wallet
  extension) for the wallet-connect flow and a live whale load before the
  bounty video is recorded.

## What remains for v2 (after this build)

1. **Wallet-adapter live test** in a real browser (Phantom/Solflare connect →
   auto-load). Code is wired; only the click-through is unverified here.
2. **Vercel deploy** — `vercel.json` is ready; deploy is a separate decision.
3. **Winter Challenge registration** — Google Form at
   `vn.superteam.fun/winter-challenge` + Luma calendar (his-hands: form needs
   his details).
4. **Bounty submission** — public X thread first post + demo video link + ≤200
   word summary + project link (see `DEMO-SCRIPT.md`); 1 free Earn credit.
   Deadline 19 Jan 2027.
5. **Performance**: code-split the wallet-adapter chunk (bundle warning:
   825 kB); consider a price cache so repeat loads are instant.
6. Charts: 1D range + per-token 30D already there; portfolio-history
   CoinGecko rate-limit handling could add client-side caching.
