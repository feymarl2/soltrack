#!/usr/bin/env python3
"""SolTrack RPC relay on the Altare sandbox (fey-home).

Why this exists (2026-12-11, proven from the VM):
- Cloudflare Workers egress IP is blocked by BOTH free RPCs for the
  expensive method getTokenAccountsByOwner: PublicNode returns 403
  {"code":-32602,"message":"Request blocked"} for ANY wallet, and
  mainnet-beta returns 403 "Your IP or provider is blocked from this
  endpoint" for the Worker's IP. So Worker v3's fall-through has nowhere
  to go for token holdings.
- This sandbox's egress IP (172.241.7.149, checked 2026-12-11 19:44 WIB)
  is NOT blocked: mainnet-beta serves getTokenAccountsByOwner to it.
- The phone app (HTTPS, GitHub Pages) cannot call this proxy directly
  (mixed content: HTTPS page -> http:// IP is blocked by browsers), so
  the Cloudflare Worker calls it server-side instead: app -> Worker
  (https) -> this relay (http) -> mainnet-beta / PublicNode.
- Only a small allowlist of READ-ONLY methods is forwarded. No keys,
  no signing, no state. Body capped at 64KB.

Run (setsid-detached, survives the SSH session):
  setsid python3 /root/soltrack-relay.py >> /root/soltrack-relay.log 2>&1 < /dev/null &
Check: curl http://172.241.7.149:8080/  -> "SolTrack sandbox relay — POST a JSON-RPC body here."
Fragility: if the sandbox restarts, its public IP may change and this
process dies; the Worker then falls back to PublicNode/mainnet-beta
(token holdings break again until the relay is relaunched + Worker
upstream updated). For the Build Station demo this is acceptable.
"""
import json
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UPSTREAMS = [
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
    "https://solana.publicnode.com",
]

ALLOW = {
    "getBalance",
    "getTokenAccountsByOwner",
    "getProgramAccounts",
    "getSignaturesForAddress",
    "getHealth",
    "getAccountInfo",
    "getSlot",
    "getLatestBlockhash",
}

TIMEOUT = 25


def forward(body: bytes):
    """Try each upstream; return (status, text) of first success."""
    last = (502, json.dumps({"jsonrpc": "2.0", "error": {"code": -32000, "message": "All RPC upstreams failed"}, "id": None}))
    for base in UPSTREAMS:
        try:
            req = urllib.request.Request(
                base, data=body, headers={"Content-Type": "application/json"}
            )
            with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
                text = resp.read().decode("utf-8", "replace")
                if resp.status != 200:
                    last = (resp.status, text)
                    continue
                try:
                    parsed = json.loads(text)
                except Exception:
                    return (200, text)
                if isinstance(parsed, dict) and parsed.get("error"):
                    last = (200, text)
                    continue
                return (200, text)
        except urllib.error.HTTPError as e:
            try:
                last = (e.code, e.read().decode("utf-8", "replace"))
            except Exception:
                last = (e.code, "")
        except Exception:
            continue
    return last


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        body = b"SolTrack sandbox relay \xe2\x80\x94 POST a JSON-RPC body here."
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > 65536:
            self.send_response(400)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        raw = self.rfile.read(length)
        try:
            method = json.loads(raw).get("method", "")
        except Exception:
            method = ""
        if method not in ALLOW:
            err = json.dumps(
                {"jsonrpc": "2.0", "error": {"code": -32601, "message": f"Method not allowed: {method}"}, "id": None}
            ).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(err)))
            self.end_headers()
            self.wfile.write(err)
            return
        status, text = forward(raw)
        out = text.encode("utf-8", "replace")
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
