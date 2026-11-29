const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { initializeDatabase } = require('./database');

test('locations schema supports optional icons', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const columns = db.pragma('table_info(locations)');
    assert.ok(columns.some(column => column.name === 'icon'));

    db.prepare('INSERT INTO locations (name) VALUES (?)')
      .run('Garage');

    const location = db.prepare(
      'SELECT name, icon FROM locations WHERE id = 1'
    ).get();

    assert.equal(location.name, 'Garage');
    assert.equal(location.icon, null);
  } finally {
    db.close();
  }
});

test('items schema supports items with optional categories', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const locationId = db.prepare(
      'INSERT INTO locations (name) VALUES (?)'
    ).run('Garage').lastInsertRowid;

    const categoryId = db.prepare(
      'INSERT INTO categories (name) VALUES (?)'
    ).run('Tools').lastInsertRowid;

    const itemId = db.prepare(`
      INSERT INTO items (name, description, quantity, location_id, category_id)
      VALUES (?, ?, ?, ?, ?)
    `).run('Hammer', 'Claw hammer', 2, locationId, categoryId).lastInsertRowid;

    const item = db.prepare(
      'SELECT * FROM items WHERE id = ?'
    ).get(itemId);

    assert.equal(item.name, 'Hammer');
    assert.equal(item.description, 'Claw hammer');
    assert.equal(item.quantity, 2);
    assert.equal(item.location_id, locationId);
    assert.equal(item.category_id, categoryId);

    const uncategorizedId = db.prepare(`
      INSERT INTO items (name, location_id)
      VALUES (?, ?)
    `).run('Screwdriver', locationId).lastInsertRowid;

    const uncategorizedItem = db.prepare(
      'SELECT * FROM items WHERE id = ?'
    ).get(uncategorizedId);

    assert.equal(uncategorizedItem.category_id, null);
    assert.equal(uncategorizedItem.quantity, 1);
    assert.equal(uncategorizedItem.description, null);
  } finally {
    db.close();
  }
});

test('items require valid storage locations and categories', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const locationId = db.prepare(
      'INSERT INTO locations (name) VALUES (?)'
    ).run('Garage').lastInsertRowid;

    assert.throws(() => {
      db.prepare(`
        INSERT INTO items (name, location_id)
        VALUES (?, ?)
      `).run('Hammer', 999);
    }, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });

    assert.throws(() => {
      db.prepare(`
        INSERT INTO items (name, location_id, category_id)
        VALUES (?, ?, ?)
      `).run('Hammer', locationId, 999);
    }, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
  } finally {
    db.close();
  }
});

test('locations containing items cannot be deleted', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const locationId = db.prepare(
      'INSERT INTO locations (name) VALUES (?)'
    ).run('Garage').lastInsertRowid;

    db.prepare(`
      INSERT INTO items (name, location_id)
      VALUES (?, ?)
    `).run('Hammer', locationId);

    assert.throws(() => {
      db.prepare('DELETE FROM locations WHERE id = ?')
        .run(locationId);
    }, { code: 'SQLITE_CONSTRAINT_TRIGGER' });

    const location = db.prepare(
      'SELECT * FROM locations WHERE id = ?'
    ).get(locationId);

    assert.ok(location);
  } finally {
    db.close();
  }
});

test('deleting a category preserves its associated items', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const locationId = db.prepare(
      'INSERT INTO locations (name) VALUES (?)'
    ).run('Garage').lastInsertRowid;

    const categoryId = db.prepare(
      'INSERT INTO categories (name) VALUES (?)'
    ).run('Tools').lastInsertRowid;

    const itemId = db.prepare(`
      INSERT INTO items (name, location_id, category_id)
      VALUES (?, ?, ?)
    `).run('Hammer', locationId, categoryId).lastInsertRowid;

    db.prepare('DELETE FROM categories WHERE id = ?')
      .run(categoryId);

    const item = db.prepare(
      'SELECT * FROM items WHERE id = ?'
    ).get(itemId);

    assert.ok(item);
    assert.equal(item.category_id, null);
    assert.equal(item.location_id, locationId);
  } finally {
    db.close();
  }
});

test('items reject non-positive quantities', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const locationId = db.prepare(
      'INSERT INTO locations (name) VALUES (?)'
    ).run('Garage').lastInsertRowid;

    const insertItem = db.prepare(`
      INSERT INTO items (name, quantity, location_id)
      VALUES (?, ?, ?)
    `);

    assert.throws(() => {
      insertItem.run('Hammer', 0, locationId);
    }, { code: 'SQLITE_CONSTRAINT_CHECK' });

    assert.throws(() => {
      insertItem.run('Hammer', -1, locationId);
    }, { code: 'SQLITE_CONSTRAINT_CHECK' });
  } finally {
    db.close();
  }
});

test('inventory tables support valid user ownership', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const userId = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `).run('testuser', 'test@example.com', 'test-hash').lastInsertRowid;

    const locationId = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `).run('Garage', userId).lastInsertRowid;

    const categoryId = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `).run('Tools', userId).lastInsertRowid;

    const itemId = db.prepare(`
      INSERT INTO items (name, location_id, category_id, user_id)
      VALUES (?, ?, ?, ?)
    `).run('Hammer', locationId, categoryId, userId).lastInsertRowid;

    for (const [table, id] of [
      ['locations', locationId],
      ['categories', categoryId],
      ['items', itemId]
    ]) {
      const record = db.prepare(`
        SELECT user_id FROM ${table} WHERE id = ?
      `).get(id);

      assert.equal(record.user_id, userId);
    }
  } finally {
    db.close();
  }
});

test('inventory tables reject nonexistent user ownership', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const locationId = db.prepare(`
      INSERT INTO locations (name) VALUES (?)
    `).run('Garage').lastInsertRowid;

    assert.throws(() => {
      db.prepare(`
        INSERT INTO locations (name, user_id)
        VALUES (?, ?)
      `).run('Bedroom', 999);
    }, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });

    assert.throws(() => {
      db.prepare(`
        INSERT INTO categories (name, user_id)
        VALUES (?, ?)
      `).run('Tools', 999);
    }, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });

    assert.throws(() => {
      db.prepare(`
        INSERT INTO items (name, location_id, user_id)
        VALUES (?, ?, ?)
      `).run('Hammer', locationId, 999);
    }, { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
  } finally {
    db.close();
  }
});

test('ownership migration preserves legacy records and supports repeated initialization', () => {
  const db = new Database(':memory:');

  try {
    db.exec(`
      CREATE TABLE locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
        parent_id INTEGER REFERENCES locations(id) ON DELETE RESTRICT,
        icon TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 50),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
        description TEXT,
        quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity >= 1),
        location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      INSERT INTO locations (id, name) VALUES (1, 'Garage');
      INSERT INTO categories (id, name) VALUES (1, 'Tools');

      INSERT INTO items (id, name, location_id, category_id)
      VALUES (1, 'Hammer', 1, 1);
    `);

    initializeDatabase(db);
    initializeDatabase(db);

    for (const [table, name] of [
      ['locations', 'Garage'],
      ['categories', 'Tools'],
      ['items', 'Hammer']
    ]) {
      const columns = db.pragma(`table_info(${table})`);

      assert.equal(
        columns.filter(column => column.name === 'user_id').length,
        1
      );

      const record = db.prepare(`
        SELECT * FROM ${table} WHERE id = 1
      `).get();

      assert.equal(record.name, name);
      assert.equal(record.user_id, null);
    }

    const item = db.prepare(`
      SELECT * FROM items WHERE id = 1
    `).get();

    assert.equal(item.location_id, 1);
    assert.equal(item.category_id, 1);
    assert.equal(item.quantity, 1);
  } finally {
    db.close();
  }
});

test('locations reject parent locations with different owners', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const insertLocation = db.prepare(`
      INSERT INTO locations (name, parent_id, user_id)
      VALUES (?, ?, ?)
    `);

    const aliceLocationId = insertLocation.run(
      'Garage', null, aliceId
    ).lastInsertRowid;

    const bobLocationId = insertLocation.run(
      'Bedroom', null, bobId
    ).lastInsertRowid;

    const legacyLocationId = insertLocation.run(
      'Legacy Garage', null, null
    ).lastInsertRowid;

    const childId = insertLocation.run(
      'Shelf', aliceLocationId, aliceId
    ).lastInsertRowid;

    insertLocation.run('Legacy Shelf', legacyLocationId, null);

    const invalidRelationships = [
      [aliceLocationId, bobId],
      [legacyLocationId, aliceId],
      [aliceLocationId, null]
    ];

    for (const [parentId, userId] of invalidRelationships) {
      assert.throws(() => {
        insertLocation.run('Invalid Location', parentId, userId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Parent location ownership mismatch'
      });
    }

    const updateParent = db.prepare(`
      UPDATE locations
      SET parent_id = ?
      WHERE id = ?
    `);

    for (const parentId of [bobLocationId, legacyLocationId]) {
      assert.throws(() => {
        updateParent.run(parentId, childId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Parent location ownership mismatch'
      });
    }

    assert.throws(() => {
      updateParent.run(aliceLocationId, legacyLocationId);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Parent location ownership mismatch'
    });

    const child = db.prepare(`
      SELECT parent_id, user_id
      FROM locations
      WHERE id = ?
    `).get(childId);

    assert.deepEqual(child, {
      parent_id: aliceLocationId,
      user_id: aliceId
    });
  } finally {
    db.close();
  }
});

test('items reject locations and categories with different owners', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const insertLocation = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `);

    const aliceLocationId = insertLocation.run(
      'Garage', aliceId
    ).lastInsertRowid;

    const bobLocationId = insertLocation.run(
      'Bedroom', bobId
    ).lastInsertRowid;

    const legacyLocationId = insertLocation.run(
      'Legacy Garage', null
    ).lastInsertRowid;

    const insertCategory = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `);

    const aliceCategoryId = insertCategory.run(
      'Tools', aliceId
    ).lastInsertRowid;

    const bobCategoryId = insertCategory.run(
      'Accessories', bobId
    ).lastInsertRowid;

    const legacyCategoryId = insertCategory.run(
      'Legacy Tools', null
    ).lastInsertRowid;

    const insertItem = db.prepare(`
      INSERT INTO items (name, location_id, category_id, user_id)
      VALUES (?, ?, ?, ?)
    `);

    const itemId = insertItem.run(
      'Hammer', aliceLocationId, aliceCategoryId, aliceId
    ).lastInsertRowid;

    const legacyItemId = insertItem.run(
      'Legacy Hammer', legacyLocationId, legacyCategoryId, null
    ).lastInsertRowid;

    const invalidLocations = [
      [bobLocationId, aliceId],
      [legacyLocationId, aliceId],
      [aliceLocationId, null]
    ];

    for (const [locationId, userId] of invalidLocations) {
      assert.throws(() => {
        insertItem.run('Invalid Item', locationId, null, userId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Storage location ownership mismatch'
      });
    }

    const invalidCategories = [
      [aliceLocationId, bobCategoryId, aliceId],
      [aliceLocationId, legacyCategoryId, aliceId],
      [legacyLocationId, aliceCategoryId, null]
    ];

    for (const [locationId, categoryId, userId] of invalidCategories) {
      assert.throws(() => {
        insertItem.run('Invalid Item', locationId, categoryId, userId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Category ownership mismatch'
      });
    }

    const updateLocation = db.prepare(`
      UPDATE items
      SET location_id = ?
      WHERE id = ?
    `);

    for (const locationId of [bobLocationId, legacyLocationId]) {
      assert.throws(() => {
        updateLocation.run(locationId, itemId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Storage location ownership mismatch'
      });
    }

    assert.throws(() => {
      updateLocation.run(aliceLocationId, legacyItemId);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Storage location ownership mismatch'
    });

    const updateCategory = db.prepare(`
      UPDATE items
      SET category_id = ?
      WHERE id = ?
    `);

    for (const categoryId of [bobCategoryId, legacyCategoryId]) {
      assert.throws(() => {
        updateCategory.run(categoryId, itemId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Category ownership mismatch'
      });
    }

    assert.throws(() => {
      updateCategory.run(aliceCategoryId, legacyItemId);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Category ownership mismatch'
    });

    const item = db.prepare(`
      SELECT location_id, category_id, user_id
      FROM items
      WHERE id = ?
    `).get(itemId);

    assert.deepEqual(item, {
      location_id: aliceLocationId,
      category_id: aliceCategoryId,
      user_id: aliceId
    });

    updateCategory.run(null, itemId);

    assert.equal(
      db.prepare('SELECT category_id FROM items WHERE id = ?')
        .get(itemId).category_id,
      null
    );
  } finally {
    db.close();
  }
});

test('inventory ownership cannot be changed directly', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const locationId = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `).run('Garage', aliceId).lastInsertRowid;

    const categoryId = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `).run('Tools', aliceId).lastInsertRowid;

    const itemId = db.prepare(`
      INSERT INTO items (name, location_id, category_id, user_id)
      VALUES (?, ?, ?, ?)
    `).run(
      'Hammer', locationId, categoryId, aliceId
    ).lastInsertRowid;

    const legacyLocationId = db.prepare(`
      INSERT INTO locations (name)
      VALUES (?)
    `).run('Legacy Garage').lastInsertRowid;

    const legacyCategoryId = db.prepare(`
      INSERT INTO categories (name)
      VALUES (?)
    `).run('Legacy Tools').lastInsertRowid;

    const legacyItemId = db.prepare(`
      INSERT INTO items (name, location_id, category_id)
      VALUES (?, ?, ?)
    `).run(
      'Legacy Hammer', legacyLocationId, legacyCategoryId
    ).lastInsertRowid;

    for (const [table, id, legacyId] of [
      ['locations', locationId, legacyLocationId],
      ['categories', categoryId, legacyCategoryId],
      ['items', itemId, legacyItemId]
    ]) {
      const updateOwner = db.prepare(`
        UPDATE ${table}
        SET user_id = ?
        WHERE id = ?
      `);

      for (const userId of [bobId, null]) {
        assert.throws(() => {
          updateOwner.run(userId, id);
        }, {
          code: 'SQLITE_CONSTRAINT_TRIGGER',
          message: 'Inventory ownership cannot be changed'
        });
      }

      assert.throws(() => {
        updateOwner.run(aliceId, legacyId);
      }, {
        code: 'SQLITE_CONSTRAINT_TRIGGER',
        message: 'Inventory ownership cannot be changed'
      });

      updateOwner.run(aliceId, id);
      updateOwner.run(null, legacyId);

      const selectOwner = db.prepare(`
        SELECT user_id
        FROM ${table}
        WHERE id = ?
      `);

      assert.equal(selectOwner.get(id).user_id, aliceId);
      assert.equal(selectOwner.get(legacyId).user_id, null);
    }
  } finally {
    db.close();
  }
});

test('deleting an owned category preserves its associated items', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const userId = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `).run(
      'testuser', 'test@example.com', 'test-hash'
    ).lastInsertRowid;

    const locationId = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `).run('Garage', userId).lastInsertRowid;

    const categoryId = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `).run('Tools', userId).lastInsertRowid;

    const itemId = db.prepare(`
      INSERT INTO items (name, location_id, category_id, user_id)
      VALUES (?, ?, ?, ?)
    `).run(
      'Hammer', locationId, categoryId, userId
    ).lastInsertRowid;

    db.prepare('DELETE FROM categories WHERE id = ?')
      .run(categoryId);

    const item = db.prepare(`
      SELECT location_id, category_id, user_id
      FROM items
      WHERE id = ?
    `).get(itemId);

    assert.deepEqual(item, {
      location_id: locationId,
      category_id: null,
      user_id: userId
    });
  } finally {
    db.close();
  }
});

test('database initialization rejects existing parent ownership mismatches', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const parentId = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `).run('Garage', aliceId).lastInsertRowid;

    db.exec('DROP TRIGGER trg_locations_owner_insert');

    const childId = db.prepare(`
      INSERT INTO locations (name, parent_id, user_id)
      VALUES (?, ?, ?)
    `).run('Shelf', parentId, bobId).lastInsertRowid;

    assert.throws(() => {
      initializeDatabase(db);
    }, {
      message: `Parent location ownership mismatch for location ${childId}`
    });

    const child = db.prepare(`
      SELECT parent_id, user_id
      FROM locations
      WHERE id = ?
    `).get(childId);

    assert.deepEqual(child, {
      parent_id: parentId,
      user_id: bobId
    });
  } finally {
    db.close();
  }
});

test('database initialization rejects existing item location ownership mismatches', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const locationId = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `).run('Garage', aliceId).lastInsertRowid;

    db.exec('DROP TRIGGER trg_items_owner_insert');

    const itemId = db.prepare(`
      INSERT INTO items (name, location_id, user_id)
      VALUES (?, ?, ?)
    `).run('Hammer', locationId, bobId).lastInsertRowid;

    assert.throws(() => {
      initializeDatabase(db);
    }, {
      message: `Storage location ownership mismatch for item ${itemId}`
    });

    const item = db.prepare(`
      SELECT location_id, user_id
      FROM items
      WHERE id = ?
    `).get(itemId);

    assert.deepEqual(item, {
      location_id: locationId,
      user_id: bobId
    });
  } finally {
    db.close();
  }
});

test('database initialization rejects existing item category ownership mismatches', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const locationId = db.prepare(`
      INSERT INTO locations (name, user_id)
      VALUES (?, ?)
    `).run('Garage', aliceId).lastInsertRowid;

    const categoryId = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `).run('Tools', bobId).lastInsertRowid;

    db.exec('DROP TRIGGER trg_items_owner_insert');

    const itemId = db.prepare(`
      INSERT INTO items (name, location_id, category_id, user_id)
      VALUES (?, ?, ?, ?)
    `).run(
      'Hammer', locationId, categoryId, aliceId
    ).lastInsertRowid;

    assert.throws(() => {
      initializeDatabase(db);
    }, {
      message: `Category ownership mismatch for item ${itemId}`
    });

    const item = db.prepare(`
      SELECT location_id, category_id, user_id
      FROM items
      WHERE id = ?
    `).get(itemId);

    assert.deepEqual(item, {
      location_id: locationId,
      category_id: categoryId,
      user_id: aliceId
    });
  } finally {
    db.close();
  }
});

test('category names are unique within each user inventory', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const insertCategory = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `);

    insertCategory.run('Tools', aliceId);
    insertCategory.run('Tools', bobId);
    insertCategory.run('Electronics', aliceId);
    insertCategory.run('tools', aliceId);

    for (const userId of [aliceId, bobId]) {
      assert.throws(() => {
        insertCategory.run('Tools', userId);
      }, { code: 'SQLITE_CONSTRAINT_UNIQUE' });
    }

    const categories = db.prepare(`
      SELECT name, user_id
      FROM categories
      ORDER BY id
    `).all();

    assert.deepEqual(categories, [
      { name: 'Tools', user_id: aliceId },
      { name: 'Tools', user_id: bobId },
      { name: 'Electronics', user_id: aliceId },
      { name: 'tools', user_id: aliceId }
    ]);
  } finally {
    db.close();
  }
});

test('legacy category names remain unique independently of owned categories', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const userId = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `).run(
      'testuser', 'test@example.com', 'test-hash'
    ).lastInsertRowid;

    const insertCategory = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `);

    insertCategory.run('Tools', null);
    insertCategory.run('Tools', userId);
    insertCategory.run('Electronics', null);
    insertCategory.run('tools', null);

    assert.throws(() => {
      insertCategory.run('Tools', null);
    }, { code: 'SQLITE_CONSTRAINT_UNIQUE' });

    const categories = db.prepare(`
      SELECT name, user_id
      FROM categories
      ORDER BY id
    `).all();

    assert.deepEqual(categories, [
      { name: 'Tools', user_id: null },
      { name: 'Tools', user_id: userId },
      { name: 'Electronics', user_id: null },
      { name: 'tools', user_id: null }
    ]);
  } finally {
    db.close();
  }
});

test('category updates respect per-user and legacy name uniqueness', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `);

    const aliceId = insertUser.run(
      'alice', 'alice@example.com', 'test-hash'
    ).lastInsertRowid;

    const bobId = insertUser.run(
      'bob', 'bob@example.com', 'test-hash'
    ).lastInsertRowid;

    const insertCategory = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `);

    insertCategory.run('Tools', aliceId);

    const aliceCategoryId = insertCategory.run(
      'Electronics', aliceId
    ).lastInsertRowid;

    const bobCategoryId = insertCategory.run(
      'Accessories', bobId
    ).lastInsertRowid;

    insertCategory.run('Tools', null);

    const legacyCategoryId = insertCategory.run(
      'Books', null
    ).lastInsertRowid;

    const updateCategory = db.prepare(`
      UPDATE categories
      SET name = ?
      WHERE id = ?
    `);

    assert.throws(() => {
      updateCategory.run('Tools', aliceCategoryId);
    }, { code: 'SQLITE_CONSTRAINT_UNIQUE' });

    assert.throws(() => {
      updateCategory.run('Tools', legacyCategoryId);
    }, { code: 'SQLITE_CONSTRAINT_UNIQUE' });

    updateCategory.run('Tools', bobCategoryId);

    const selectName = db.prepare(`
      SELECT name
      FROM categories
      WHERE id = ?
    `);

    assert.equal(
      selectName.get(aliceCategoryId).name,
      'Electronics'
    );

    assert.equal(
      selectName.get(legacyCategoryId).name,
      'Books'
    );

    assert.equal(
      selectName.get(bobCategoryId).name,
      'Tools'
    );
  } finally {
    db.close();
  }
});

test('category migration preserves records, references, and autoincrement sequence', () => {
  const db = new Database(':memory:');

  try {
    db.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL COLLATE NOCASE UNIQUE
          CHECK(length(trim(username)) BETWEEN 3 AND 50),
        email TEXT NOT NULL COLLATE NOCASE UNIQUE
          CHECK(length(trim(email)) BETWEEN 3 AND 254),
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL
          CHECK(length(trim(name)) BETWEEN 1 AND 100),
        parent_id INTEGER
          REFERENCES locations(id) ON DELETE RESTRICT,
        icon TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        user_id INTEGER
          REFERENCES users(id) ON DELETE RESTRICT
      );

      CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE
          CHECK(length(trim(name)) BETWEEN 1 AND 50),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        user_id INTEGER
          REFERENCES users(id) ON DELETE RESTRICT
      );

      CREATE TABLE items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL
          CHECK(length(trim(name)) BETWEEN 1 AND 100),
        description TEXT,
        quantity INTEGER NOT NULL DEFAULT 1
          CHECK(quantity >= 1),
        location_id INTEGER NOT NULL
          REFERENCES locations(id) ON DELETE RESTRICT,
        category_id INTEGER
          REFERENCES categories(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        user_id INTEGER
          REFERENCES users(id) ON DELETE RESTRICT
      );

      INSERT INTO users (id, username, email, password_hash)
      VALUES
        (1, 'alice', 'alice@example.com', 'test-hash'),
        (2, 'bob', 'bob@example.com', 'test-hash');

      INSERT INTO locations (id, name, user_id)
      VALUES
        (1, 'Garage', 1),
        (2, 'Legacy Garage', NULL);

      INSERT INTO categories (id, name, created_at, user_id)
      VALUES
        (1, 'Tools', '2026-11-01 12:00:00', 1),
        (2, 'Legacy Tools', '2026-11-02 12:00:00', NULL),
        (100, 'Temporary', '2026-11-03 12:00:00', 1);

      DELETE FROM categories WHERE id = 100;

      INSERT INTO items (id, name, location_id, category_id, user_id)
      VALUES
        (1, 'Hammer', 1, 1, 1),
        (2, 'Legacy Hammer', 2, 2, NULL);
    `);

    const originalCategories = db.prepare(`
      SELECT * FROM categories ORDER BY id
    `).all();

    const originalItems = db.prepare(`
      SELECT * FROM items ORDER BY id
    `).all();

    initializeDatabase(db);
    initializeDatabase(db);

    assert.deepEqual(
      db.prepare('SELECT * FROM categories ORDER BY id').all(),
      originalCategories
    );

    assert.deepEqual(
      db.prepare('SELECT * FROM items ORDER BY id').all(),
      originalItems
    );

    assert.equal(
      db.pragma('foreign_keys', { simple: true }),
      1
    );

    assert.deepEqual(db.pragma('foreign_key_check'), []);

    const indexes = db.pragma('index_list(categories)');

    for (const name of [
      'idx_categories_user_id',
      'idx_categories_user_name',
      'idx_categories_legacy_name'
    ]) {
      assert.ok(indexes.some(index => index.name === name));
    }

    const newCategoryId = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `).run('Tools', 2).lastInsertRowid;

    assert.ok(newCategoryId > 100);

    assert.throws(() => {
      db.prepare(`
        UPDATE categories
        SET user_id = ?
        WHERE id = ?
      `).run(2, 1);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Inventory ownership cannot be changed'
    });

    assert.throws(() => {
      db.prepare(`
        UPDATE items
        SET category_id = ?
        WHERE id = ?
      `).run(newCategoryId, 1);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Category ownership mismatch'
    });

    db.prepare('DELETE FROM categories WHERE id = ?')
      .run(1);

    const item = db.prepare(`
      SELECT location_id, category_id, user_id
      FROM items
      WHERE id = 1
    `).get();

    assert.deepEqual(item, {
      location_id: 1,
      category_id: null,
      user_id: 1
    });

    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally {
    db.close();
  }
});

test('database initialization rolls back category migration on ownership validation failure', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    db.exec(`
      INSERT INTO users (id, username, email, password_hash)
      VALUES
        (1, 'alice', 'alice@example.com', 'test-hash'),
        (2, 'bob', 'bob@example.com', 'test-hash');

      INSERT INTO locations (id, name, user_id)
      VALUES (1, 'Garage', 1);

      INSERT INTO categories (id, name, user_id)
      VALUES (1, 'Tools', 2);

      CREATE UNIQUE INDEX idx_categories_global_name
      ON categories(name);

      DROP TRIGGER trg_items_owner_insert;

      INSERT INTO items (id, name, location_id, category_id, user_id)
      VALUES (1, 'Hammer', 1, 1, 1);
    `);

    const selectSchema = db.prepare(`
      SELECT type, name, tbl_name, sql
      FROM sqlite_schema
      ORDER BY type, name
    `);

    const originalSchema = selectSchema.all();

    const originalCategories = db.prepare(`
      SELECT * FROM categories ORDER BY id
    `).all();

    const originalItems = db.prepare(`
      SELECT * FROM items ORDER BY id
    `).all();

    const originalSequence = db.prepare(`
      SELECT * FROM sqlite_sequence ORDER BY name
    `).all();

    assert.throws(() => {
      initializeDatabase(db);
    }, {
      message: 'Category ownership mismatch for item 1'
    });

    assert.deepEqual(selectSchema.all(), originalSchema);

    assert.deepEqual(
      db.prepare('SELECT * FROM categories ORDER BY id').all(),
      originalCategories
    );

    assert.deepEqual(
      db.prepare('SELECT * FROM items ORDER BY id').all(),
      originalItems
    );

    assert.deepEqual(
      db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all(),
      originalSequence
    );

    assert.equal(db.inTransaction, false);

    assert.equal(
      db.pragma('foreign_keys', { simple: true }),
      1
    );
  } finally {
    db.close();
  }
});

test('database initialization rolls back on foreign-key violations', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    db.pragma('foreign_keys = OFF');

    db.exec(`
      INSERT INTO items (id, name, location_id)
      VALUES (1, 'Hammer', 999);
    `);

    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE UNIQUE INDEX idx_categories_global_name
      ON categories(name);
    `);

    const selectSchema = db.prepare(`
      SELECT type, name, tbl_name, sql
      FROM sqlite_schema
      ORDER BY type, name
    `);

    const originalSchema = selectSchema.all();

    const originalItems = db.prepare(`
      SELECT * FROM items ORDER BY id
    `).all();

    assert.throws(() => {
      initializeDatabase(db);
    }, {
      message: 'Foreign-key violations detected during database initialization'
    });

    assert.deepEqual(selectSchema.all(), originalSchema);

    assert.deepEqual(
      db.prepare('SELECT * FROM items ORDER BY id').all(),
      originalItems
    );

    assert.equal(db.inTransaction, false);

    assert.equal(
      db.pragma('foreign_keys', { simple: true }),
      1
    );

    assert.equal(db.pragma('foreign_key_check').length, 1);
  } finally {
    db.close();
  }
});

test('category migration preserves previously installed ownership protection', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    db.exec(`
      INSERT INTO users (id, username, email, password_hash)
      VALUES
        (1, 'alice', 'alice@example.com', 'test-hash'),
        (2, 'bob', 'bob@example.com', 'test-hash');

      INSERT INTO locations (id, name, user_id)
      VALUES (1, 'Garage', 1);

      INSERT INTO categories (id, name, user_id)
      VALUES (1, 'Tools', 1);

      INSERT INTO items (id, name, location_id, category_id, user_id)
      VALUES (1, 'Hammer', 1, 1, 1);

      CREATE UNIQUE INDEX idx_categories_global_name
      ON categories(name);
    `);

    const selectTriggers = db.prepare(`
      SELECT name, tbl_name, sql
      FROM sqlite_schema
      WHERE type = 'trigger'
      ORDER BY name
    `);

    const originalTriggers = selectTriggers.all();

    initializeDatabase(db);

    assert.deepEqual(selectTriggers.all(), originalTriggers);

    const indexes = db.pragma('index_list(categories)');

    assert.ok(
      !indexes.some(index => index.name === 'idx_categories_global_name')
    );

    const bobCategoryId = db.prepare(`
      INSERT INTO categories (name, user_id)
      VALUES (?, ?)
    `).run('Tools', 2).lastInsertRowid;

    assert.throws(() => {
      db.prepare(`
        INSERT INTO items (name, location_id, category_id, user_id)
        VALUES (?, ?, ?, ?)
      `).run('Invalid Item', 1, bobCategoryId, 1);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Category ownership mismatch'
    });

    assert.throws(() => {
      db.prepare(`
        UPDATE items
        SET category_id = ?
        WHERE id = 1
      `).run(bobCategoryId);
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Category ownership mismatch'
    });

    assert.throws(() => {
      db.prepare(`
        UPDATE categories
        SET user_id = 2
        WHERE id = 1
      `).run();
    }, {
      code: 'SQLITE_CONSTRAINT_TRIGGER',
      message: 'Inventory ownership cannot be changed'
    });

    assert.equal(
      db.prepare('SELECT category_id FROM items WHERE id = 1')
        .get().category_id,
      1
    );

    assert.deepEqual(db.pragma('foreign_key_check'), []);

    assert.equal(
      db.pragma('foreign_keys', { simple: true }),
      1
    );
  } finally {
    db.close();
  }
});

test('database initialization rejects an existing transaction', () => {
  const db = initializeDatabase(new Database(':memory:'));

  try {
    const transaction = db.transaction(() => {
      assert.throws(() => {
        initializeDatabase(db);
      }, {
        message: 'Database initialization requires an independent transaction'
      });

      assert.equal(db.inTransaction, true);

      assert.equal(
        db.pragma('foreign_keys', { simple: true }),
        1
      );
    });

    transaction();

    assert.equal(db.inTransaction, false);

    assert.equal(
      db.pragma('foreign_keys', { simple: true }),
      1
    );
  } finally {
    db.close();
  }
});
