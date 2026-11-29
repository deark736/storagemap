
import { request } from './request';

const BASE = '/api/auth';

export async function register(username, email, password) {
  return request(`${BASE}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password })
  });
}

export async function login(identifier, password) {
  return request(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password })
  });
}

export async function getCurrentUser() {
  return request(`${BASE}/me`);
}

export async function logout() {
  return request(`${BASE}/logout`, {
    method: 'POST'
  });
}
