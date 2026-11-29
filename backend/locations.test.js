const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const createLocationRouter = require('./locations');
const express = require('express');
const { initializeDatabase } = require('./database');
const createItemRouter = require('./items');
const { createSession } = require('./sessions');

function createTestUser(db, username = 'testuser') {
  const userId = db.prepare(`
    INSERT INTO users (username, email, password_hash)
    VALUES (?, ?, ?)
  `).run(
    username,
    `${username}@example.com`,
    'test-hash'
  ).lastInsertRowid;

  const token = createSession(db, userId);

  return {
    id: userId,
    cookie: `storagemap_session=${token}`
  };
}

// In-memory SQLite makes tests independent of the project's actual data.
test('location API creates and retrieves nested locations', async () => {
  const db = initializeDatabase(new Database(':memory:'));
  const user = createTestUser(db);
  const app = express();
  app.use(express.json());
  app.use('/api/locations', createLocationRouter(db));
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/locations`;
    const headers = {
      'Content-Type': 'application/json',
      Cookie: user.cookie
    };

    const post = (data) => fetch(base, {
      method: 'POST',
      headers,
      body: JSON.stringify(data)
    });
    const roomResponse = await post({ name: 'Garage' });
    assert.equal(roomResponse.status, 201);
    const room = await roomResponse.json();
    assert.equal(room.parentId, null);
    const shelfResponse = await post({ name: 'Shelf', parentId: room.id });
    assert.equal(shelfResponse.status, 201);
    const shelf = await shelfResponse.json();
    assert.equal(shelf.parentId, room.id);
    const all = await (await fetch(base, { headers })).json();
    assert.equal(all.length, 2);
    assert.deepEqual(await (await fetch(`${base}/${shelf.id}`, { headers })).json(), shelf);
    assert.equal((await post({ name: 'Drawer', parentId: 99999 })).status, 404);
    assert.equal((await post({ name: ' ' })).status, 400);
    assert.equal((await fetch(`${base}/99999`, { headers })).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('location API edits and deletes locations safely', async () => {
  const db = initializeDatabase(new Database(':memory:'));
  const user = createTestUser(db);

  const app = express();
  app.use(express.json());
  app.use('/api/locations', createLocationRouter(db));

  const server = app.listen(0);

  try {
    const base =
      `http://127.0.0.1:${server.address().port}/api/locations`;

    const request = (path, method, body) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Cookie: user.cookie
        },
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

    const garage = await (
      await request('/', 'POST', { name: 'Garage' })
    ).json();

    const shelf = await (
      await request('/', 'POST', {
        name: 'Shelf',
        parentId: garage.id
      })
    ).json();

    const renamed = await request(
      `/${shelf.id}`,
      'PATCH',
      { name: 'Upper Shelf' }
    );

    assert.equal(renamed.status, 200);
    assert.equal((await renamed.json()).name, 'Upper Shelf');

    const cycle = await request(
      `/${garage.id}`,
      'PATCH',
      { parentId: shelf.id }
    );

    assert.equal(cycle.status, 400);

    const restricted = await request(
      `/${garage.id}`,
      'DELETE'
    );

    assert.equal(restricted.status, 409);

    const deletedChild = await request(
      `/${shelf.id}`,
      'DELETE'
    );

    assert.equal(deletedChild.status, 204);

    const deletedParent = await request(
      `/${garage.id}`,
      'DELETE'
    );

    assert.equal(deletedParent.status, 204);

    assert.equal(
      (await request(`/${garage.id}`, 'GET')).status,
      404
    );
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('location API protects locations containing items', async () => {
  const db = initializeDatabase(new Database(':memory:'));
  const user = createTestUser(db);

  const app = express();
  app.use(express.json());
  app.use('/api/locations', createLocationRouter(db));
  app.use('/api/items', createItemRouter(db));

  const server = app.listen(0);

  try {
    const base =
      `http://127.0.0.1:${server.address().port}/api`;

    const request = (path, method = 'GET', body) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Cookie: user.cookie
        },
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

    const locationResponse = await request(
      '/locations',
      'POST',
      { name: 'Garage' }
    );

    assert.equal(locationResponse.status, 201);

    const garage = await locationResponse.json();

    const itemResponse = await request(
      '/items',
      'POST',
      {
        name: 'Hammer',
        locationId: garage.id
      }
    );

    assert.equal(itemResponse.status, 201);

    const hammer = await itemResponse.json();

    const restricted = await request(
      `/locations/${garage.id}`,
      'DELETE'
    );

    assert.equal(restricted.status, 409);

    assert.equal(
      (await restricted.json()).error,
      'Location contains child locations or items'
    );

    const existingLocation = await request(
      `/locations/${garage.id}`
    );

    assert.equal(existingLocation.status, 200);
    assert.deepEqual(await existingLocation.json(), garage);

    const existingItem = await request(
      `/items/${hammer.id}`
    );

    assert.equal(existingItem.status, 200);
    assert.deepEqual(await existingItem.json(), hammer);

    const deletedItem = await request(
      `/items/${hammer.id}`,
      'DELETE'
    );

    assert.equal(deletedItem.status, 204);

    const deletedLocation = await request(
      `/locations/${garage.id}`,
      'DELETE'
    );

    assert.equal(deletedLocation.status, 204);

    assert.equal(
      (await request(`/locations/${garage.id}`)).status,
      404
    );

    assert.equal(
      (await request(`/items/${hammer.id}`)).status,
      404
    );
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('location API rejects unauthenticated requests', async () => {
  const db = initializeDatabase(new Database(':memory:'));

  const app = express();
  app.use(express.json());
  app.use('/api/locations', createLocationRouter(db));

  const server = app.listen(0);

  try {
    const base =
      `http://127.0.0.1:${server.address().port}/api/locations`;

    const request = (path, method = 'GET', body) =>
      fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

    assert.equal((await request('')).status, 401);
    assert.equal((await request('/1')).status, 401);

    assert.equal(
      (await request('', 'POST', { name: 'Garage' })).status,
      401
    );

    assert.equal(
      (await request('/1', 'PATCH', { name: 'Bedroom' })).status,
      401
    );

    assert.equal(
      (await request('/1', 'DELETE')).status,
      401
    );

    const invalidSession = await fetch(base, {
      headers: {
        Cookie: `storagemap_session=${'0'.repeat(64)}`
      }
    });

    assert.equal(invalidSession.status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('location API isolates locations between users', async () => {
  const db = initializeDatabase(new Database(':memory:'));
  const alice = createTestUser(db, 'alice');
  const bob = createTestUser(db, 'bob');

  const app = express();
  app.use(express.json());
  app.use('/api/locations', createLocationRouter(db));

  const server = app.listen(0);

  try {
    const base =
      `http://127.0.0.1:${server.address().port}/api/locations`;

    const request = (user, path, method = 'GET', body) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Cookie: user.cookie
        },
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

    const aliceResponse = await request(
      alice, '', 'POST', { name: 'Garage' }
    );

    assert.equal(aliceResponse.status, 201);
    const garage = await aliceResponse.json();

    const bobResponse = await request(
      bob, '', 'POST', {
        name: 'Bedroom',
        user_id: alice.id
      }
    );

    assert.equal(bobResponse.status, 201);
    const bedroom = await bobResponse.json();

    assert.deepEqual(
      await (await request(alice, '')).json(),
      [garage]
    );

    assert.deepEqual(
      await (await request(bob, '')).json(),
      [bedroom]
    );

    assert.equal(
      (await request(bob, `/${garage.id}`)).status,
      404
    );

    assert.equal(
      (await request(bob, `/${garage.id}`, 'PATCH', {
        name: 'Renamed Garage'
      })).status,
      404
    );

    assert.equal(
      (await request(bob, `/${garage.id}`, 'DELETE')).status,
      404
    );

    assert.equal(
      (await request(bob, '', 'POST', {
        name: 'Shelf',
        parentId: garage.id
      })).status,
      404
    );

    assert.equal(
      (await request(bob, `/${bedroom.id}`, 'PATCH', {
        parentId: garage.id
      })).status,
      404
    );

    assert.deepEqual(
      await (await request(alice, `/${garage.id}`)).json(),
      garage
    );

    assert.deepEqual(
      await (await request(bob, `/${bedroom.id}`)).json(),
      bedroom
    );

    const owners = db.prepare(`
      SELECT id, user_id
      FROM locations
      ORDER BY id
    `).all();

    assert.deepEqual(owners, [
      { id: garage.id, user_id: alice.id },
      { id: bedroom.id, user_id: bob.id }
    ]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('location API protects unassigned legacy locations', async () => {
  const db = initializeDatabase(new Database(':memory:'));
  const user = createTestUser(db);

  const legacyId = db.prepare(`
    INSERT INTO locations (name)
    VALUES (?)
  `).run('Legacy Garage').lastInsertRowid;

  const app = express();
  app.use(express.json());
  app.use('/api/locations', createLocationRouter(db));

  const server = app.listen(0);

  try {
    const base =
      `http://127.0.0.1:${server.address().port}/api/locations`;

    const request = (path, method = 'GET', body) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Cookie: user.cookie
        },
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

    assert.deepEqual(
      await (await request('')).json(),
      []
    );

    assert.equal(
      (await request(`/${legacyId}`)).status,
      404
    );

    assert.equal(
      (await request(`/${legacyId}`, 'PATCH', {
        name: 'Renamed Garage'
      })).status,
      404
    );

    assert.equal(
      (await request(`/${legacyId}`, 'DELETE')).status,
      404
    );

    assert.equal(
      (await request('', 'POST', {
        name: 'Shelf',
        parentId: legacyId
      })).status,
      404
    );

    const legacy = db.prepare(`
      SELECT name, user_id
      FROM locations
      WHERE id = ?
    `).get(legacyId);

    assert.deepEqual(legacy, {
      name: 'Legacy Garage',
      user_id: null
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});
