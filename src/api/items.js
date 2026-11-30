import { request } from './request';

const BASE = '/api/items';

export async function fetchItems(locationId = null) {
  const url = locationId !== null
    ? `${BASE}?locationId=${encodeURIComponent(locationId)}`
    : BASE;

  return request(url);
}

export async function createItem(name, locationId, extra = {}) {
  return request(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, locationId, ...extra })
  });
}

export async function updateItem(id, changes) {
  return request(`${BASE}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes)
  });
}

export async function deleteItem(id) {
  return request(`${BASE}/${id}`, {
    method: 'DELETE'
  });
}

export async function searchItems(query, locationId = null) {
  const params = new URLSearchParams({ search: query });

  if (locationId !== null) {
    params.set('locationId', String(locationId));
  }

  return request(`${BASE}?${params.toString()}`);
}
