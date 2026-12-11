// SolTrack RPC relay — Cloudflare Worker (free tier, no key). v3.
// Why this exists: the Solana public RPC (api.mainnet-beta) returns 403
// "Access forbidden" for EVERY request carrying a browser Origin header,
// and the free PublicNode endpoints are unreachable from some mobile
// networks. A browser can reach this Worker (Cloudflare edge) and the
// Worker calls the RPC server-side, where no Origin header is sent.
//
// v2 lesson (2026-12-11 18:33 WIB): PublicNode rate-limits the Worker's
// shared egress IP (HTTP 429) — v2 fell through to the next upstream on
// 429/5xx and added mainnet-beta as 3rd upstream.
//
// v3 lesson (2026-12-11 18:57 WIB, proven from the VM): PublicNode
// BLOCKS getTokenAccountsByOwner entirely on its free tier — HTTP 403
// {"code":-32602,"message":"Request blocked"} for ANY wallet, even one
// with 2 token accounts (direct + via Worker). mainnet-beta SERVES the
// same call fine (2,846 accounts, 1.5 MB, direct from VM). The app loads
// balance + both token-account lists in one Promise.all, so one blocked
// call kills the whole portfolio view — that is why the app kept failing
// on the phone even after v2, while plain getBalance worked everywhere.
// Fix: fall through on ANY upstream failure (HTTP error status OR a
// JSON-RPC "error" in a 200 body), and try mainnet-beta FIRST for the
// token-account methods PublicNode blocks. If mainnet-beta also fails
// from the Worker, the last error received is returned as-is.
// Deploy: dash.cloudflare.com → Workers & Pages → soltrack-rpc → paste
// this file → Deploy.
// URL: https://soltrack-rpc.ferimarliadi9.workers.dev

const UPSTREAMS = [
  'https://solana-rpc.publicnode.com',
  'https://solana.publicnode.com',
  'https://api.mainnet-beta.solana.com',
];

// Methods PublicNode blocks with 403 "Request blocked" — these go to
// mainnet-beta first (it serves them fine server-side).
const MAINNET_FIRST_METHODS = new Set([
  'getTokenAccountsByOwner',
  'getProgramAccounts',
]);

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function methodOf(body) {
  try {
    return JSON.parse(body).method || '';
  } catch {
    return '';
  }
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }
    if (request.method !== 'POST') {
      return new Response('SolTrack RPC relay — POST a JSON-RPC body here.', {
        status: 200,
        headers: corsHeaders(),
      });
    }
    const body = await request.text();
    const ordered = MAINNET_FIRST_METHODS.has(methodOf(body))
      ? [UPSTREAMS[2], UPSTREAMS[0], UPSTREAMS[1]]
      : UPSTREAMS;
    let lastResponse = null;
    // Two passes: an upstream that errors (HTTP error, or a JSON-RPC
    // "error" such as PublicNode's "Request blocked") must not kill the
    // request when another upstream can answer it.
    for (let pass = 0; pass < 2; pass++) {
      for (const base of ordered) {
        try {
          const res = await fetch(base, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
          const text = await res.text();
          lastResponse = { status: res.status, text };
          if (res.status !== 200) continue;
          let parsed = null;
          try {
            parsed = JSON.parse(text);
          } catch {
            // Non-JSON 200: return it, nothing better to try.
            return new Response(text, {
              status: 200,
              headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
            });
          }
          if (parsed && parsed.error) continue;
          return new Response(text, {
            status: 200,
            headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
          });
        } catch (e) {
          // network error: try the next upstream
        }
      }
      if (pass === 0) await sleep(1200);
    }
    if (lastResponse) {
      return new Response(lastResponse.text, {
        status: lastResponse.status,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'All RPC upstreams failed' },
        id: null,
      }),
      { status: 502, headers: corsHeaders() },
    );
  },
};
