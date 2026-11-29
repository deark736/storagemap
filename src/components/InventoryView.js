import * as api from '../api/locations';
import * as itemsApi from '../api/items';
import React, { useState } from 'react';
import ItemSearchBar from './ItemSearchBar';
import LocationFilter from './LocationFilter';
import '../../src/InventoryView.css';

function findLocation(locations, locationId) {
  for (const location of locations) {
    if (String(location.id) === String(locationId)) {
      return location;
    }

    const childMatch = findLocation(location.children || [], locationId);
    if (childMatch) {
      return childMatch;
    }
  }

  return null;
}

function findLocationPath(locations, locationId, path = []) {
  for (const location of locations) {
    const currentPath = [...path, location];
    if (String(location.id) === String(locationId)) {
      return currentPath;
    }

    const childPath = findLocationPath(location.children || [], locationId, currentPath);
    if (childPath) {
      return childPath;
    }
  }

  return null;
}

function flattenLocations(locations, depth = 0) {
  return locations.flatMap(location => [
    { location, depth },
    ...flattenLocations(location.children || [], depth + 1)
  ]);
}

function flattenItems(locations, path = []) {
  return locations.flatMap(location => {
    const currentPath = [...path, location];
    return [
      ...(location.items || []).map(item => ({ item, location, path: currentPath })),
      ...flattenItems(location.children || [], currentPath)
    ];
  });
}

function collectLocationIds(location) {
  return [location.id, ...(location.children || []).flatMap(collectLocationIds)];
}

function InventoryView({ inventory, refreshLocations }) {
  const [actionError, setActionError] = useState('');
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  const [showAllItems, setShowAllItems] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [newName, setNewName] = useState('');
  const [isAddingLocation, setIsAddingLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [editingItemId, setEditingItemId] = useState(null);
  const [editedItemName, setEditedItemName] = useState('');
  const [movingItemId, setMovingItemId] = useState(null);
  const [movingLocation, setMovingLocation] = useState(false);
  const [targetLocationId, setTargetLocationId] = useState('');
  const [filterLocationId, setFilterLocationId] = useState('');

  const selectedLocation = selectedLocationId === null
    ? null
    : findLocation(inventory, selectedLocationId);
  const selectedPath = selectedLocationId === null
    ? null
    : findLocationPath(inventory, selectedLocationId);
  const locations = flattenLocations(inventory);
  const allItems = flattenItems(inventory).sort((a, b) => (
    a.item.name.localeCompare(b.item.name, undefined, { sensitivity: 'base' })
  ));
  const filterLocation = filterLocationId
    ? findLocation(inventory, filterLocationId)
    : null;
  const branchLocationIds = filterLocation
    ? collectLocationIds(filterLocation).map(String)
    : [];
  const filteredItems = filterLocationId
    ? allItems.filter(({ location }) => branchLocationIds.includes(String(location.id)))
    : allItems;
  const moveableLocations = selectedLocation
    ? locations.filter(({ location }) => (
      !collectLocationIds(selectedLocation).includes(location.id)
    ))
    : [];

  async function addLocation(parentId) {
    const name = newLocationName.trim();
    if (!name) return;
    try {
      await api.createLocation(name, parentId === null ? null : Number(parentId));
      await refreshLocations();
      setNewLocationName('');
      setIsAddingLocation(false);
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function saveLocationName() {
    const name = newName.trim();
    if (!name || selectedLocationId === null) return;
    try {
      await api.updateLocation(Number(selectedLocationId), { name });
      await refreshLocations();
      setIsEditing(false);
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function moveSelectedLocation() {
    if (!selectedLocation || targetLocationId === '') return;
    const parentId = targetLocationId === 'root' ? null : Number(targetLocationId);
    try {
      await api.updateLocation(Number(selectedLocation.id), { parentId });
      await refreshLocations();
      setMovingLocation(false);
      setTargetLocationId('');
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function deleteSelectedLocation() {
    if (!window.confirm(`Delete "${selectedLocation.name}"?`)) return;
    try {
      await api.deleteLocation(Number(selectedLocation.id));
      setSelectedLocationId(null);
      await refreshLocations();
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function addItem() {
    const name = newItemName.trim();
    if (!name || selectedLocationId === null) return;

    try {
      await itemsApi.createItem(name, Number(selectedLocationId));
      await refreshLocations();
      setNewItemName('');
      setIsAddingItem(false);
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function saveItemName(itemId) {
    const name = editedItemName.trim();
    if (!name) return;
    try {
      await itemsApi.updateItem(Number(itemId), { name });
      await refreshLocations();
      setEditingItemId(null);
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function handleDeleteItem(itemId) {
    try {
      await itemsApi.deleteItem(Number(itemId));
      await refreshLocations();
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function moveItem(item) {
    if (!selectedLocation || targetLocationId === '') {
      return;
    }

    try {
      await itemsApi.updateItem(Number(item.id), {
        locationId: Number(targetLocationId)
      });
      await refreshLocations();
      setMovingItemId(null);
      setTargetLocationId('');
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  function renderLocationTree(treeLocations, depth = 0) {
    return treeLocations.map(location => (
      <React.Fragment key={location.id}>
        <button
          type="button"
          onClick={() => {
            setSelectedLocationId(location.id);
            setIsEditing(false);
            setIsAddingItem(false);
            setIsAddingLocation(false);
            setMovingLocation(false);
            setMovingItemId(null);
          }}
          aria-current={selectedLocationId === location.id ? 'location' : undefined}
          className={`iv-tree-btn ${selectedLocationId === location.id ? 'is-selected' : ''}`}
          style={{ paddingLeft: `${10 + depth * 18}px` }}
        >
          {location.name}
        </button>
        {renderLocationTree(location.children || [], depth + 1)}
      </React.Fragment>
    ));
  }

  return (
    <div className="iv-page">
      <div className="iv-header">
        <h2>StorageMap</h2>
        <p>Know all the locations.</p>
        <ItemSearchBar
          inventory={inventory}
          locationId={filterLocationId || null}
          onSelectResult={(locationId, itemId) => {
            setSelectedLocationId(locationId);
            setHighlightedItemId(itemId);
            setShowAllItems(false);
          }}
        />
      </div>

      <div className="iv-error-box">
        {actionError && <p role="alert" className="iv-error-text">{actionError}</p>}
      </div>

      <div className="iv-layout">
        <div className="iv-sidebar">
          <p className="iv-sidebar-title">All Locations</p>
          <button
            type="button"
            className="iv-btn"
            style={{ marginBottom: '10px' }}
            onClick={() => setShowAllItems(current => !current)}
          >
            {showAllItems ? 'Show locations' : 'Display all items'}
          </button>

          {inventory.length === 0 ? (
            <p className="iv-muted">No locations created yet.</p>
          ) : renderLocationTree(inventory)}

          {isAddingLocation && selectedLocationId === null ? (
            <div style={{ marginTop: '10px' }}>
              <input
                type="text"
                value={newLocationName}
                onChange={event => setNewLocationName(event.target.value)}
                placeholder="Location name"
                className="iv-input"
                style={{ width: '236px', marginBottom: '6px' }}
              />
              <button
                type="button"
                className="iv-btn iv-btn-primary iv-btn-sm"
                onClick={() => addLocation(null)}
                style={{ marginRight: '6px' }}
              >
                Save
              </button>
              <button
                type="button"
                className="iv-btn iv-btn-sm"
                onClick={() => { setIsAddingLocation(false); setNewLocationName(''); }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="iv-btn"
              style={{ marginTop: '10px' }}
              onClick={() => {
                setSelectedLocationId(null);
                setIsAddingLocation(true);
              }}
            >
              Add Location
            </button>
          )}
        </div>

        <div className="iv-main">
          {showAllItems ? (
            <section aria-label="All items">
              <h3 className="iv-location-heading">All Items</h3>
              <LocationFilter
                locations={locations}
                value={filterLocationId}
                onChange={setFilterLocationId}
              />
              {filteredItems.length > 0 ? (
                <table className="iv-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Location</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map(({ item, location, path }) => (
                      <tr key={item.id}>
                        <td>
                          <button
                            type="button"
                            className="iv-item-link"
                            onClick={() => {
                              setSelectedLocationId(location.id);
                              setShowAllItems(false);
                              setHighlightedItemId(item.id);
                            }}
                          >
                            {item.name}
                          </button>
                        </td>
                        <td>
                          <span className="iv-path-text">
                            {path.map(part => part.name).join(' > ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="iv-empty-italic">No items match the selected location.</p>
              )}
            </section>
          ) : selectedLocation ? (
            <>
              <p className="iv-breadcrumb">
                {selectedPath.map((location, index) => (
                  <React.Fragment key={location.id}>
                    {index > 0 && ' > '}
                    <button
                      type="button"
                      onClick={() => setSelectedLocationId(location.id)}
                      className="iv-item-link"
                    >
                      {location.name}
                    </button>
                  </React.Fragment>
                ))}
              </p>

              {isEditing ? (
                <div className="iv-toolbar">
                  <input
                    type="text"
                    value={newName}
                    onChange={event => setNewName(event.target.value)}
                    placeholder="New name"
                    className="iv-input"
                    style={{ marginRight: '6px' }}
                  />
                  <button
                    type="button"
                    className="iv-btn iv-btn-primary iv-btn-sm"
                    onClick={saveLocationName}
                    style={{ marginRight: '6px' }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    className="iv-btn iv-btn-sm"
                    onClick={() => setIsEditing(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  <h3 className="iv-location-heading">{selectedLocation.name}</h3>
                  <div className="iv-toolbar">
                    <button type="button" className="iv-btn" onClick={() => setIsAddingItem(true)}>Add item</button>
                    <button
                      type="button"
                      className="iv-btn"
                      onClick={() => {
                        setIsAddingLocation(true);
                        setNewLocationName('');
                      }}
                    >
                      Add sublocation
                    </button>
                    <button
                      type="button"
                      className="iv-btn"
                      onClick={() => {
                        setIsEditing(true);
                        setNewName(selectedLocation.name);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="iv-btn"
                      onClick={() => {
                        setMovingLocation(true);
                        setTargetLocationId('');
                      }}
                    >
                      Move location
                    </button>
                    <button
                      type="button"
                      className="iv-btn iv-btn-danger"
                      onClick={deleteSelectedLocation}
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}

              {isAddingLocation && selectedLocationId !== null && (
                <div className="iv-box-form">
                  <input
                    type="text"
                    value={newLocationName}
                    onChange={event => setNewLocationName(event.target.value)}
                    placeholder="Sublocation name"
                    className="iv-input"
                    style={{ width: '640px', marginBottom: '8px' }}
                  />
                  <div>
                    <button
                      type="button"
                      className="iv-btn iv-btn-primary iv-btn-sm"
                      onClick={() => addLocation(selectedLocation.id)}
                      style={{ marginRight: '6px' }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="iv-btn iv-btn-sm"
                      onClick={() => { setIsAddingLocation(false); setNewLocationName(''); }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {movingLocation && (
                <div className="iv-box-form">
                  <label className="iv-muted">
                    Move location and everything inside it to{' '}
                    <select
                      aria-label="Move location destination"
                      value={targetLocationId}
                      onChange={event => setTargetLocationId(event.target.value)}
                      className="iv-select"
                      style={{ marginRight: '6px' }}
                    >
                      <option value="">Select destination...</option>
                      <option value="root">Main</option>
                      {moveableLocations.map(({ location, depth }) => (
                        <option key={location.id} value={location.id}>
                          {`${'— '.repeat(depth)}${location.name}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="iv-btn iv-btn-primary iv-btn-sm"
                    onClick={moveSelectedLocation}
                    style={{ marginRight: '6px' }}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="iv-btn iv-btn-sm"
                    onClick={() => { setMovingLocation(false); setTargetLocationId(''); }}
                  >
                    Cancel
                  </button>
                </div>
              )}

              {isAddingItem && (
                <div className="iv-box-form">
                  <input
                    type="text"
                    value={newItemName}
                    onChange={event => setNewItemName(event.target.value)}
                    placeholder="Item name"
                    className="iv-input"
                    style={{ width: '640px', marginBottom: '8px' }}
                  />
                  <div>
                    <button
                      type="button"
                      className="iv-btn iv-btn-primary iv-btn-sm"
                      onClick={addItem}
                      style={{ marginRight: '6px' }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="iv-btn iv-btn-sm"
                      onClick={() => { setIsAddingItem(false); setNewItemName(''); }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {selectedLocation.children?.length > 0 && (
                <div style={{ marginBottom: '15px' }}>
                  <strong className="iv-muted">Sublocations:</strong>
                  <ul className="iv-sublist">
                    {selectedLocation.children.map(child => (
                      <li key={child.id}>
                        <button
                          type="button"
                          className="iv-btn iv-btn-sm"
                          onClick={() => setSelectedLocationId(child.id)}
                        >
                          {child.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedLocation.items?.length > 0 ? (
                <div>
                  <strong className="iv-muted">Items:</strong>
                  <table className="iv-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedLocation.items.map(item => (
                        <tr
                          key={item.id}
                          className={highlightedItemId === item.id ? 'is-highlighted' : ''}
                        >
                          <td>
                            {editingItemId === item.id ? (
                              <>
                                <input
                                  type="text"
                                  value={editedItemName}
                                  onChange={event => setEditedItemName(event.target.value)}
                                  className="iv-input"
                                  style={{ marginRight: '6px' }}
                                />
                                <button
                                  type="button"
                                  className="iv-btn iv-btn-primary iv-btn-sm"
                                  onClick={() => saveItemName(item.id)}
                                  style={{ marginRight: '6px' }}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="iv-btn iv-btn-sm"
                                  onClick={() => setEditingItemId(null)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <span className="iv-item-link">{item.name}</span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="iv-btn iv-btn-sm"
                              style={{ marginRight: '6px' }}
                              onClick={() => {
                                setEditingItemId(item.id);
                                setEditedItemName(item.name);
                              }}
                            >
                              Rename
                            </button>

                            {movingItemId === item.id ? (
                              <span style={{ marginRight: '6px' }}>
                                <select
                                  aria-label={`Move ${item.name} to location`}
                                  value={targetLocationId}
                                  onChange={event => setTargetLocationId(event.target.value)}
                                  className="iv-select"
                                  style={{ marginRight: '6px' }}
                                >
                                  <option value="">Select location...</option>
                                  {locations
                                    .filter(({ location }) => location.id !== selectedLocation.id)
                                    .map(({ location }) => (
                                      <option key={location.id} value={location.id}>{location.name}</option>
                                    ))}
                                </select>
                                <button
                                  type="button"
                                  className="iv-btn iv-btn-primary iv-btn-sm"
                                  onClick={() => moveItem(item)}
                                  style={{ marginRight: '4px' }}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  className="iv-btn iv-btn-sm"
                                  onClick={() => { setMovingItemId(null); setTargetLocationId(''); }}
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="iv-btn iv-btn-sm"
                                style={{ marginRight: '6px' }}
                                onClick={() => {
                                  setMovingItemId(item.id);
                                  setTargetLocationId('');
                                  setEditingItemId(null);
                                }}
                              >
                                Move
                              </button>
                            )}

                            <button
                              type="button"
                              className="iv-btn iv-btn-danger iv-btn-sm"
                              onClick={() => handleDeleteItem(item.id)}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="iv-empty-italic">No items inside this location yet.</p>
              )}
            </>
          ) : (
            <p className="iv-muted">Select a location from the sidebar or add a location to begin.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default InventoryView;