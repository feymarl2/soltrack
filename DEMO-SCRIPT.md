# SolTrack — 2-Minute Demo Script (Build Station Vietnam bounty video)

Target: a ≤ 2-minute screen recording (English voiceover or captions) that
documents the build journey: what SolTrack is, what it does live, and what was
learned. Record at 1080p, keep the cursor slow and deliberate. All numbers on
screen are real mainnet data — nothing staged.

## 0:00–0:15 — Hook + what it is
- Show the SolTrack home screen (dark UI, "Solana portfolio tracker").
- Say: *"SolTrack is a free Solana portfolio tracker I built for the Winter
  Challenge. Paste any wallet address — no sign-up, no wallet needed — and it
  shows everything that wallet holds, live."*

## 0:15–0:45 — Whale wallet (the wow moment)
- Click the **"Binance Cold Wallet"** demo chip.
- While it loads, point at the progress text (*"Pricing tokens… 40 / 106
  price batches"*): *"A whale wallet holds 3,000+ tokens — SolTrack prices
  them all from live DEX data."*
- When loaded: total value (~$1.5B), SOL balance (~9,000,003 SOL), holdings
  table (USD1, BNSOL, TRUMP…). Scroll the table once.
- Say: *"Every number matches Solscan — I verified the SOL balance to the
  last lamport."*

## 0:45–1:15 — Chart + token drill-down
- Chart is on **Portfolio** (7D). Switch to **30D**, then to **SOL**.
- Click a holding row (e.g. RAY or TRUMP) — the chart switches to that
  token's price history.
- Say: *"The chart is real CoinGecko history. Click any token to chart it.
  Tokens without history are labeled, never faked."*
- Type a token name in the holdings search; toggle **Hide dust**.

## 1:15–1:40 — Transactions + watchlist + wallet connect
- Scroll to **Recent transactions**: point at a Received/Sent row and the
  Solscan link.
- Click **"+ Watch this address"**, then the watchlist entry to reload it.
- Click **Select Wallet** to show the Phantom/Solflare modal (do not need to
  connect on camera — say *"connecting loads your own wallet read-only"*).
- Say: *"No signatures, no seed phrases — lookup is read-only."*

## 1:40–2:00 — Small + empty wallets, close
- Click **"Binance Cold Wallet (small)"**: ~1.06 SOL, $61 total, dust tokens
  shown as unpriced.
- Click **"Fresh empty wallet"**: the empty state (*"This wallet is empty"*).
- Close: *"SolTrack — free, open, live on Solana mainnet. Built with React,
  Solana web3.js, DexScreener and CoinGecko. Links in the thread."*

## B-roll / cutaways (optional, 5–10 s each)
- `README.md` open in the editor (features + verified wallets table).
- `npm run build` passing in the terminal (0 TypeScript errors).
- Solscan page for the whale wallet next to SolTrack's SOL balance.

## Checklist before recording
- [ ] Production build fresh (`npm run build`) and preview running.
- [ ] Whale demo loads (allow ~30–40 s on a slow connection; record the
      loading progress, don't cut it — it shows the scale honestly).
- [ ] Voiceover recorded cleanly; captions on for the numbers.
- [ ] No wallet secrets on screen at any point (none exist in this app).
