import React from 'react';

function findLocationWithPath(locations, targetId, path = []) {
  for (const location of locations) {
    const currentPath = [...path, location];
    if (Number(location.id) === Number(targetId)) {
      return { location, path: currentPath };
    }
    const childMatch = findLocationWithPath(location.children || [], targetId, currentPath);
    if (childMatch) {
      return childMatch;
    }
  }
  return null;
}

function SearchResultsList({ items, inventory, loading, error, onSelectResult }) {
  if (error) {
    return (
      <div
        role="list"
        aria-label="Search results"
        className="inventory-search-results"
      >
        <p role="alert" className="inventory-search-message inventory-search-error">{error}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        role="list"
        aria-label="Search results"
        className="inventory-search-results"
      >
        <p className="inventory-search-message">Searching...</p>
      </div>
    );
  }

  return (
    <div
      role="list"
      aria-label="Search results"
      className="inventory-search-results"
    >
      {items.length > 0 ? items.map(item => {
        const match = findLocationWithPath(inventory, item.locationId);
        const locationId = match ? match.location.id : String(item.locationId);
        const pathNames = match ? match.path.map(part => part.name).join(' > ') : '';

        return (
          <button
            type="button"
            role="listitem"
            key={item.id}
            className="inventory-search-result"
            onClick={() => onSelectResult(locationId, String(item.id))}
          >
            <span className="inventory-item-heading">
              <span className="inventory-item-name">{item.name}</span>
              <span className="inventory-item-quantity">×{item.quantity ?? 1}</span>
            </span>
            {item.description?.trim() && (
              <span className="inventory-item-description">
                {item.description}
              </span>
            )}
            <span className="inventory-item-path">
              {pathNames}
            </span>
          </button>
        );
      }) : (
        <p className="inventory-search-message">No matching items found.</p>
      )}
    </div>
  );
}

export default SearchResultsList;