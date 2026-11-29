const express = require('express');
const requireAuth = require('./requireAuth');

function createItemRouter(db) {
  const router = express.Router();

  router.use(requireAuth(db));

  const fields = `
    id,
    name,
    description,
    quantity,
    location_id AS locationId,
    category_id AS categoryId,
    created_at AS createdAt
  `;

  const select = db.prepare(`
    SELECT ${fields}
    FROM items
    WHERE id = ? AND user_id = ?
  `);

  const selectLocation = db.prepare(
    'SELECT id FROM locations WHERE id = ? AND user_id = ?'
  );

  const selectCategory = db.prepare(
    'SELECT id FROM categories WHERE id = ? AND user_id = ?'
  );

  router.get('/', (req, res) => {
    const { locationId, search } = req.query;
    const conditions = ['user_id = ?'];
    const params = [req.user.id];

    if (locationId !== undefined) {
      const id = Number(locationId);

      if (
        typeof locationId !== 'string' ||
        !Number.isSafeInteger(id) ||
        id < 1
      ) {
        return res.status(400).json({
          error: 'Invalid locationId'
        });
      }

      if (!selectLocation.get(id, req.user.id)) {
        return res.status(404).json({
          error: 'Location not found'
        });
      }

      conditions.push(`location_id IN (
        WITH RECURSIVE location_branch(id) AS (
          SELECT ?
          UNION ALL
          SELECT locations.id
          FROM locations
          JOIN location_branch ON locations.parent_id = location_branch.id
          WHERE locations.user_id = ?
        )
        SELECT id FROM location_branch
      )`);
      params.push(id, req.user.id);
    }

    if (search !== undefined) {
      if (typeof search !== 'string') {
        return res.status(400).json({
          error: 'Invalid search'
        });
      }

      const query = search.trim();

      if (query) {
        conditions.push('instr(lower(name), lower(?)) > 0');
        params.push(query);
      }
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const items = db.prepare(`
      SELECT ${fields}
      FROM items
      ${whereClause}
      ORDER BY id
    `).all(...params);

    res.json(items);
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({
        error: 'Invalid item ID'
      });
    }

    const item = select.get(id, req.user.id);

    if (!item) {
      return res.status(404).json({
        error: 'Item not found'
      });
    }

    res.json(item);
  });

  router.post('/', (req, res) => {
    const body = req.body;

    if (!body || typeof body !== 'object' ||
        Array.isArray(body)) {
      return res.status(400).json({
        error: 'Invalid request body'
      });
    }

    const {
      name,
      description = null,
      quantity = 1,
      locationId,
      categoryId = null
    } = body;

    const allowedFields = [
      'name',
      'description',
      'quantity',
      'locationId',
      'categoryId'
    ];

    if (Object.keys(body).some(
      key => !allowedFields.includes(key)
    )) {
      return res.status(400).json({
        error: 'Invalid item fields'
      });
    }

    if (typeof name !== 'string' ||
        !name.trim() ||
        name.trim().length > 100) {
      return res.status(400).json({
        error: 'Name must be 1–100 characters'
      });
    }

    if (description !== null &&
        typeof description !== 'string') {
      return res.status(400).json({
        error: 'Description must be a string or null'
      });
    }

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      return res.status(400).json({
        error: 'Quantity must be a positive integer'
      });
    }

    if (!Number.isSafeInteger(locationId) || locationId < 1) {
      return res.status(400).json({
        error: 'Invalid locationId'
      });
    }

    if (!selectLocation.get(locationId, req.user.id)) {
      return res.status(404).json({
        error: 'Location not found'
      });
    }

    if (categoryId !== null) {
      if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
        return res.status(400).json({
          error: 'Invalid categoryId'
        });
      }

      if (!selectCategory.get(categoryId, req.user.id)) {
        return res.status(404).json({
          error: 'Category not found'
        });
      }
    }

    const result = db.prepare(`
      INSERT INTO items (
        name,
        description,
        quantity,
        location_id,
        category_id,
        user_id
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      name.trim(),
      description,
      quantity,
      locationId,
      categoryId,
      req.user.id
    );

    res.status(201)
      .location(`/api/items/${result.lastInsertRowid}`)
      .json(select.get(result.lastInsertRowid, req.user.id));
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({
        error: 'Invalid item ID'
      });
    }

    const item = select.get(id, req.user.id);

    if (!item) {
      return res.status(404).json({
        error: 'Item not found'
      });
    }

    const body = req.body;

    if (!body || typeof body !== 'object' ||
        Array.isArray(body)) {
      return res.status(400).json({
        error: 'Invalid request body'
      });
    }

    const allowedFields = [
      'name',
      'description',
      'quantity',
      'categoryId',
      'locationId'
    ];

    const keys = Object.keys(body);

    if (!keys.length ||
        keys.some(key => !allowedFields.includes(key))) {
      return res.status(400).json({
        error: 'Invalid update fields'
      });
    }

    let {
      name,
      description,
      quantity,
      categoryId,
      locationId
    } = item;

    if (Object.hasOwn(body, 'name')) {
      if (typeof body.name !== 'string' ||
          !body.name.trim() ||
          body.name.trim().length > 100) {
        return res.status(400).json({
          error: 'Name must be 1–100 characters'
        });
      }

      name = body.name.trim();
    }

    if (Object.hasOwn(body, 'description')) {
      if (body.description !== null &&
          typeof body.description !== 'string') {
        return res.status(400).json({
          error: 'Description must be a string or null'
        });
      }

      description = body.description;
    }

    if (Object.hasOwn(body, 'quantity')) {
      if (!Number.isSafeInteger(body.quantity) ||
          body.quantity < 1) {
        return res.status(400).json({
          error: 'Quantity must be a positive integer'
        });
      }

      quantity = body.quantity;
    }

    if (Object.hasOwn(body, 'categoryId')) {
      categoryId = body.categoryId;

      if (categoryId !== null) {
        if (!Number.isSafeInteger(categoryId) ||
            categoryId < 1) {
          return res.status(400).json({
            error: 'Invalid categoryId'
          });
        }

        if (!selectCategory.get(categoryId, req.user.id)) {
          return res.status(404).json({
            error: 'Category not found'
          });
        }
      }
    }

    if (Object.hasOwn(body, 'locationId')) {
      locationId = body.locationId;

      if (!Number.isSafeInteger(locationId) || locationId < 1) {
        return res.status(400).json({
          error: 'Invalid locationId'
        });
      }

      if (!selectLocation.get(locationId, req.user.id)) {
        return res.status(404).json({
          error: 'Location not found'
        });
      }
    }

    db.prepare(`
      UPDATE items
      SET name = ?,
          description = ?,
          quantity = ?,
          category_id = ?,
          location_id = ?
      WHERE id = ? AND user_id = ?
    `).run(
      name,
      description,
      quantity,
      categoryId,
      locationId,
      id,
      req.user.id
    );

    res.json(select.get(id, req.user.id));
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({
        error: 'Invalid item ID'
      });
    }

    const item = select.get(id, req.user.id);

    if (!item) {
      return res.status(404).json({
        error: 'Item not found'
      });
    }

    db.prepare(
      'DELETE FROM items WHERE id = ? AND user_id = ?'
    ).run(id, req.user.id);

    res.status(204).end();
  });

  return router;
}

module.exports = createItemRouter;
