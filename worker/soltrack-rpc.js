// SolTrack RPC relay — Cloudflare Worker (free tier, no key). v2.
// Why this exists: the Solana public RPC (api.mainnet-beta) returns 403
// "Access forbidden" for EVERY request carrying a browser Origin header,
// and the free PublicNode endpoints are unreachable from some mobile
// networks (verified 2026-12-11: both fail from the user's phone browser
// while working from the VM). A browser can reach this Worker (Cloudflare
// edge) and the Worker calls the RPC server-side, where no Origin header
// is sent.
//
// v2 lesson (2026-12-11 18:33 WIB): PublicNode rate-limits the Worker's
// shared egress IP hard — 4 of 5 getBalance calls came back HTTP 429
// (-32005) in one test, and the app then falls through to the direct
// PublicNode hosts, which are blocked on the user's network. So v2:
//   1. On 429/5xx, fall through to the NEXT upstream instead of
//      returning the error (v1 only fell through on network exceptions).
//   2. api.mainnet-beta.solana.com joins as 3rd upstream — it 403s
//      browsers (Origin) but works fine server-side (3/3 getBalance OK
//      from the VM, ~3s each). No key, no signup.
//   3. Two passes over the upstreams with a short pause between them.
// Deploy: dash.cloudflare.com → Workers & Pages → soltrack-rpc → paste
// this file → Deploy.
// URL: https://soltrack-rpc.ferimarliadi9.workers.dev

const UPSTREAMS = [
  'https://solana-rpc.publicnode.com',
  'https://solana.publicnode.com',
  'https://api.mainnet-beta.solana.com',
];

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
    // Two passes: a 429 from one upstream must not kill the request
    // when another upstream (or a retry) can answer it.
    for (let pass = 0; pass < 2; pass++) {
      for (const base of UPSTREAMS) {
        try {
          const res = await fetch(base, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
          // 429/5xx = this upstream is throttling or sick: try the next.
          if (res.status === 429 || res.status >= 500) continue;
          const text = await res.text();
          return new Response(text, {
            status: res.status,
            headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
          });
        } catch (e) {
          // network error: try the next upstream
        }
      }
      if (pass === 0) await sleep(1200);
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
