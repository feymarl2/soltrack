// Live verification of SolTrack's data path (same calls as src/lib/solana.ts +
// src/lib/prices.ts) against 3 real mainnet addresses. Run with node from the
// soltrack dir so @solana/web3.js resolves.
import { Connection, PublicKey } from '@solana/web3.js';

const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const WSOL = 'So11111111111111111111111111111111111111112';

const ADDRESSES = [
  { label: 'whale (Binance Cold Wallet)', addr: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM' },
  { label: 'small (Binance Cold Wallet)', addr: 'c5f9zfpkKMD9N8uLqJcFeJAAz7v12vDMnup9Y6EeQkk' },
  { label: 'empty (fresh keypair)', addr: '3NS9RqxTH7FWoC4pKUNVkfE3DzXuQ5cyQWXCDMWfrXDQ' },
];

async function dexPrices(mints) {
  const out = new Map();
  for (let i = 0; i < mints.length; i += 30) {
    const group = mints.slice(i, i + 30);
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${group.join(',')}`);
    if (!res.ok) continue;
    const pairs = await res.json();
    for (const p of pairs) {
      const a = p.baseToken?.address;
      if (a && !out.has(a)) {
        out.set(a, {
          price: p.priceUsd ? Number(p.priceUsd) : null,
          symbol: p.baseToken?.symbol,
          name: p.baseToken?.name,
        });
      }
    }
  }
  return out;
}

const conn = new Connection('https://api.mainnet-beta.solana.com', 'confirmed');
for (const { label, addr } of ADDRESSES) {
  const owner = new PublicKey(addr);
  const lamports = await conn.getBalance(owner);
  const sol = Number(lamports) / 1e9;
  const [std, t22] = await Promise.all([
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }),
  ]);
  const raw = [];
  for (const r of [std, t22]) {
    for (const { account } of r.value) {
      const info = account.data.parsed?.info;
      const ta = info?.tokenAmount;
      if (!ta || !info?.mint) continue;
      if (typeof ta.uiAmount === 'number' && ta.uiAmount > 0) {
        raw.push({ mint: info.mint, balance: ta.uiAmount });
      }
    }
  }
  const merged = new Map();
  for (const r of raw) merged.set(r.mint, (merged.get(r.mint) ?? 0) + r.balance);
  const mints = [WSOL, ...merged.keys()];
  const prices = await dexPrices(mints);
  const solPrice = prices.get(WSOL)?.price ?? null;
  let total = solPrice !== null ? sol * solPrice : 0;
  const rows = [];
  for (const [mint, bal] of merged) {
    const p = prices.get(mint);
    const val = p?.price != null ? bal * p.price : null;
    if (val !== null) total += val;
    rows.push({ mint, bal, symbol: p?.symbol ?? mint.slice(0, 6), price: p?.price ?? null, val });
  }
  rows.sort((a, b) => (b.val ?? -1) - (a.val ?? -1));
  console.log(`\n=== ${label} ===`);
  console.log(`address: ${addr}`);
  console.log(`SOL: ${sol} (price $${solPrice})`);
  console.log(`token accounts (non-zero): ${merged.size}`);
  console.log(`total USD (priced only): $${total.toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
  console.log(`top holdings:`);
  for (const r of rows.slice(0, 8)) {
    console.log(`  ${r.symbol} ${r.mint.slice(0, 8)}… bal=${r.bal} price=${r.price} val=${r.val === null ? 'UNPRICED' : '$' + r.val.toFixed(2)}`);
  }
  // Recent signatures (tx history path)
  const sigs = await conn.getSignaturesForAddress(owner, { limit: 3 });
  console.log(`recent signatures: ${sigs.length}${sigs.length ? ' (latest ' + sigs[0].signature.slice(0, 12) + '…)' : ''}`);
}
console.log('\nDONE');
