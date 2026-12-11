import { useMemo, useState } from 'react';
import type { Holding } from '../lib/solana';
import { fmtNum, fmtPrice, fmtUsd, shortAddr } from '../lib/format';

interface Props {
  holdings: Holding[];
  selectedMint: string | null;
  onSelect: (mint: string) => void;
}

const DUST_USD = 1;

function TokenIcon({ h }: { h: Holding }) {
  const [imgOk, setImgOk] = useState(true);
  if (h.logoUrl && imgOk) {
    return (
      <img
        src={h.logoUrl}
        alt={h.symbol}
        className="token-icon"
        onError={() => setImgOk(false)}
        loading="lazy"
      />
    );
  }
  const letter = (h.symbol || '?').replace(/[^A-Za-z]/g, '').slice(0, 1).toUpperCase() || '?';
  return <span className="token-icon token-letter">{letter}</span>;
}

export default function HoldingsTable({ holdings, selectedMint, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const [hideDust, setHideDust] = useState(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return holdings.filter((h) => {
      if (hideDust && (h.valueUsd ?? 0) < DUST_USD && !h.isSol) return false;
      if (!q) return true;
      return (
        h.symbol.toLowerCase().includes(q) ||
        h.name.toLowerCase().includes(q) ||
        h.mint.toLowerCase().includes(q)
      );
    });
  }, [holdings, query, hideDust]);

  const dustCount = holdings.filter((h) => (h.valueUsd ?? 0) < DUST_USD && !h.isSol).length;
  const total = holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);

  return (
    <div>
      <div className="table-toolbar">
        <input
          className="search-input"
          type="search"
          placeholder="Search token or mint…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search holdings"
        />
        <label className="dust-toggle">
          <input
            type="checkbox"
            checked={hideDust}
            onChange={(e) => setHideDust(e.target.checked)}
          />
          Hide dust (&lt;$1){dustCount > 0 ? ` (${dustCount})` : ''}
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          {query ? 'No holdings match your search.' : 'No holdings to show.'}
        </div>
      ) : (
        <div className="table-scroll">
          <table className="holdings-table">
            <thead>
              <tr>
                <th>Token</th>
                <th className="num">Balance</th>
                <th className="num">Price</th>
                <th className="num">Value</th>
                <th className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((h) => {
                const share = total > 0 && h.valueUsd !== null ? (h.valueUsd / total) * 100 : 0;
                return (
                  <tr
                    key={h.mint}
                    className={selectedMint === h.mint ? 'selected' : ''}
                    onClick={() => onSelect(h.mint)}
                    title="Click to chart this token"
                  >
                    <td>
                      <span className="token-cell">
                        <TokenIcon h={h} />
                        <span>
                          <span className="token-symbol">{h.symbol}</span>
                          <span className="token-name">
                            {h.isSol ? 'Solana' : h.name === h.mint ? shortAddr(h.mint) : h.name}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="num">{fmtNum(h.balance, h.balance < 1 ? 6 : 2)}</td>
                    <td className="num">{fmtPrice(h.priceUsd)}</td>
                    <td className="num strong">{fmtUsd(h.valueUsd)}</td>
                    <td className="num">
                      <span className="share-bar">
                        <span style={{ width: `${Math.min(100, share)}%` }} />
                      </span>
                      {share >= 0.1 ? `${share.toFixed(1)}%` : '<0.1%'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="table-hint">
        Click a row to chart that token. Prices: DexScreener (live DEX pairs), CoinGecko fallback.
        Tokens without a live price show “—” and are excluded from the total.
      </p>
    </div>
  );
}
