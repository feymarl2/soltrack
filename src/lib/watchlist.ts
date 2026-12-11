// Watchlist persisted in localStorage — no account, no server.
export interface WatchItem {
  address: string;
  label: string;
  addedAt: number;
}

const KEY = 'soltrack:watchlist:v1';

export function loadWatchlist(): WatchItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is WatchItem =>
        typeof x === 'object' && x !== null && typeof (x as WatchItem).address === 'string',
    );
  } catch {
    return [];
  }
}

export function saveWatchlist(items: WatchItem[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // storage unavailable (private mode) — watchlist just won't persist
  }
}

export function addToWatchlist(address: string, label: string): WatchItem[] {
  const list = loadWatchlist();
  if (list.some((w) => w.address === address)) return list;
  const next = [...list, { address, label, addedAt: Date.now() }];
  saveWatchlist(next);
  return next;
}

export function removeFromWatchlist(address: string): WatchItem[] {
  const next = loadWatchlist().filter((w) => w.address !== address);
  saveWatchlist(next);
  return next;
}
