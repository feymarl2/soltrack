# SolTrack RPC config — LIVE (2026-12-11 ~19:52 WIB)

## The chain that works

Phone app (HTTPS) → **tunnel URL** → sandbox relay → mainnet-beta / PublicNode.

- **Tunnel URL (FIRST RPC endpoint in `src/lib/solana.ts`):**
  `https://complicated-molecular-clarity-unlock.trycloudflare.com`
- **Relay:** Altare sandbox `fey-home` (`root@sg-sgp02.altare.global:25673`),
  `/root/soltrack-relay.py` (stdlib only, port 8080, PID 6566, PPID 1, SID 6566),
  source copy: `relay/soltrack-relay.py` in this repo.
- **Tunnel:** `cloudflared tunnel --url http://localhost:8080`
  (PID 6609, PPID 1, SID 6609), binary `/usr/local/bin/cloudflared` v2026.12.0.
- **Fallbacks in the app:** Worker v3 `soltrack-rpc` (active 86f5a654) →
  PublicNode ×2. Worker covers getBalance/getSignaturesForAddress; its
  getTokenAccountsByOwner is blocked at every upstream.

## Proven 2026-12-11 19:52 WIB (through the tunnel URL)

- Small wallet (bosqu): 2 token accounts, no error.
- Whale `9WzDXw…zYtAWWM`: 2,846 token accounts, 1.52 MB, 0.34 s.
- getBalance whale via tunnel: 9,000,003.43 SOL (matches).

## Why the tunnel exists

- PublicNode blocks `getTokenAccountsByOwner` outright (403
  `{"code":-32602,"message":"Request blocked"}`) for ANY wallet.
- mainnet-beta blocks browser Origin (403 "Access forbidden") AND blocks
  the Cloudflare Worker egress IP (403 "Your IP or provider is blocked").
- The sandbox egress IP (172.241.7.149) is NOT blocked by mainnet-beta.
- The sandbox public IP does NOT forward inbound ports (port 8080 hits an
  Altare TLS edge, not the box), so the relay is only reachable via the
  cloudflared quick tunnel (outbound connection, HTTPS URL, no account).

## If it breaks (restart procedure)

1. SSH to the sandbox (key `~/.ssh/id_ed25519`, `-o
   UserKnownHostsFile=/home/hatch/.ssh/known_hosts`, port 25673).
2. `ps` for `soltrack-relay.py` and `cloudflared` — relaunch whatever died:
   - Relay: `set -m` then `setsid python3 /root/soltrack-relay.py >>
     /root/soltrack-relay.log 2>&1 < /dev/null &` (verify PPID=1, SID=PID).
   - Tunnel: `setsid cloudflared tunnel --url http://localhost:8080 >>
     /root/cloudflared.log 2>&1 < /dev/null &`, then
     `grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /root/cloudflared.log`.
3. **If the tunnel URL changed:** update the first entry of
   `RPC_ENDPOINTS` in `src/lib/solana.ts` + this file, rebuild
   (`npm run build`), push master + gh-pages via the Git Data API mirror
   client (direct `git push` does not work from this VM).
4. Re-verify: `getTokenAccountsByOwner` via the new tunnel URL for the
   small wallet (expect 2 accounts) and the whale (expect 2,846).

## Alternatives if this dies permanently

- Free Helius/Alchemy API key (free tier, no card) as a Worker upstream —
  needs bosqu's explicit go-ahead to create the account (NOT authorized
  yet). Helius DAS `getAssetsByOwner` would be ideal.
- Every free no-key RPC tested dead 2026-12-11: Ankr (key required),
  GenesysGo (endpoint gone), dRPC (Solana not on free plan), 1RPC (no
  Solana), Blast public (unreachable), Solscan v1 (404), Alchemy demo key
  (429 shared-key exhausted).

## Phone retest — app v3 FAILED (2026-12-11 20:04 WIB)
Device-browser task, whale address, 3 attempts: 2x error "Could not reach the
Solana network from this browser right now", 1x hang >3 min on "Reading SOL
balance + token accounts…". No balance, no tokens, no USD shown. New bundle
was loaded (hard refresh). Likely cause: the phone cannot reach the
trycloudflare.com tunnel URL (VM egress can't either), and the Worker alone
cannot serve getTokenAccountsByOwner (PublicNode 403 + mainnet-beta IP block).
Fix in flight: Worker v4 with a free Helius API key as first upstream (no
tunnel needed). After v4 deploys: verify getTokenAccountsByOwner via Worker
from the VM, then retest on the phone.

## Worker v4 (Helius) — LIVE 2026-12-11 22:04 WIB
- Helius free account (Google ferimarliadi9@gmail.com, Free plan, no card) + API key "soltrack" (mainnet, created 20:08 WIB). Key lives ONLY inside the Worker script — never in chat/memory/repo.
- Worker soltrack-rpc active version **1aeea469** (deploy fixed 2 typos: `=== 'POST'` → `!== 'POST'`, `this.globalThis.fetch` → `globalThis.fetch`).
- Upstreams: [Helius mainnet RPC, mainnet-beta, PublicNode x2], fall-through on any failure, 2 passes, 1.2s pause.
- **VM verification 22:04 WIB:** getHealth ok; getTokenAccountsByOwner small wallet (ALjM…uuw2Kf) = 2 accounts; whale (9WzD…AWWM) = 2,846 accounts, no error, 2.8s. Worker now serves ALL methods.
- **App reorder (same night):** RPC_ENDPOINTS now [Worker v4, tunnel, PublicNode x2]. Tunnel demoted to fallback — it hangs/unreachable from VM egress + bosqu's phone (app v3 retest 20:04 WIB hung >3 min), and withRpcFallback has NO per-attempt timeout (3 attempts x 1.5s/3s backoff per endpoint), so tunnel-first stalls the phone app before it ever reaches a working endpoint.

## App v4.1 — resilience fixes, 2026-12-11 ~22:30 WIB (after 22:20 phone retest FAILED fast)
- Retest cache-busting (?v=2219, whale, 22:20 WIB): BUKAN hang — error merah "Could not reach the Solana network" dalam 60 dtk. Sementara diag HP 22:11–22:18 WIB membuktikan RPC dari HP SEMUA OK (Worker token accounts 1,8 dtk; app-pattern 3 parallel 0,8 dtk), dan VM membuktikan pola web3.js persis app OK (2.846 SPL + 365 T22, 9,2 dtk) + Worker + tunnel sama-sama hidup (tunnel getHealth 200 0,39 dtk). Jadi kegagalan app di HP TIDAK bisa dijelaskan dari server — tersangka: bundle lama dari cache (tidak terkonfirmasi) atau fase harga sesudah RPC.
- Perbaikan v4.1 (fallback step 2 yang sudah disetujui bosqu):
  1. BUILD_ID di footer ("v4.1-worker-first+timeout+split" + urutan RPC) — retest berikutnya BISA membuktikan bundle mana yang termuat.
  2. Timeout 20 dtk per attempt di withRpcFallback (Promise.race) — hang jadi error cepat, bukan >3 mnt.
  3. Error detail per endpoint (hostname + pesan, mis. "soltrack-rpc...: timeout after 20s") ditampilkan di bawah pesan ramah — kegagalan berikutnya langsung ketahuan biangnya.
  4. Split loading: saldo diambil sendiri dulu; kalau daftar token gagal, portfolio tetap tampil SOL-only + banner peringatan (bukan gagal total).
