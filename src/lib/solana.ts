// On-chain reads via Solana mainnet public RPC — free, no key.
// Endpoint record, tested from the VM with a browser Origin header 2026-12-11:
// - api.mainnet-beta.solana.com: 403 "Access forbidden" on EVERY request
//   carrying an Origin header = dead for ALL browsers. REMOVED.
// - solana-rpc.publicnode.com + solana.publicnode.com: both 200 + CORS *.
// Dead free alternatives: Ankr 403, OnFinality 429, GenesysGo HTML,
// Alchemy demo empty, dRPC "not on free plan", BlockPI key, Lava empty,
// Solscan v1 404, Blockchair IP-blacklisted, SolanaFM 502.

import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { fetchPrices, WSOL_MINT, type TokenPrice } from './prices';

export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

const RPC_ENDPOINTS = [
  // Cloudflare Worker relay v4 (Helius upstream, deployed 2026-12-11
  // 22:04 WIB, active 1aeea469, verified from VM: getTokenAccountsByOwner
  // small wallet 2 accounts + whale 2,846 accounts, no error). Helius
  // serves ALL methods from the Worker's own egress, so the Worker is
  // first now — the tunnel below is only a fallback.
  'https://soltrack-rpc.ferimarliadi9.workers.dev',
  // Sandbox relay via Cloudflare quick tunnel (live 2026-12-11 ~19:52 WIB):
  // Altare sandbox fey-home runs a tiny read-only relay (stdlib python,
  // /root/soltrack-relay.py) that forwards to mainnet-beta — the sandbox
  // egress IP is NOT blocked by mainnet-beta. Proven through the tunnel
  // URL: small wallet 2 token accounts, whale 2,846 accounts in 0.34s.
  // BUT the tunnel URL is a random trycloudflare.com address — it CHANGES
  // if cloudflared restarts, and it is unreachable from the VM egress
  // and apparently from bosqu's phone network too (app v3 retest failed
  // 20:04 WIB, hang >3 min). Fallback only.
  'https://complicated-molecular-clarity-unlock.trycloudflare.com',
  'https://solana-rpc.publicnode.com',
  'https://solana.publicnode.com',
];

// Free keyless third-party RPCs were all tested dead from the VM 2026-12-11
// (Ankr 403, OnFinality 429, GenesysGo HTML, Alchemy demo empty, dRPC
// "not on free plan"), so these two stay. Flaky mobile networks get a
// retry per endpoint instead.
// 2026-12-11 18:33 WIB: the Worker relay itself gets HTTP 429 from
// PublicNode on ~4/5 calls (shared Cloudflare egress IP is throttled),
// so the app gives the Worker 3 attempts with growing backoff before
// falling through to the direct hosts (which are blocked on the user's
// network anyway).
// Build marker — bump on every deploy so a phone retest can prove which
// bundle actually loaded (footer shows it). 2026-12-11 v4.1: Worker-first +
// per-attempt timeout + split balance/token loading.
export const BUILD_ID = 'v4.3-raw-fetch-token';

const RPC_ATTEMPTS_PER_ENDPOINT = 3;
const RPC_RETRY_DELAY_MS = 1500;
// A single RPC attempt must never hang forever: the tunnel endpoint can
// stall silently on some mobile networks (app v3 retest hung >3 min).
// 20s per attempt bounds a full sweep to ~3 min worst case; in practice
// the Worker answers in <3s.
const RPC_ATTEMPT_TIMEOUT_MS = 20000;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function shortEndpoint(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.length > 120 ? m.slice(0, 120) : m;
}

export interface Holding {
  mint: string;
  symbol: string;
  name: string;
  logoUrl?: string;
  balance: number;
  decimals: number;
  priceUsd: number | null;
  valueUsd: number | null;
  priceSource: TokenPrice['source'];
  isSol?: boolean;
}

export interface Portfolio {
  address: string;
  solBalance: number;
  solPriceUsd: number | null;
  holdings: Holding[]; // sorted by valueUsd desc (nulls last)
  totalValueUsd: number;
  pricedCount: number;
  unpricedCount: number;
  fetchedAt: number;
  rpcEndpoint: string;
  // True when the token-account lists failed but the SOL balance loaded:
  // the portfolio then shows SOL only (holdings = [SOL]).
  tokenAccountsFailed?: boolean;
  // The raw per-endpoint error from the failed token-account fetch
  // (v4.2 diagnostic): shown in the banner so a phone retest can prove
  // WHICH endpoint failed and how (429? timeout? 403?).
  tokenAccountsError?: string;
}

type ParsedTokenAccounts = Awaited<
  ReturnType<Connection['getParsedTokenAccountsByOwner']>
>;

// v4.3: the token-account lists go through raw fetch, NOT web3.js.
// Proven 2026-12-11: raw fetch from bosqu's phone loads the whale token
// lists every time (diag F/G: 0.4–0.5s), while the same call through a
// web3.js Connection fails with "Failed to fetch" 5/5 times on the phone
// (22:20, 22:26, 22:29, 23:12, 23:20 WIB) — same phone, minutes apart.
// web3.js works from the VM, so its transport is the suspect on this
// phone browser. Raw fetch sends the identical JSON-RPC body and returns
// the identical result shape, so the parsing code below is unchanged.
async function fetchTokenAccountsRaw(
  endpoint: string,
  owner: PublicKey,
  programId: PublicKey,
): Promise<ParsedTokenAccounts> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [
        owner.toBase58(),
        { programId: programId.toBase58() },
        { encoding: 'jsonParsed' },
      ],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${shortEndpoint(endpoint)}`);
  const json = (await res.json()) as {
    result?: unknown;
    error?: { message?: string; code?: number };
  };
  if (json.error) {
    throw new Error(
      `${shortEndpoint(endpoint)}: ${json.error.message ?? `RPC error ${json.error.code ?? ''}`}`,
    );
  }
  if (!json.result) throw new Error(`${shortEndpoint(endpoint)}: empty result`);
  return json.result as ParsedTokenAccounts;
}

async function withRawFetchFallback<T>(
  fn: (endpoint: string) => Promise<T>,
): Promise<{ result: T; endpoint: string }> {
  const perEndpointError: string[] = [];
  for (const endpoint of RPC_ENDPOINTS) {
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= RPC_ATTEMPTS_PER_ENDPOINT; attempt++) {
      try {
        const result = await Promise.race([
          fn(endpoint),
          sleep(RPC_ATTEMPT_TIMEOUT_MS).then(() => {
            throw new Error(`timeout after ${RPC_ATTEMPT_TIMEOUT_MS / 1000}s`);
          }),
        ]);
        return { result, endpoint };
      } catch (e) {
        lastErr = e;
        if (attempt < RPC_ATTEMPTS_PER_ENDPOINT) await sleep(RPC_RETRY_DELAY_MS * attempt);
      }
    }
    perEndpointError.push(`${shortEndpoint(endpoint)}: ${errText(lastErr)}`);
  }
  throw new Error(`All RPC endpoints failed — ${perEndpointError.join(' | ')}`);
}

async function withRpcFallback<T>(fn: (conn: Connection) => Promise<T>): Promise<{ result: T; endpoint: string }> {
  const perEndpointError: string[] = [];
  for (const endpoint of RPC_ENDPOINTS) {
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= RPC_ATTEMPTS_PER_ENDPOINT; attempt++) {
      try {
        const conn = new Connection(endpoint, 'confirmed');
        const result = await Promise.race([
          fn(conn),
          sleep(RPC_ATTEMPT_TIMEOUT_MS).then(() => {
            throw new Error(`timeout after ${RPC_ATTEMPT_TIMEOUT_MS / 1000}s`);
          }),
        ]);
        return { result, endpoint };
      } catch (e) {
        lastErr = e;
        if (attempt < RPC_ATTEMPTS_PER_ENDPOINT) await sleep(RPC_RETRY_DELAY_MS * attempt);
      }
    }
    perEndpointError.push(`${shortEndpoint(endpoint)}: ${errText(lastErr)}`);
  }
  throw new Error(`All RPC endpoints failed — ${perEndpointError.join(' | ')}`);
}

interface RawTokenHolding {
  mint: string;
  balance: number;
  decimals: number;
}

export function isValidAddress(value: string): boolean {
  try {
    const pk = new PublicKey(value.trim());
    return PublicKey.isOnCurve(pk.toBytes());
  } catch {
    return false;
  }
}

export async function fetchPortfolio(
  address: string,
  onPriceProgress?: (doneChunks: number, totalChunks: number) => void,
  onPhase?: (phase: string) => void,
): Promise<Portfolio> {
  const owner = new PublicKey(address.trim());

  // Split loading: the SOL balance is fetched on its own first, so it shows
  // even if the (much heavier) token-account lists fail. The 22:20 WIB
  // phone retest proved the failure mode: balance + token lists in one
  // Promise.all meant one failing call hid the balance too.
  onPhase?.('Reading SOL balance from Solana mainnet…');
  const { result: lamports, endpoint } = await withRpcFallback((conn) =>
    conn.getBalance(owner),
  );

  type ParsedTokenAccounts = Awaited<
    ReturnType<Connection['getParsedTokenAccountsByOwner']>
  >;
  let tokenAccountsStd: ParsedTokenAccounts | null = null;
  let tokenAccounts22: ParsedTokenAccounts | null = null;
  let tokenAccountsFailed = false;
  let tokenAccountsError: string | undefined;
  try {
    onPhase?.('Reading token accounts from Solana mainnet…');
    // v4.3: raw fetch, not web3.js (see note above fetchTokenAccountsRaw).
    const res = await withRawFetchFallback(async (endpoint) => {
      const [std, t22] = await Promise.all([
        fetchTokenAccountsRaw(endpoint, owner, TOKEN_PROGRAM_ID),
        fetchTokenAccountsRaw(endpoint, owner, TOKEN_2022_PROGRAM_ID),
      ]);
      return { std, t22 };
    });
    tokenAccountsStd = res.result.std;
    tokenAccounts22 = res.result.t22;
  } catch (e) {
    // Balance already in hand — return a SOL-only portfolio instead of
    // failing the whole lookup. Keep the raw error for the banner (v4.2).
    tokenAccountsFailed = true;
    tokenAccountsError = e instanceof Error ? e.message : String(e);
  }

  const solBalance = Number(lamports) / LAMPORTS_PER_SOL;

  const raw: RawTokenHolding[] = [];
  for (const resp of [tokenAccountsStd, tokenAccounts22]) {
    if (!resp) continue;
    for (const { account } of resp.value) {
      const info = account.data.parsed?.info;
      const ta = info?.tokenAmount;
      if (!ta || !info?.mint) continue;
      const uiAmount = typeof ta.uiAmount === 'number' ? ta.uiAmount : 0;
      if (uiAmount <= 0) continue; // hide zero balances at the source
      raw.push({ mint: info.mint as string, balance: uiAmount, decimals: ta.decimals as number });
    }
  }

  // Merge duplicate mints (same mint under both token programs).
  const merged = new Map<string, RawTokenHolding>();
  for (const r of raw) {
    const prev = merged.get(r.mint);
    if (prev) prev.balance += r.balance;
    else merged.set(r.mint, { ...r });
  }

  const mints = [WSOL_MINT, ...merged.keys()];
  const prices = await fetchPrices(mints, onPriceProgress);

  const solPrice = prices.get(WSOL_MINT);
  const solPriceUsd = solPrice?.priceUsd ?? null;

  const holdings: Holding[] = [];
  holdings.push({
    mint: WSOL_MINT,
    symbol: 'SOL',
    name: 'Solana',
    balance: solBalance,
    decimals: 9,
    priceUsd: solPriceUsd,
    valueUsd: solPriceUsd !== null ? solBalance * solPriceUsd : null,
    priceSource: solPrice?.source ?? 'none',
    isSol: true,
  });

  for (const r of merged.values()) {
    const p = prices.get(r.mint);
    const priceUsd = p?.priceUsd ?? null;
    holdings.push({
      mint: r.mint,
      symbol: p?.symbol ?? r.mint.slice(0, 6),
      name: p?.name ?? r.mint,
      logoUrl: p?.logoUrl,
      balance: r.balance,
      decimals: r.decimals,
      priceUsd,
      valueUsd: priceUsd !== null ? r.balance * priceUsd : null,
      priceSource: p?.source ?? 'none',
    });
  }

  holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  const totalValueUsd = holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  const pricedCount = holdings.filter((h) => h.priceUsd !== null).length;

  return {
    address: owner.toBase58(),
    solBalance,
    solPriceUsd,
    holdings,
    totalValueUsd,
    pricedCount,
    unpricedCount: holdings.length - pricedCount,
    fetchedAt: Date.now(),
    rpcEndpoint: endpoint,
    tokenAccountsFailed,
    tokenAccountsError,
  };
}

// ---- Recent transactions ----

export interface TokenChange {
  mint: string;
  symbol: string;
  amount: number; // signed, in token units
}

export interface TxItem {
  signature: string;
  time: number | null; // ms epoch
  status: 'success' | 'failed';
  solChange: number; // signed SOL
  tokenChanges: TokenChange[];
}

export async function fetchRecentTxs(address: string, limit = 8): Promise<TxItem[]> {
  const owner = new PublicKey(address.trim());
  const { result: sigs } = await withRpcFallback((conn) =>
    conn.getSignaturesForAddress(owner, { limit }),
  );
  if (sigs.length === 0) return [];

  const { result: txs } = await withRpcFallback(async (conn) => {
    const out = [];
    for (const s of sigs) {
      try {
        const tx = await conn.getParsedTransaction(s.signature, {
          maxSupportedTransactionVersion: 0,
        });
        out.push({ sig: s, tx });
      } catch {
        // skip one bad tx, keep the rest
      }
    }
    return out;
  });

  const items: TxItem[] = [];
  for (const { sig, tx } of txs) {
    if (!tx || !tx.meta) continue;
    const msg = tx.transaction.message;
    const keys = (msg as unknown as { accountKeys?: Array<{ pubkey: string | { toBase58(): string } }> }).accountKeys ?? [];
    const idx = keys.findIndex((k) => {
      const p = typeof k.pubkey === 'string' ? k.pubkey : k.pubkey.toBase58();
      return p === owner.toBase58();
    });
    let solChange = 0;
    if (idx >= 0 && tx.meta.preBalances && tx.meta.postBalances) {
      solChange =
        (Number(tx.meta.postBalances[idx]) - Number(tx.meta.preBalances[idx])) /
        LAMPORTS_PER_SOL;
    }
    // Token balance deltas for this owner.
    const tokenChanges: TokenChange[] = [];
    const pre = new Map<string, number>();
    for (const b of tx.meta.preTokenBalances ?? []) {
      if (b.owner === owner.toBase58() && b.mint) {
        pre.set(`${b.mint}:${b.accountIndex}`, b.uiTokenAmount.uiAmount ?? 0);
      }
    }
    for (const b of tx.meta.postTokenBalances ?? []) {
      if (b.owner === owner.toBase58() && b.mint) {
        const key = `${b.mint}:${b.accountIndex}`;
        const before = pre.get(key) ?? 0;
        const after = b.uiTokenAmount.uiAmount ?? 0;
        const delta = after - before;
        if (Math.abs(delta) > 0) {
          tokenChanges.push({ mint: b.mint, symbol: b.mint.slice(0, 6), amount: delta });
        }
      }
    }
    items.push({
      signature: sig.signature,
      time: sig.blockTime ? Number(sig.blockTime) * 1000 : null,
      status: tx.meta.err ? 'failed' : 'success',
      solChange,
      tokenChanges,
    });
  }
  return items;
}

/** Resolve symbols for tx token mints (best effort, DexScreener). */
export async function enrichTxSymbols(items: TxItem[]): Promise<TxItem[]> {
  const mints = [...new Set(items.flatMap((t) => t.tokenChanges.map((c) => c.mint)))];
  if (mints.length === 0) return items;
  const prices = await fetchPrices(mints);
  return items.map((t) => ({
    ...t,
    tokenChanges: t.tokenChanges.map((c) => ({
      ...c,
      symbol: prices.get(c.mint)?.symbol ?? c.symbol,
    })),
  }));
}
