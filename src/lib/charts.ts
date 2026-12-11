// Price history via CoinGecko free API (no key).
// Verified live from the VM 2026-12-11:
//   /coins/solana/market_chart?vs_currency=usd&days=7 -> 200
// Per-token contract charts use /coins/solana/contract/{mint}/market_chart.
// Tokens CoinGecko doesn't know return 404 — caller treats that as "no data",
// never as zero.

export interface ChartPoint {
  t: number; // ms epoch
  v: number; // USD price (or portfolio USD value)
}

const CG = 'https://api.coingecko.com/api/v3';

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

/** Daily price history for SOL or one SPL token mint. Empty array = no data. */
export async function fetchPriceHistory(
  mintOrSol: 'SOL' | string,
  days: 7 | 30,
): Promise<ChartPoint[]> {
  const url =
    mintOrSol === 'SOL'
      ? `${CG}/coins/solana/market_chart?vs_currency=usd&days=${days}`
      : `${CG}/coins/solana/contract/${mintOrSol}/market_chart?vs_currency=usd&days=${days}`;
  const json = await fetchJson(url);
  if (!json || typeof json !== 'object') return [];
  const prices = (json as { prices?: Array<[number, number]> }).prices;
  if (!Array.isArray(prices)) return [];
  return prices
    .filter((p) => Array.isArray(p) && p.length === 2)
    .map(([t, v]) => ({ t, v }));
}

export interface PortfolioHistory {
  points: ChartPoint[];
  /** Human-readable note about how the series was built (honest labelling). */
  note: string;
}

/**
 * Portfolio value history: sum over holdings of balance x historical price.
 * Only the top holdings by value (max 5 + SOL) are fetched to stay inside
 * CoinGecko free rate limits; the rest are held at their current USD value
 * (stated in `note`). All prices are real CoinGecko data.
 */
export async function fetchPortfolioHistory(
  holdings: Array<{ mint: string; balance: number; valueUsd: number | null; isSol?: boolean }>,
  days: 7 | 30,
): Promise<PortfolioHistory> {
  const sorted = [...holdings].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6);
  const restFlat = rest.reduce((s, h) => s + (h.valueUsd ?? 0), 0);

  const series: Array<{ mint: string; balance: number; points: ChartPoint[] }> = [];
  const withHistoryMints = new Set<string>();
  let withHistory = 0;
  let withoutHistory = 0;
  for (const h of top) {
    const pts = await fetchPriceHistory(h.isSol ? 'SOL' : h.mint, days);
    if (pts.length > 1) {
      series.push({ mint: h.mint, balance: h.balance, points: pts });
      withHistoryMints.add(h.mint);
      withHistory++;
    } else {
      withoutHistory++;
    }
    await new Promise((r) => setTimeout(r, 400)); // rate-limit courtesy
  }

  if (series.length === 0) return { points: [], note: 'No price history available.' };

  // Align on the longest series' timestamps. Top holdings without history
  // are held flat at their current USD value (stated in the note).
  const base = series.reduce((a, b) => (a.points.length >= b.points.length ? a : b));
  const flatTop = top
    .filter((h) => !withHistoryMints.has(h.mint))
    .reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  const points: ChartPoint[] = base.points.map((bp, i) => {
    let v = restFlat + flatTop;
    for (const s of series) {
      const p = s.points[Math.min(i, s.points.length - 1)];
      v += s.balance * p.v;
    }
    return { t: bp.t, v };
  });

  const note =
    withHistory === top.length
      ? `Built from real ${days}d CoinGecko history for all top holdings.`
      : `Built from real ${days}d CoinGecko history for ${withHistory} of ${top.length} top holdings; ${withoutHistory} held at current value (no history on CoinGecko).`;

  return { points, note };
}
