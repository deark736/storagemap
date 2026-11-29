import { request } from './request';

const BASE = '/api/locations';

export async function fetchLocations() {
  return request(BASE);
}

export async function createLocation(name, parentId = null) {
  return request(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentId })
  });
}

export async function updateLocation(id, changes) {
  return request(`${BASE}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes)
  });
}

export async function deleteLocation(id) {
  return request(`${BASE}/${id}`, {
    method: 'DELETE'
  });
}
