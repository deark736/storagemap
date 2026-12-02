const Database = require('better-sqlite3');
const path = require('path');

function initializeSchema(db) {
  // Users: registered StorageMap accounts
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE
        CHECK(length(trim(username)) BETWEEN 3 AND 50),
      email TEXT NOT NULL COLLATE NOCASE UNIQUE
        CHECK(length(trim(email)) BETWEEN 3 AND 254),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Sessions: authenticated user sessions
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY NOT NULL,
      user_id INTEGER NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id
    ON sessions(user_id);

    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
    ON sessions(expires_at);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
      parent_id INTEGER REFERENCES locations(id) ON DELETE RESTRICT,
      icon TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_locations_parent_id
    ON locations(parent_id);
  `);

  // Add the icon column to databases created before this change.
  const columns = db.pragma('table_info(locations)');

  if (!columns.some(column => column.name === 'icon')) {
    db.exec('ALTER TABLE locations ADD COLUMN icon TEXT');
  }

  // Categories: optional labels to group items by type
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL
        CHECK(length(trim(name)) BETWEEN 1 AND 50),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      user_id INTEGER
        REFERENCES users(id) ON DELETE RESTRICT
    );
  `);

  // Items: each item is stored in exactly one location
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
      description TEXT,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity >= 1),
      location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
      category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_items_location_id ON items(location_id);
    CREATE INDEX IF NOT EXISTS idx_items_category_id ON items(category_id);
    CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);
  `);

  // Add user ownership to existing and newly created inventory tables.
  for (const table of ['locations', 'categories', 'items']) {
    const columns = db.pragma(`table_info(${table})`);

    if (!columns.some(column => column.name === 'user_id')) {
      db.exec(`
        ALTER TABLE ${table}
        ADD COLUMN user_id INTEGER
        REFERENCES users(id) ON DELETE RESTRICT
      `);
    }

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_${table}_user_id
      ON ${table}(user_id)
    `);
  }

  // Replace global category-name uniqueness with per-user uniqueness.
  const hasGlobalCategoryUniqueness = db
    .pragma('index_list(categories)')
    .some(index => {
      if (!index.unique || index.partial) {
        return false;
      }

      const columns = db
        .prepare('SELECT name FROM pragma_index_info(?)')
        .all(index.name);

      return columns.length === 1 && columns[0].name === 'name';
    });

  if (hasGlobalCategoryUniqueness) {
    const previousSequence = db.prepare(`
      SELECT seq
      FROM sqlite_sequence
      WHERE name = 'categories'
    `).get();

    db.exec(`
      DROP TRIGGER IF EXISTS trg_items_owner_insert;
      DROP TRIGGER IF EXISTS trg_items_owner_update;

      CREATE TABLE categories_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL
          CHECK(length(trim(name)) BETWEEN 1 AND 50),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        user_id INTEGER
          REFERENCES users(id) ON DELETE RESTRICT
      );

      INSERT INTO categories_new (id, name, created_at, user_id)
      SELECT id, name, created_at, user_id
      FROM categories;

      DROP TABLE categories;

      ALTER TABLE categories_new RENAME TO categories;

      CREATE INDEX idx_categories_user_id
      ON categories(user_id);
    `);

    if (previousSequence) {
      db.prepare(`
        INSERT INTO sqlite_sequence (name, seq)
        SELECT 'categories', ?
        WHERE NOT EXISTS (
          SELECT 1
          FROM sqlite_sequence
          WHERE name = 'categories'
        )
      `).run(previousSequence.seq);

      db.prepare(`
        UPDATE sqlite_sequence
        SET seq = MAX(seq, ?)
        WHERE name = 'categories'
      `).run(previousSequence.seq);
    }
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_user_name
    ON categories(user_id, name)
    WHERE user_id IS NOT NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_legacy_name
    ON categories(name)
    WHERE user_id IS NULL;
  `);

  // Prevent relationships between inventory records with different owners.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_locations_owner_insert
    BEFORE INSERT ON locations
    WHEN EXISTS (
      SELECT 1
      FROM locations
      WHERE id = NEW.parent_id
        AND user_id IS NOT NEW.user_id
    )
    BEGIN
      SELECT RAISE(ABORT, 'Parent location ownership mismatch');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_locations_owner_update
    BEFORE UPDATE OF parent_id ON locations
    WHEN EXISTS (
      SELECT 1
      FROM locations
      WHERE id = NEW.parent_id
        AND user_id IS NOT NEW.user_id
    )
    BEGIN
      SELECT RAISE(ABORT, 'Parent location ownership mismatch');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_items_owner_insert
    BEFORE INSERT ON items
    WHEN NEW.user_id IS NULL OR EXISTS (
      SELECT 1 FROM users WHERE id = NEW.user_id
    )
    BEGIN
      SELECT RAISE(ABORT, 'Storage location ownership mismatch')
      WHERE EXISTS (
        SELECT 1
        FROM locations
        WHERE id = NEW.location_id
          AND user_id IS NOT NEW.user_id
      );

      SELECT RAISE(ABORT, 'Category ownership mismatch')
      WHERE EXISTS (
        SELECT 1
        FROM categories
        WHERE id = NEW.category_id
          AND user_id IS NOT NEW.user_id
      );
    END;

    CREATE TRIGGER IF NOT EXISTS trg_items_owner_update
    BEFORE UPDATE OF location_id, category_id ON items
    BEGIN
      SELECT RAISE(ABORT, 'Storage location ownership mismatch')
      WHERE EXISTS (
        SELECT 1
        FROM locations
        WHERE id = NEW.location_id
          AND user_id IS NOT NEW.user_id
      );

      SELECT RAISE(ABORT, 'Category ownership mismatch')
      WHERE EXISTS (
        SELECT 1
        FROM categories
        WHERE id = NEW.category_id
          AND user_id IS NOT NEW.user_id
      );
    END;
  `);

  for (const table of ['locations', 'categories', 'items']) {
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_${table}_owner_immutable
      BEFORE UPDATE OF user_id ON ${table}
      WHEN NEW.user_id IS NOT OLD.user_id
      BEGIN
        SELECT RAISE(ABORT, 'Inventory ownership cannot be changed');
      END;
    `);
  }

  // Validate ownership relationships in existing inventory records.
  const invalidParent = db.prepare(`
    SELECT child.id
    FROM locations AS child
    JOIN locations AS parent ON parent.id = child.parent_id
    WHERE child.user_id IS NOT parent.user_id
    LIMIT 1
  `).get();

  if (invalidParent) {
    throw new Error(
      `Parent location ownership mismatch for location ${invalidParent.id}`
    );
  }

  const invalidLocation = db.prepare(`
    SELECT items.id
    FROM items
    JOIN locations ON locations.id = items.location_id
    WHERE items.user_id IS NOT locations.user_id
    LIMIT 1
  `).get();

  if (invalidLocation) {
    throw new Error(
      `Storage location ownership mismatch for item ${invalidLocation.id}`
    );
  }

  const invalidCategory = db.prepare(`
    SELECT items.id
    FROM items
    JOIN categories ON categories.id = items.category_id
    WHERE items.user_id IS NOT categories.user_id
    LIMIT 1
  `).get();

  if (invalidCategory) {
    throw new Error(
      `Category ownership mismatch for item ${invalidCategory.id}`
    );
  }

  const violations = db.pragma('foreign_key_check');

  if (violations.length > 0) {
    throw new Error(
      'Foreign-key violations detected during database initialization'
    );
  }
}

function initializeDatabase(db) {
  if (db.inTransaction) {
    throw new Error(
      'Database initialization requires an independent transaction'
    );
  }

  db.pragma('foreign_keys = OFF');

  try {
    const initialize = db.transaction(() => {
      initializeSchema(db);
    });

    initialize.immediate();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  return db;
}

function resolveDatabasePath() {
  const configuredPath = process.env.DATABASE_PATH;

  if (process.env.NODE_ENV === 'production') {
    if (!configuredPath || !configuredPath.trim()) {
      throw new Error('DATABASE_PATH is required in production');
    }

    if (!path.isAbsolute(configuredPath)) {
      throw new Error('DATABASE_PATH must be absolute in production');
    }

    if (process.env.RAILWAY_ENVIRONMENT_ID) {
      const volumePath = process.env.RAILWAY_VOLUME_MOUNT_PATH;

      if (!volumePath || !path.isAbsolute(volumePath)) {
        throw new Error('A Railway persistent volume is required');
      }

      const expectedPath = path.join(volumePath, 'storagemap.db');

      if (path.resolve(configuredPath) !== path.resolve(expectedPath)) {
        throw new Error('DATABASE_PATH must point to storagemap.db on the Railway volume');
      }
    }
  }

  return configuredPath || path.join(__dirname, 'storagemap.db');
}

const dbPath = resolveDatabasePath();
const db = initializeDatabase(new Database(dbPath));

module.exports = db;
module.exports.initializeDatabase = initializeDatabase;
