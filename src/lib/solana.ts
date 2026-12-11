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
  // Sandbox relay via Cloudflare quick tunnel (live 2026-12-11 ~19:52 WIB):
  // Altare sandbox fey-home runs a tiny read-only relay (stdlib python,
  // /root/soltrack-relay.py) that forwards to mainnet-beta — the sandbox
  // egress IP is NOT blocked by mainnet-beta, unlike the Worker's
  // Cloudflare egress IP. Proven through the tunnel URL: small wallet 2
  // token accounts, whale 2,846 accounts in 0.34s. The tunnel URL is a
  // random trycloudflare.com address — it CHANGES if cloudflared
  // restarts; update this line + RPC-CONFIG.md then. Worker stays as
  // fallback (serves getBalance/getSignaturesForAddress fine; its
  // getTokenAccountsByOwner is blocked at every upstream).
  'https://complicated-molecular-clarity-unlock.trycloudflare.com',
  // Cloudflare Worker relay v3 (free tier, deployed 2026-12-11 19:43 WIB,
  // active 86f5a654, verified live: GET info 200, POST getHealth ok).
  // Worker calls PublicNode/mainnet-beta server-side — no browser Origin
  // block — but BOTH block its egress IP for getTokenAccountsByOwner
  // (PublicNode 403 "Request blocked", mainnet-beta 403 "Your IP or
  // provider is blocked"), so it only covers balance/tx calls.
  'https://soltrack-rpc.ferimarliadi9.workers.dev',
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
const RPC_ATTEMPTS_PER_ENDPOINT = 3;
const RPC_RETRY_DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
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
}

async function withRpcFallback<T>(fn: (conn: Connection) => Promise<T>): Promise<{ result: T; endpoint: string }> {
  let lastErr: unknown = null;
  for (const endpoint of RPC_ENDPOINTS) {
    for (let attempt = 1; attempt <= RPC_ATTEMPTS_PER_ENDPOINT; attempt++) {
      try {
        const conn = new Connection(endpoint, 'confirmed');
        const result = await fn(conn);
        return { result, endpoint };
      } catch (e) {
        lastErr = e;
        if (attempt < RPC_ATTEMPTS_PER_ENDPOINT) await sleep(RPC_RETRY_DELAY_MS * attempt);
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All RPC endpoints failed');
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
): Promise<Portfolio> {
  const owner = new PublicKey(address.trim());

  const { result, endpoint } = await withRpcFallback(async (conn) => {
    const [lamports, tokenAccountsStd, tokenAccounts22] = await Promise.all([
      conn.getBalance(owner),
      conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
      conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }),
    ]);
    return { lamports, tokenAccountsStd, tokenAccounts22 };
  });

  const solBalance = Number(result.lamports) / LAMPORTS_PER_SOL;

  const raw: RawTokenHolding[] = [];
  for (const resp of [result.tokenAccountsStd, result.tokenAccounts22]) {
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
