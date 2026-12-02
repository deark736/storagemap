import React, { useEffect, useState } from 'react';
import { searchItems } from '../api/items';
import SearchResultsList from './SearchResultsList';

function ItemSearchBar({ inventory, locationId = null, onSelectResult }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) {
      setResults([]);
      setError('');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    searchItems(trimmed, locationId)
      .then(items => {
        if (cancelled) return;
        setResults(items);
        setError('');
      })
      .catch(e => {
        if (cancelled) return;
        setResults([]);
        setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trimmed, locationId, inventory]);

  return (
    <div className="inventory-search">
      <div className="inventory-search-field">
        <svg
          className="inventory-search-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.35-4.35" />
        </svg>
        <input
          type="search"
          name="itemSearch"
          className="inventory-search-input"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search for an item..."
          aria-label="Search for an item"
        />
      </div>
      {trimmed && (
        <SearchResultsList
          items={results}
          inventory={inventory}
          loading={loading}
          error={error}
          onSelectResult={onSelectResult}
        />
      )}
    </div>
  );
}

export default ItemSearchBar;