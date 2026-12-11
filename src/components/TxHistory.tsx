import type { TxItem } from '../lib/solana';
import { fmtDateTime, fmtNum, shortAddr, timeAgo } from '../lib/format';

interface Props {
  txs: TxItem[];
  loading: boolean;
  error: string | null;
}

export default function TxHistory({ txs, loading, error }: Props) {
  if (loading) return <div className="empty-state">Loading recent transactions…</div>;
  if (error) return <div className="empty-state error">{error}</div>;
  if (txs.length === 0) {
    return <div className="empty-state">No recent transactions found for this address.</div>;
  }
  return (
    <ul className="tx-list">
      {txs.map((t) => {
        const solIn = t.solChange > 0;
        const solOut = t.solChange < 0;
        return (
          <li key={t.signature} className="tx-row">
            <span
              className={`tx-badge ${t.status === 'failed' ? 'failed' : solIn ? 'in' : solOut ? 'out' : 'neutral'}`}
            >
              {t.status === 'failed' ? 'Failed' : solIn ? 'Received' : solOut ? 'Sent' : 'Activity'}
            </span>
            <span className="tx-main">
              <span className="tx-amount">
                {Math.abs(t.solChange) > 0.000000001 && (
                  <span className={solIn ? 'pos' : solOut ? 'neg' : ''}>
                    {solIn ? '+' : solOut ? '−' : ''}
                    {fmtNum(Math.abs(t.solChange), 4)} SOL
                  </span>
                )}
                {t.tokenChanges.map((c) => (
                  <span key={c.mint} className={c.amount > 0 ? 'pos' : 'neg'}>
                    {' '}
                    {c.amount > 0 ? '+' : '−'}
                    {fmtNum(Math.abs(c.amount), 2)} {c.symbol}
                  </span>
                ))}
                {Math.abs(t.solChange) <= 0.000000001 && t.tokenChanges.length === 0 && (
                  <span className="muted">No balance change</span>
                )}
              </span>
              <span className="tx-meta">
                {fmtDateTime(t.time)} · {timeAgo(t.time)} ·{' '}
                <a
                  href={`https://solscan.io/tx/${t.signature}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {shortAddr(t.signature, 6, 6)} ↗
                </a>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
