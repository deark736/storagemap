import * as api from '../api/locations';
import * as itemsApi from '../api/items';
import React, { useState } from 'react';
import ItemSearchBar from './ItemSearchBar';
import LocationFilter from './LocationFilter';
import '../InventoryView.css';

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

function flattenLocations(locations, depth = 0, path = []) {
  return locations.flatMap(location => {
    const currentPath = [...path, location];

    return [
      { location, depth, path: currentPath },
      ...flattenLocations(location.children || [], depth + 1, currentPath)
    ];
  });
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
  const [newItemQuantity, setNewItemQuantity] = useState('1');
  const [newItemDescription, setNewItemDescription] = useState('');
  const [editingItemId, setEditingItemId] = useState(null);
  const [editedItemName, setEditedItemName] = useState('');
  const [editedItemQuantity, setEditedItemQuantity] = useState('1');
  const [editedItemDescription, setEditedItemDescription] = useState('');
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
      setHighlightedItemId(null);
      await refreshLocations();
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function addItem() {
    const name = newItemName.trim();
    const quantity = Number(newItemQuantity);
    const description = newItemDescription.trim() || null;

    if (!name || selectedLocationId === null) return;

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      setActionError('Quantity must be a positive integer');
      return;
    }

    try {
      await itemsApi.createItem(name, Number(selectedLocationId), { quantity, description });
      await refreshLocations();
      setNewItemName('');
      setNewItemQuantity('1');
      setNewItemDescription('');
      setIsAddingItem(false);
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function saveItemDetails(itemId) {
    const name = editedItemName.trim();
    const quantity = Number(editedItemQuantity);
    const description = editedItemDescription.trim() || null;

    if (!name) return;

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      setActionError('Quantity must be a positive integer');
      return;
    }

    try {
      await itemsApi.updateItem(Number(itemId), { name, quantity, description });
      await refreshLocations();
      setEditingItemId(null);
      setEditedItemName('');
      setEditedItemQuantity('1');
      setEditedItemDescription('');
      setActionError('');
    } catch (e) {
      setActionError(e.message);
    }
  }

  async function handleDeleteItem(item) {
    if (!window.confirm(`Delete "${item.name}"?`)) return;

    try {
      await itemsApi.deleteItem(Number(item.id));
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
            setHighlightedItemId(null);
            setIsEditing(false);
            setIsAddingItem(false);
            setIsAddingLocation(false);
            setMovingLocation(false);
            setMovingItemId(null);
          }}
          aria-current={selectedLocationId === location.id ? 'location' : undefined}
          className="inventory-location-button"
          style={{ '--location-depth': depth }}
        >
          {location.name}
        </button>
        {renderLocationTree(location.children || [], depth + 1)}
      </React.Fragment>
    ));
  }

  return (
    <div className="inventory-view">
      <div className="inventory-header">
        <h2>Your Inventory</h2>
        <p>Organize your belongings and find what you need.</p>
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
      {actionError && (
        <p className="inventory-error" role="alert">{actionError}</p>
      )}
      <div className="inventory-layout">
        <div className="inventory-sidebar">
          <h3 className="inventory-sidebar-heading">All Locations</h3>
          <button
            type="button"
            className="inventory-button inventory-button-secondary inventory-sidebar-toggle"
            onClick={() => {
              setShowAllItems(current => !current);
              setHighlightedItemId(null);
            }}
          >
            {showAllItems ? 'Show locations' : 'Display all items'}
          </button>
          {inventory.length === 0 ? (
            <p className="inventory-empty-message inventory-empty-message-small">No locations created yet.</p>
          ) : renderLocationTree(inventory)}
          {isAddingLocation && selectedLocationId === null ? (
            <div className="inventory-form inventory-sidebar-form">
              <label htmlFor="new-root-location-name">Location name</label>
              <input
                id="new-root-location-name"
                type="text"
                className="inventory-input"
                value={newLocationName}
                onChange={event => setNewLocationName(event.target.value)}
                placeholder="Location name"
              />
              <div className="inventory-form-actions">
                <button
                  type="button"
                  className="inventory-button inventory-button-primary"
                  onClick={() => addLocation(null)}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="inventory-button inventory-button-neutral"
                  onClick={() => {
                    setIsAddingLocation(false);
                    setNewLocationName('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="inventory-button inventory-button-primary inventory-sidebar-add"
              onClick={() => {
                setSelectedLocationId(null);
                setHighlightedItemId(null);
                setIsAddingLocation(true);
              }}
            >
              Add Location
            </button>
          )}
        </div>
        <div className="inventory-panel">
          {showAllItems ? (
            <section aria-label="All items">
              <h3 className="inventory-panel-heading">All Items</h3>
              <LocationFilter
                locations={locations}
                value={filterLocationId}
                onChange={setFilterLocationId}
              />
              {filteredItems.length > 0 ? (
                <ol className="inventory-item-list inventory-all-items-list">
                  {filteredItems.map(({ item, location, path }) => (
                    <li key={item.id} className="inventory-item-card">
                      <div className="inventory-item-heading">
                        <button
                          type="button"
                          className="inventory-item-name inventory-item-link"
                          onClick={() => {
                            setSelectedLocationId(location.id);
                            setShowAllItems(false);
                            setHighlightedItemId(item.id);
                          }}
                        >
                          {item.name}
                        </button>
                        <span className="inventory-item-quantity">×{item.quantity ?? 1}</span>
                      </div>
                      {item.description?.trim() && (
                        <span className="inventory-item-description">
                          {item.description}
                        </span>
                      )}
                      <span className="inventory-item-path">
                        {path.map(part => part.name).join(' > ')}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="inventory-empty-message inventory-empty-message-italic">No items match the selected location.</p>
              )}
            </section>
          ) : selectedLocation ? (
            <>
              <p className="inventory-breadcrumbs">
                {selectedPath.map((location, index) => (
                  <React.Fragment key={location.id}>
                    {index > 0 && ' > '}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLocationId(location.id);
                        setHighlightedItemId(null);
                      }}
                      className="inventory-breadcrumb-button"
                    >
                      {location.name}
                    </button>
                  </React.Fragment>
                ))}
              </p>
              {isEditing ? (
                <div className="inventory-form">
                  <label htmlFor="rename-location-name">New name</label>
                  <input
                    id="rename-location-name"
                    type="text"
                    className="inventory-input"
                    value={newName}
                    onChange={event => setNewName(event.target.value)}
                    placeholder="New name"
                  />
                  <div className="inventory-form-actions">
                    <button
                      type="button"
                      className="inventory-button inventory-button-primary"
                      onClick={saveLocationName}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-neutral"
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h3 className="inventory-panel-heading">{selectedLocation.name}</h3>
                  <div className="inventory-actions">
                    <button
                      type="button"
                      className="inventory-button inventory-button-primary"
                      onClick={() => setIsAddingItem(true)}
                    >
                      Add item
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-secondary"
                      onClick={() => {
                        setIsAddingLocation(true);
                        setNewLocationName('');
                      }}
                    >
                      Add sublocation
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-neutral"
                      onClick={() => {
                        setIsEditing(true);
                        setNewName(selectedLocation.name);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-neutral"
                      onClick={() => {
                        setMovingLocation(true);
                        setTargetLocationId('');
                      }}
                    >
                      Move location
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-danger"
                      onClick={deleteSelectedLocation}
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}

              {isAddingLocation && selectedLocationId !== null && (
                <div className="inventory-form">
                  <label htmlFor="new-sublocation-name">Sublocation name</label>
                  <input
                    id="new-sublocation-name"
                    type="text"
                    className="inventory-input"
                    value={newLocationName}
                    onChange={event => setNewLocationName(event.target.value)}
                    placeholder="Sublocation name"
                  />
                  <div className="inventory-form-actions">
                    <button
                      type="button"
                      className="inventory-button inventory-button-primary"
                      onClick={() => addLocation(selectedLocation.id)}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-neutral"
                      onClick={() => {
                        setIsAddingLocation(false);
                        setNewLocationName('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {movingLocation && (
                <div className="inventory-form">
                  <label htmlFor="move-location-destination">
                    Move location and everything inside it to
                  </label>
                  <select
                    id="move-location-destination"
                    className="inventory-input"
                    aria-label="Move location destination"
                    value={targetLocationId}
                    onChange={event => setTargetLocationId(event.target.value)}
                  >
                    <option value="">Select destination...</option>
                    <option value="root">Main</option>
                    {moveableLocations.map(({ location, depth }) => (
                      <option key={location.id} value={location.id}>
                        {`${'— '.repeat(depth)}${location.name}`}
                      </option>
                    ))}
                  </select>
                  <div className="inventory-form-actions">
                    <button
                      type="button"
                      className="inventory-button inventory-button-primary"
                      onClick={moveSelectedLocation}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-neutral"
                      onClick={() => {
                        setMovingLocation(false);
                        setTargetLocationId('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {isAddingItem && (
                <div className="inventory-form">
                  <label htmlFor="new-item-name">Item name</label>
                  <input
                    id="new-item-name"
                    type="text"
                    className="inventory-input"
                    value={newItemName}
                    onChange={event => setNewItemName(event.target.value)}
                    placeholder="Item name"
                  />
                  <label htmlFor="new-item-quantity">Quantity</label>
                  <input
                    id="new-item-quantity"
                    type="number"
                    className="inventory-input"
                    min="1"
                    step="1"
                    value={newItemQuantity}
                    onChange={event => setNewItemQuantity(event.target.value)}
                  />
                  <label htmlFor="new-item-description">Description (optional)</label>
                  <textarea
                    id="new-item-description"
                    className="inventory-input"
                    rows={3}
                    value={newItemDescription}
                    onChange={event => setNewItemDescription(event.target.value)}
                  />
                  <div className="inventory-form-actions">
                    <button
                      type="button"
                      className="inventory-button inventory-button-primary"
                      onClick={addItem}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="inventory-button inventory-button-neutral"
                      onClick={() => {
                        setIsAddingItem(false);
                        setNewItemName('');
                        setNewItemQuantity('1');
                        setNewItemDescription('');
                        setActionError('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {selectedLocation.children?.length > 0 && (
                <div className="inventory-sublocations">
                  <h4 className="inventory-section-heading">Sublocations</h4>
                  <ul className="inventory-sublocation-list">
                    {selectedLocation.children.map(child => (
                      <li key={child.id}>
                        <button
                          type="button"
                          className="inventory-sublocation-button"
                          onClick={() => {
                            setSelectedLocationId(child.id);
                            setHighlightedItemId(null);
                          }}
                        >
                          <svg
                            className="inventory-sublocation-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                          </svg>
                          <span className="inventory-sublocation-name">{child.name}</span>
                          <svg
                            className="inventory-sublocation-chevron"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="m9 18 6-6-6-6" />
                          </svg>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedLocation.items?.length > 0 ? (
                <div>
                  <h4 className="inventory-section-heading">Items</h4>
                  <ul className="inventory-item-list">
                    {selectedLocation.items.map(item => (
                      <li
                        key={item.id}
                        className={`inventory-item-card${highlightedItemId === item.id ? ' inventory-item-card-highlighted' : ''}`}
                      >
                        {editingItemId === item.id ? (
                          <div className="inventory-form inventory-item-form">
                            <label htmlFor={`edit-item-name-${item.id}`}>Item name</label>
                            <input
                              id={`edit-item-name-${item.id}`}
                              type="text"
                              className="inventory-input"
                              value={editedItemName}
                              onChange={event => setEditedItemName(event.target.value)}
                            />
                            <label htmlFor={`edit-item-quantity-${item.id}`}>Quantity</label>
                            <input
                              id={`edit-item-quantity-${item.id}`}
                              type="number"
                              className="inventory-input"
                              min="1"
                              step="1"
                              value={editedItemQuantity}
                              onChange={event => setEditedItemQuantity(event.target.value)}
                            />
                            <label htmlFor={`edit-item-description-${item.id}`}>Description (optional)</label>
                            <textarea
                              id={`edit-item-description-${item.id}`}
                              className="inventory-input"
                              rows={3}
                              value={editedItemDescription}
                              onChange={event => setEditedItemDescription(event.target.value)}
                            />
                            <div className="inventory-form-actions">
                              <button
                                type="button"
                                className="inventory-button inventory-button-primary"
                                onClick={() => saveItemDetails(item.id)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="inventory-button inventory-button-neutral"
                                onClick={() => {
                                  setEditingItemId(null);
                                  setEditedItemName('');
                                  setEditedItemQuantity('1');
                                  setEditedItemDescription('');
                                  setActionError('');
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="inventory-item-heading">
                              <span className="inventory-item-name">{item.name}</span>
                              <span className="inventory-item-quantity">×{item.quantity ?? 1}</span>
                            </div>
                            {item.description?.trim() && (
                              <span className="inventory-item-description">
                                {item.description}
                              </span>
                            )}
                            <div className="inventory-item-actions">
                              <button
                                type="button"
                                className="inventory-button inventory-button-neutral inventory-button-small"
                                onClick={() => {
                                  setEditingItemId(item.id);
                                  setEditedItemName(item.name);
                                  setEditedItemQuantity(String(item.quantity ?? 1));
                                  setEditedItemDescription(item.description ?? '');
                                  setMovingItemId(null);
                                  setTargetLocationId('');
                                  setActionError('');
                                }}
                              >
                                Edit
                              </button>
                              {movingItemId !== item.id && (
                                <button
                                  type="button"
                                  className="inventory-button inventory-button-neutral inventory-button-small"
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
                                className="inventory-button inventory-button-danger inventory-button-small"
                                onClick={() => handleDeleteItem(item)}
                              >
                                Delete
                              </button>
                            </div>
                            {movingItemId === item.id && (
                              <div className="inventory-form inventory-item-move-form">
                                <label htmlFor={`move-item-destination-${item.id}`}>
                                  Move item to
                                </label>
                                <select
                                  id={`move-item-destination-${item.id}`}
                                  className="inventory-input"
                                  aria-label={`Move ${item.name} to location`}
                                  value={targetLocationId}
                                  onChange={event => setTargetLocationId(event.target.value)}
                                >
                                  <option value="">Select location...</option>
                                  {locations
                                    .filter(({ location }) => location.id !== selectedLocation.id)
                                    .map(({ location, path }) => (
                                      <option key={location.id} value={location.id}>
                                        {path.map(entry => entry.name).join(' > ')}
                                      </option>
                                    ))}
                                </select>
                                <div className="inventory-form-actions">
                                  <button
                                    type="button"
                                    className="inventory-button inventory-button-primary"
                                    onClick={() => moveItem(item)}
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    className="inventory-button inventory-button-neutral"
                                    onClick={() => {
                                      setMovingItemId(null);
                                      setTargetLocationId('');
                                    }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="inventory-empty-message inventory-empty-message-italic">No items inside this location yet.</p>
              )}
            </>
          ) : (
            <p className="inventory-empty-message">Select a location from the sidebar or add a location to begin.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default InventoryView;
