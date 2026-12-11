import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  enrichTxSymbols,
  fetchPortfolio,
  fetchRecentTxs,
  isValidAddress,
  type Portfolio,
  type TxItem,
} from './lib/solana';
import {
  fetchPortfolioHistory,
  fetchPriceHistory,
  type ChartPoint,
} from './lib/charts';
import { DEMO_ADDRESSES } from './lib/examples';
import { fmtNum, fmtPrice, fmtUsd, shortAddr } from './lib/format';
import PriceChart from './components/PriceChart';
import HoldingsTable from './components/HoldingsTable';
import TxHistory from './components/TxHistory';
import Watchlist from './components/Watchlist';

type ChartSel = 'SOL' | 'PORTFOLIO' | string; // string = token mint
type ChartRange = 7 | 30;

/** Turn a raw library/RPC error into plain language — never show error codes. */
function friendlyError(e: unknown, fallback: string): string {
  const msg = e instanceof Error ? e.message : '';
  const lower = msg.toLowerCase();
  if (
    lower.includes('8100002') ||
    lower.includes('transport') ||
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('timeout')
  ) {
    return 'Could not reach the Solana network from this browser right now. Please press Retry — if it keeps failing, the public Solana endpoints may be unreachable on this network.';
  }
  return fallback;
}

export default function App() {
  const { publicKey, connected } = useWallet();
  const [input, setInput] = useState('');
  const [address, setAddress] = useState('');
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadPhase, setLoadPhase] = useState('');
  const [priceProgress, setPriceProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txs, setTxs] = useState<TxItem[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const [chartSel, setChartSel] = useState<ChartSel>('PORTFOLIO');
  const [chartRange, setChartRange] = useState<ChartRange>(7);
  const [chartPoints, setChartPoints] = useState<ChartPoint[]>([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [chartNote, setChartNote] = useState<string | null>(null);
  const [chartTitle, setChartTitle] = useState('Portfolio value');

  const runId = useRef(0);

  const load = useCallback(async (addr: string) => {
    const clean = addr.trim();
    if (!isValidAddress(clean)) {
      setError('Invalid Solana address. Paste a base58 wallet address (32–44 characters).');
      return;
    }
    const id = ++runId.current;
    setLoading(true);
    setError(null);
    setPriceProgress(null);
    setLoadPhase('Reading SOL balance + token accounts from Solana mainnet…');
    setAddress(clean);
    setInput(clean);
    try {
      const pf = await fetchPortfolio(clean, (done, total) => {
        setLoadPhase('Pricing tokens…');
        setPriceProgress({ done, total });
      });
      if (runId.current !== id) return;
      setPortfolio(pf);
      // Transactions load separately so a slow tx fetch never blocks the portfolio.
      setTxLoading(true);
      setTxError(null);
      fetchRecentTxs(clean, 8)
        .then((items) => enrichTxSymbols(items))
        .then((items) => {
          if (runId.current !== id) return;
          setTxs(items);
        })
        .catch((e: unknown) => {
          if (runId.current !== id) return;
          setTxError(friendlyError(e, 'Could not load transactions.'));
        })
        .finally(() => {
          if (runId.current === id) setTxLoading(false);
        });
    } catch (e: unknown) {
      if (runId.current !== id) return;
      setPortfolio(null);
      setTxs([]);
      setError(
        friendlyError(e, 'Could not load this wallet. The RPC may be busy — try Refresh.'),
      );
    } finally {
      if (runId.current === id) setLoading(false);
    }
  }, []);

  // Auto-load the connected wallet the first time it connects.
  const autoLoaded = useRef(false);
  useEffect(() => {
    if (connected && publicKey && !autoLoaded.current) {
      autoLoaded.current = true;
      void load(publicKey.toBase58());
    }
    if (!connected) autoLoaded.current = false;
  }, [connected, publicKey, load]);

  // Chart data follows portfolio / selection / range.
  useEffect(() => {
    if (!portfolio) {
      setChartPoints([]);
      setChartNote(null);
      return;
    }
    const id = ++runId.current;
    setChartLoading(true);
    setChartError(null);
    setChartNote(null);
    const run = async () => {
      try {
        if (chartSel === 'PORTFOLIO') {
          setChartTitle('Portfolio value');
          const h = await fetchPortfolioHistory(portfolio.holdings, chartRange);
          if (runId.current !== id) return;
          setChartPoints(h.points);
          setChartNote(h.note);
        } else if (chartSel === 'SOL') {
          setChartTitle('SOL price');
          const pts = await fetchPriceHistory('SOL', chartRange);
          if (runId.current !== id) return;
          setChartPoints(pts);
          setChartNote('Source: CoinGecko free API (USD).');
        } else {
          const holding = portfolio.holdings.find((h) => h.mint === chartSel);
          setChartTitle(`${holding?.symbol ?? 'Token'} price`);
          const pts = await fetchPriceHistory(chartSel, chartRange);
          if (runId.current !== id) return;
          setChartPoints(pts);
          setChartNote(
            pts.length === 0
              ? 'CoinGecko has no price history for this token.'
              : 'Source: CoinGecko free API (USD).',
          );
        }
      } catch (e: unknown) {
        if (runId.current !== id) return;
        setChartError(e instanceof Error ? e.message : 'Chart failed to load.');
        setChartPoints([]);
      } finally {
        if (runId.current === id) setChartLoading(false);
      }
    };
    void run();
  }, [portfolio, chartSel, chartRange]);

  const selectedHolding =
    chartSel !== 'SOL' && chartSel !== 'PORTFOLIO'
      ? portfolio?.holdings.find((h) => h.mint === chartSel)
      : undefined;

  const isEmpty =
    portfolio !== null && portfolio.solBalance === 0 && portfolio.holdings.length <= 1;

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="logo">◎</span>
          <div>
            <h1>SolTrack</h1>
            <p>Solana portfolio tracker</p>
          </div>
        </div>
        <div className="header-actions">
          <WalletMultiButton />
        </div>
      </header>

      <main className="main">
        <section className="card lookup-card">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void load(input);
            }}
          >
            <label htmlFor="addr">Wallet address</label>
            <div className="lookup-row">
              <input
                id="addr"
                className="addr-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste any Solana address…"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="btn btn-primary" type="submit" disabled={loading}>
                {loading ? 'Loading…' : 'Track'}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={loading || !address}
                onClick={() => void load(address)}
              >
                ↻ Refresh
              </button>
            </div>
          </form>
          {connected && publicKey && (
            <button
              className="link-btn"
              type="button"
              onClick={() => void load(publicKey.toBase58())}
            >
              Use my connected wallet ({shortAddr(publicKey.toBase58(), 6, 6)})
            </button>
          )}
          <div className="demo-row">
            <span className="muted">Try:</span>
            {DEMO_ADDRESSES.map((d) => (
              <button
                key={d.address}
                className="chip"
                type="button"
                title={d.note}
                onClick={() => void load(d.address)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </section>

        {error && (
          <div className="alert error" role="alert">
            {error}
            {address && (
              <button className="btn btn-secondary" type="button" onClick={() => void load(address)}>
                Retry
              </button>
            )}
          </div>
        )}

        {loading && !portfolio && (
          <div className="card skeleton-card">
            <div className="skeleton line big" />
            <div className="skeleton-grid">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
            <p className="muted">
              {loadPhase || 'Loading…'}
              {priceProgress &&
                ` ${priceProgress.done} / ${priceProgress.total} price batches`}
            </p>
          </div>
        )}

        {!loading && !portfolio && !error && (
          <section className="card hero">
            <h2>See any Solana wallet at a glance</h2>
            <p>
              Paste an address to see SOL + every SPL token, live USD prices, a value chart
              and the latest transactions. Or connect Phantom / Solflare to load your own
              wallet. Read-only — SolTrack never asks for a signature or a seed phrase.
            </p>
            <ul className="hero-points">
              <li>Live prices from DexScreener + CoinGecko (free, no key)</li>
              <li>Balances straight from Solana mainnet RPC</li>
              <li>Watchlist, dust filter and per-token charts</li>
            </ul>
          </section>
        )}

        {portfolio && (
          <>
            <section className="summary-grid">
              <div className="card stat">
                <span className="stat-label">Total value</span>
                <span className="stat-value">{fmtUsd(portfolio.totalValueUsd)}</span>
                <span className="stat-sub">
                  {portfolio.holdings.length} asset{portfolio.holdings.length === 1 ? '' : 's'}
                  {portfolio.unpricedCount > 0 &&
                    ` · ${portfolio.unpricedCount} unpriced (excluded)`}
                </span>
              </div>
              <div className="card stat">
                <span className="stat-label">SOL balance</span>
                <span className="stat-value">{fmtNum(portfolio.solBalance, 4)} SOL</span>
                <span className="stat-sub">{fmtUsd(portfolio.solBalance * (portfolio.solPriceUsd ?? 0))}</span>
              </div>
              <div className="card stat">
                <span className="stat-label">SOL price</span>
                <span className="stat-value">{fmtPrice(portfolio.solPriceUsd)}</span>
                <span className="stat-sub">USD · live</span>
              </div>
              <div className="card stat">
                <span className="stat-label">Wallet</span>
                <span className="stat-value small">{shortAddr(portfolio.address, 6, 6)}</span>
                <span className="stat-sub">
                  <a
                    href={`https://solscan.io/account/${portfolio.address}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Verify on Solscan ↗
                  </a>
                </span>
              </div>
            </section>

            {isEmpty && (
              <div className="alert info">
                This wallet is empty — 0 SOL and no SPL token accounts. Try the Binance Cold
                Wallet demo above to see a loaded portfolio.
              </div>
            )}

            <section className="card">
              <div className="card-head">
                <h2>{chartTitle}</h2>
                <div className="chart-controls">
                  <div className="seg">
                    <button
                      className={chartSel === 'PORTFOLIO' ? 'active' : ''}
                      onClick={() => setChartSel('PORTFOLIO')}
                    >
                      Portfolio
                    </button>
                    <button
                      className={chartSel === 'SOL' ? 'active' : ''}
                      onClick={() => setChartSel('SOL')}
                    >
                      SOL
                    </button>
                    {selectedHolding && (
                      <button className="active" onClick={() => setChartSel('PORTFOLIO')}>
                        {selectedHolding.symbol} ×
                      </button>
                    )}
                  </div>
                  <div className="seg">
                    <button
                      className={chartRange === 7 ? 'active' : ''}
                      onClick={() => setChartRange(7)}
                    >
                      7D
                    </button>
                    <button
                      className={chartRange === 30 ? 'active' : ''}
                      onClick={() => setChartRange(30)}
                    >
                      30D
                    </button>
                  </div>
                </div>
              </div>
              <PriceChart
                points={chartPoints}
                loading={chartLoading}
                error={chartError}
                formatValue={(v) => fmtUsd(v)}
              />
              {chartNote && <p className="muted small">{chartNote}</p>}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Holdings</h2>
                <span className="muted small">
                  Updated {new Date(portfolio.fetchedAt).toLocaleTimeString('en-US')}
                </span>
              </div>
              <HoldingsTable
                holdings={portfolio.holdings}
                selectedMint={chartSel !== 'SOL' && chartSel !== 'PORTFOLIO' ? chartSel : null}
                onSelect={(mint) => setChartSel(mint)}
              />
            </section>

            <div className="two-col">
              <section className="card">
                <div className="card-head">
                  <h2>Recent transactions</h2>
                </div>
                <TxHistory
                  txs={txs}
                  loading={txLoading}
                  error={txError}
                />
              </section>
              <section className="card">
                <div className="card-head">
                  <h2>Watchlist</h2>
                </div>
                <Watchlist currentAddress={portfolio.address} onSelect={(a) => void load(a)} />
              </section>
            </div>
          </>
        )}
      </main>

      <footer className="footer">
        <p>
          Data: Solana mainnet RPC (balances) · DexScreener (prices, batch) · CoinGecko free
          API (price fallback + charts). No wallet connection required to look up an address;
          connecting a wallet only reads its public address. SolTrack is a Winter Challenge
          build for Superteam Earn Build Station Vietnam.
        </p>
      </footer>
    </div>
  );
}
