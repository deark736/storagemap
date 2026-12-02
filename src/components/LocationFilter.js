import React from 'react';

function LocationFilter({ locations, value, onChange }) {
  return (
    <label className="inventory-location-filter">
      <span>Filter by location</span>
      <select
        name="locationFilter"
        aria-label="Filter items by location"
        className="inventory-location-filter-select"
        value={value}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">All locations</option>
        {locations.map(({ location, depth }) => (
          <option key={location.id} value={location.id}>
            {`${'— '.repeat(depth)}${location.name}`}
          </option>
        ))}
      </select>
    </label>
  );
}

export default LocationFilter;
