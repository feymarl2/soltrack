// SolTrack RPC relay — Cloudflare Worker (free tier, no key).
// Why this exists: the Solana public RPC (api.mainnet-beta) returns 403
// "Access forbidden" for EVERY request carrying a browser Origin header,
// and the free PublicNode endpoints are unreachable from some mobile
// networks (verified 2026-12-11: both fail from the user's phone browser
// while working from the VM). A browser can reach this Worker (Cloudflare
// edge) and the Worker calls the RPC server-side, where no Origin header
// is sent. The Worker itself fans out to two PublicNode hosts.
// Deploy: dash.cloudflare.com → Workers & Pages → Create Worker
// "soltrack-rpc" → paste this file → Deploy.
// URL: https://soltrack-rpc.ferimarliadi9.workers.dev

const UPSTREAMS = [
  'https://solana-rpc.publicnode.com',
  'https://solana.publicnode.com',
];

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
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
    for (const base of UPSTREAMS) {
      try {
        const res = await fetch(base, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        const text = await res.text();
        return new Response(text, {
          status: res.status,
          headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
        });
      } catch (e) {
        // try the next upstream
      }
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
