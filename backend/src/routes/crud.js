const express = require('express');
const pool = require('../config/db');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { logChange, getChangedFields } = require('../services/audit');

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

  // GET / - list with pagination, search, sorting
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50));
      const offset = (page - 1) * limit;
      const sort = req.query.sort || defaultSort;
      const order = req.query.order === 'desc' ? 'DESC' : 'ASC';
      const search = req.query.search || '';

      let whereClause = '';
      const params = [];

      // Filters from query params (field=value)
      const filterKeys = Object.keys(req.query).filter(
        k => !['page', 'limit', 'sort', 'order', 'search'].includes(k)
      );
      const conditions = [];

      if (search && searchColumns.length > 0) {
        const searchConditions = searchColumns.map((col, i) => {
          params.push(`%${search}%`);
          return `${col}::TEXT ILIKE $${params.length}`;
        });
        conditions.push(`(${searchConditions.join(' OR ')})`);
      }

      for (const key of filterKeys) {
        params.push(req.query[key]);
        conditions.push(`${key} = $${params.length}`);
      }

      if (conditions.length > 0) {
        whereClause = 'WHERE ' + conditions.join(' AND ');
      }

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
