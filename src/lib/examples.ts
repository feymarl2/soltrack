// Demo addresses — all real, public, verified live from the VM via Solana RPC
// on 2026-12-11. Never invent balances; these resolve on-chain.
export interface DemoAddress {
  address: string;
  label: string;
  note: string;
}

export const DEMO_ADDRESSES: DemoAddress[] = [
  {
    address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    label: 'Binance Cold Wallet',
    note: 'Whale — ~9,000,003 SOL (verified via RPC, slot 480084799)',
  },
  {
    address: 'c5f9zfpkKMD9N8uLqJcFeJAAz7v12vDMnup9Y6EeQkk',
    label: 'Binance Cold Wallet (small)',
    note: 'Small — ~1.065 SOL (verified via RPC, slot 480084813)',
  },
  {
    address: '3NS9RqxTH7FWoC4pKUNVkfE3DzXuQ5cyQWXCDMWfrXDQ',
    label: 'Fresh empty wallet',
    note: 'Empty — freshly generated keypair, 0 SOL, no tokens',
  },
];
