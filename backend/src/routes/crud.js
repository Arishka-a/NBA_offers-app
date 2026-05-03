const express = require('express');
const pool = require('../config/db');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { logChange, getChangedFields } = require('../services/audit');
const { buildFiltersWhere } = require('../utils/filters');

// Cache: tableName -> { columns: { colName: { col, dataType, ordinal } }, list: [...] }
const tableMetaCache = {};

async function getTableMeta(tableName) {
  if (tableMetaCache[tableName]) return tableMetaCache[tableName];
  const result = await pool.query(
    `SELECT column_name, data_type, ordinal_position
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position`,
    [tableName]
  );
  const columns = {};
  const list = [];
  for (const row of result.rows) {
    const meta = { col: row.column_name, dataType: row.data_type, ordinal: row.ordinal_position };
    columns[row.column_name] = meta;
    list.push({ key: row.column_name, type: pgTypeToFilterType(row.data_type) });
  }
  tableMetaCache[tableName] = { columns, list };
  return tableMetaCache[tableName];
}

function pgTypeToFilterType(pgType) {
  if (!pgType) return 'string';
  const t = pgType.toLowerCase();
  if (t === 'boolean') return 'boolean';
  if (t.includes('int') || t === 'numeric' || t === 'real' || t === 'double precision' || t === 'smallint') return 'number';
  return 'string';
}

/**
 * Create a CRUD router for a given table
 * @param {string} tableName
 * @param {object} opts - { columns, searchColumns, defaultSort, readOnly }
 */
function createCrudRouter(tableName, opts = {}) {
  const router = express.Router();
  const {
    columns = ['*'],
    searchColumns = [],
    defaultSort = 'id',
    readOnly = false,
    idColumn = 'id',
  } = opts;

  const selectCols = columns[0] === '*' ? '*' : columns.join(', ');

  // GET /_meta - list of columns with inferred filter types (used by FilterBuilder UI)
  router.get('/_meta', authMiddleware, async (req, res) => {
    try {
      const meta = await getTableMeta(tableName);
      res.json({ table: tableName, fields: meta.list });
    } catch (err) {
      console.error(`GET ${tableName}/_meta error:`, err);
      res.status(500).json({ error: 'Ошибка получения метаданных', details: err.message });
    }
  });

  // GET /_distinct?field=col - distinct non-empty values for a column (autocomplete suggestions)
  router.get('/_distinct', authMiddleware, async (req, res) => {
    try {
      const meta = await getTableMeta(tableName);
      const field = req.query.field;
      if (!field || !meta.columns[field]) {
        return res.status(400).json({ error: 'Неизвестное поле' });
      }
      const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 200));
      const result = await pool.query(
        `SELECT DISTINCT ${field} AS v FROM ${tableName}
         WHERE ${field} IS NOT NULL AND ${field}::TEXT <> ''
         ORDER BY ${field} LIMIT $1`,
        [limit]
      );
      res.json({ values: result.rows.map(r => r.v) });
    } catch (err) {
      console.error(`GET ${tableName}/_distinct error:`, err);
      res.status(500).json({ error: 'Ошибка получения значений', details: err.message });
    }
  });

  // GET / - list with pagination, search, sorting, dynamic filters
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50));
      const offset = (page - 1) * limit;
      const order = req.query.order === 'desc' ? 'DESC' : 'ASC';
      const search = req.query.search || '';
      const logic = req.query.logic === 'OR' ? 'OR' : 'AND';

      const meta = await getTableMeta(tableName);
      const allowedCols = meta.columns;

      // Validate sort column against whitelist; fall back to default.
      const sortRaw = req.query.sort || defaultSort;
      const sort = allowedCols[sortRaw] ? sortRaw : (allowedCols[defaultSort] ? defaultSort : 'id');

      let params = [];
      const conditions = [];

      if (search && searchColumns.length > 0) {
        const searchConditions = searchColumns.map((col) => {
          params.push(`%${search}%`);
          return `${col}::TEXT ILIKE $${params.length}`;
        });
        conditions.push(`(${searchConditions.join(' OR ')})`);
      }

      // Build allowed-fields map for filters parser from real table columns.
      const allowedFields = {};
      for (const [colName, info] of Object.entries(allowedCols)) {
        allowedFields[colName] = { col: info.col };
      }

      const filterResult = buildFiltersWhere(req.query.filters, logic, allowedFields, params);
      if (filterResult.sql) {
        conditions.push(filterResult.sql);
        params = filterResult.params;
      }

      // Legacy field=value filters (validated against whitelist).
      const reservedKeys = new Set(['page', 'limit', 'sort', 'order', 'search', 'filters', 'logic']);
      for (const key of Object.keys(req.query)) {
        if (reservedKeys.has(key)) continue;
        if (!allowedCols[key]) continue;
        params.push(req.query[key]);
        conditions.push(`${key} = $${params.length}`);
      }

      const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

      const countQuery = `SELECT COUNT(*) FROM ${tableName} ${whereClause}`;
      const dataQuery = `SELECT ${selectCols} FROM ${tableName} ${whereClause} ORDER BY ${sort} ${order} LIMIT ${limit} OFFSET ${offset}`;

      const [countResult, dataResult] = await Promise.all([
        pool.query(countQuery, params),
        pool.query(dataQuery, params),
      ]);

      res.json({
        data: dataResult.rows,
        pagination: {
          page,
          limit,
          total: parseInt(countResult.rows[0].count),
          totalPages: Math.ceil(countResult.rows[0].count / limit),
        },
      });
    } catch (err) {
      console.error(`GET ${tableName} error:`, err);
      res.status(500).json({ error: 'Ошибка получения данных', details: err.message });
    }
  });

  // GET /:id - get single record
  router.get('/:id', authMiddleware, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT ${selectCols} FROM ${tableName} WHERE ${idColumn} = $1`,
        [req.params.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Запись не найдена' });
      }
      res.json(result.rows[0]);
    } catch (err) {
      res.status(500).json({ error: 'Ошибка получения данных' });
    }
  });

  if (!readOnly) {
    // POST / - create
    router.post('/', authMiddleware, roleMiddleware('admin', 'editor'), async (req, res) => {
      try {
        const fields = Object.keys(req.body);
        const values = Object.values(req.body);
        if (fields.length === 0) {
          return res.status(400).json({ error: 'Нет данных для создания' });
        }
        const placeholders = fields.map((_, i) => `$${i + 1}`);
        const query = `INSERT INTO ${tableName} (${fields.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`;
        const result = await pool.query(query, values);
        const newRecord = result.rows[0];

        await logChange({
          userId: req.user.id,
          username: req.user.username,
          tableName,
          recordId: newRecord[idColumn],
          action: 'INSERT',
          oldValues: null,
          newValues: newRecord,
          changedFields: fields,
          ipAddress: req.ip,
        });

        res.status(201).json(newRecord);
      } catch (err) {
        console.error(`POST ${tableName} error:`, err);
        res.status(500).json({ error: 'Ошибка создания записи', details: err.message });
      }
    });

    // PUT /:id - update
    router.put('/:id', authMiddleware, roleMiddleware('admin', 'editor'), async (req, res) => {
      try {
        // Get old record
        const oldResult = await pool.query(
          `SELECT * FROM ${tableName} WHERE ${idColumn} = $1`,
          [req.params.id]
        );
        if (oldResult.rows.length === 0) {
          return res.status(404).json({ error: 'Запись не найдена' });
        }
        const oldRecord = oldResult.rows[0];

        const fields = Object.keys(req.body);
        const values = Object.values(req.body);
        if (fields.length === 0) {
          return res.status(400).json({ error: 'Нет данных для обновления' });
        }

        const setClauses = fields.map((f, i) => `${f} = $${i + 1}`);
        values.push(req.params.id);
        const query = `UPDATE ${tableName} SET ${setClauses.join(', ')} WHERE ${idColumn} = $${values.length} RETURNING *`;
        const result = await pool.query(query, values);
        const newRecord = result.rows[0];

        const changedFields = getChangedFields(oldRecord, newRecord);
        await logChange({
          userId: req.user.id,
          username: req.user.username,
          tableName,
          recordId: newRecord[idColumn],
          action: 'UPDATE',
          oldValues: oldRecord,
          newValues: newRecord,
          changedFields,
          ipAddress: req.ip,
        });

        res.json(newRecord);
      } catch (err) {
        console.error(`PUT ${tableName} error:`, err);
        res.status(500).json({ error: 'Ошибка обновления записи', details: err.message });
      }
    });

    // DELETE /:id - delete
    router.delete('/:id', authMiddleware, roleMiddleware('admin'), async (req, res) => {
      try {
        const oldResult = await pool.query(
          `SELECT * FROM ${tableName} WHERE ${idColumn} = $1`,
          [req.params.id]
        );
        if (oldResult.rows.length === 0) {
          return res.status(404).json({ error: 'Запись не найдена' });
        }

        await pool.query(`DELETE FROM ${tableName} WHERE ${idColumn} = $1`, [req.params.id]);

        await logChange({
          userId: req.user.id,
          username: req.user.username,
          tableName,
          recordId: parseInt(req.params.id),
          action: 'DELETE',
          oldValues: oldResult.rows[0],
          newValues: null,
          changedFields: null,
          ipAddress: req.ip,
        });

        res.json({ message: 'Запись удалена' });
      } catch (err) {
        console.error(`DELETE ${tableName} error:`, err);
        res.status(500).json({ error: 'Ошибка удаления записи', details: err.message });
      }
    });
  }

  return router;
}

module.exports = createCrudRouter;
