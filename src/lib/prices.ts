// Live prices — free, no API key.
// Primary: DexScreener tokens API (batch up to 30 mints, returns priceUsd +
// token name/symbol/logo). Verified live from the VM 2026-12-11.
// Fallback: CoinGecko free API (1 contract address per call on the free tier
// as of Dec 2026 — used sparingly, only for mints DexScreener missed).
// Jupiter Price API was verified UNREACHABLE from this VM (api.jup.ag 404,
// price.jup.ag + lite-api.jup.ag connection failures) — not used.

export const WSOL_MINT = 'So11111111111111111111111111111111111111112';

export interface TokenPrice {
  priceUsd: number | null;
  name?: string;
  symbol?: string;
  logoUrl?: string;
  source: 'dexscreener' | 'coingecko' | 'none';
}

interface DexPair {
  baseToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  info?: { imageUrl?: string };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function fetchDexScreener(
  mints: string[],
  onProgress?: (doneChunks: number, totalChunks: number) => void,
): Promise<Map<string, TokenPrice>> {
  const out = new Map<string, TokenPrice>();
  const groups = chunk([...new Set(mints)], 30);
  // 8-way concurrency: a whale wallet has 3,000+ mints (~100 chunks).
  // DexScreener's free tier tolerates this; each chunk still fails independently.
  const CONCURRENCY = 8;
  let done = 0;
  for (let i = 0; i < groups.length; i += CONCURRENCY) {
    const batch = groups.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (group) => {
        try {
          const res = await fetch(
            `https://api.dexscreener.com/tokens/v1/solana/${group.join(',')}`,
          );
          if (!res.ok) return [];
          return (await res.json()) as DexPair[];
        } catch {
          return [];
        }
      }),
    );
    done += batch.length;
    onProgress?.(done, groups.length);
    for (const pairs of results) {
      for (const p of pairs) {
        const addr = p.baseToken?.address;
        if (!addr || out.has(addr)) continue;
        const price = p.priceUsd ? Number(p.priceUsd) : NaN;
        out.set(addr, {
          priceUsd: Number.isFinite(price) ? price : null,
          name: p.baseToken?.name,
          symbol: p.baseToken?.symbol,
          logoUrl: p.info?.imageUrl,
          source: 'dexscreener',
        });
      }
    }
  }
  return out;
}

async function fetchCoinGeckoOne(mint: string): Promise<number | null> {
  try {
    const res = await fetch(
      `https://api.coingecko.com/api/v3/simple/token_price/solana?contract_addresses=${mint}&vs_currencies=usd`,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, { usd?: number }>;
    const v = json[mint]?.usd;
    return typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
}

/** SOL price via CoinGecko — fallback when DexScreener is down entirely. */
export async function fetchSolPriceFallback(): Promise<number | null> {
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd',
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { solana?: { usd?: number } };
    return typeof json.solana?.usd === 'number' ? json.solana.usd : null;
  } catch {
    return null;
  }
}

/**
 * Prices for every mint. DexScreener first (batched, fast); CoinGecko one-by-one
 * for up to 5 mints DexScreener missed (free-tier limit: 1 address/call).
 * Mints still missing get priceUsd null — the UI shows "—", never a fake price.
 */
export async function fetchPrices(
  mints: string[],
  onProgress?: (doneChunks: number, totalChunks: number) => void,
): Promise<Map<string, TokenPrice>> {
  const out = await fetchDexScreener(mints, onProgress);
  const missing = mints.filter((m) => !out.has(m) || out.get(m)?.priceUsd === null);
  const limited = missing.slice(0, 5);
  for (const mint of limited) {
    const price = await fetchCoinGeckoOne(mint);
    if (price !== null) {
      const prev = out.get(mint);
      out.set(mint, {
        priceUsd: price,
        name: prev?.name,
        symbol: prev?.symbol,
        logoUrl: prev?.logoUrl,
        source: 'coingecko',
      });
    }
    await sleep(350); // stay well under CoinGecko free rate limits
  }
  for (const mint of mints) {
    if (!out.has(mint)) out.set(mint, { priceUsd: null, source: 'none' });
  }
  return out;
}
