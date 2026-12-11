import { useState } from 'react';
import {
  addToWatchlist,
  loadWatchlist,
  removeFromWatchlist,
  type WatchItem,
} from '../lib/watchlist';
import { shortAddr } from '../lib/format';

interface Props {
  currentAddress: string;
  onSelect: (address: string) => void;
}

export default function Watchlist({ currentAddress, onSelect }: Props) {
  const [items, setItems] = useState<WatchItem[]>(() => loadWatchlist());
  const [label, setLabel] = useState('');
  const saved = items.some((w) => w.address === currentAddress);

  const handleAdd = () => {
    if (!currentAddress) return;
    setItems(addToWatchlist(currentAddress, label.trim() || shortAddr(currentAddress)));
    setLabel('');
  };

  const handleRemove = (address: string) => {
    setItems(removeFromWatchlist(address));
  };

  return (
    <div>
      <div className="watch-add">
        <input
          className="search-input"
          type="text"
          placeholder="Label for this address (optional)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          aria-label="Watchlist label"
        />
        <button className="btn btn-secondary" onClick={handleAdd} disabled={saved || !currentAddress}>
          {saved ? '✓ Watching' : '+ Watch this address'}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="muted">No watched addresses yet. Save any address to jump back to it in one click.</p>
      ) : (
        <ul className="watch-list">
          {items.map((w) => (
            <li key={w.address} className={w.address === currentAddress ? 'active' : ''}>
              <button className="watch-item" onClick={() => onSelect(w.address)}>
                <span className="watch-label">{w.label}</span>
                <span className="watch-addr">{shortAddr(w.address, 6, 6)}</span>
              </button>
              <button
                className="watch-remove"
                onClick={() => handleRemove(w.address)}
                aria-label={`Remove ${w.label} from watchlist`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">Stored only in this browser (localStorage). Nothing leaves your device.</p>
    </div>
  );
}
