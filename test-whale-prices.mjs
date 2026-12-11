// Test the REAL app pricing code (compiled src/lib/prices.ts) with the whale's
// full mint list — measures the parallel DexScreener path end to end.
import { Connection, PublicKey } from '@solana/web3.js';
import { fetchPrices, WSOL_MINT } from '/tmp/prices-ts/prices.js';

const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

const conn = new Connection('https://api.mainnet-beta.solana.com', 'confirmed');
const owner = new PublicKey('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM');
const [std, t22] = await Promise.all([
  conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
  conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }),
]);
const mints = new Set([WSOL_MINT]);
for (const r of [std, t22]) {
  for (const { account } of r.value) {
    const info = account.data.parsed?.info;
    const ta = info?.tokenAmount;
    if (ta && typeof ta.uiAmount === 'number' && ta.uiAmount > 0) mints.add(info.mint);
  }
}
console.log(`mints to price: ${mints.size}`);
const t0 = Date.now();
const prices = await fetchPrices([...mints]);
const dt = ((Date.now() - t0) / 1000).toFixed(1);
const priced = [...prices.values()].filter((p) => p.priceUsd !== null).length;
const dex = [...prices.values()].filter((p) => p.source === 'dexscreener').length;
const cg = [...prices.values()].filter((p) => p.source === 'coingecko').length;
console.log(`fetchPrices: ${dt}s | priced ${priced}/${prices.size} (dexscreener ${dex}, coingecko ${cg})`);
console.log(`SOL price: $${prices.get(WSOL_MINT)?.priceUsd}`);
