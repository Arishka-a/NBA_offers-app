const express = require('express');
const pool = require('../config/db');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { logChange, getChangedFields } = require('../services/audit');
const { buildFiltersWhere } = require('../utils/filters');

const router = express.Router();

// Whitelist of filterable fields for offers (key -> SQL column or virtual handler).
const ALLOWED_FILTER_FIELDS = {
  economic_id:                    { col: 'o.economic_id' },
  product_id:                     { col: 'o.product_id' },
  offer_name:                     { col: 'o.offer_name' },
  economic_offer:                 { col: 'o.economic_offer' },
  hardware_internet_id:           { col: 'o.hardware_internet_id' },
  hardware_internet_ownership_id: { col: 'o.hardware_internet_ownership_id' },
  hardware_tv_id:                 { col: 'o.hardware_tv_id' },
  hardware_tv_ownership_id:       { col: 'o.hardware_tv_ownership_id' },
  adv_action:                     { col: 'o.adv_action' },
  internet_tv_discount_abs:       { col: 'o.internet_tv_discount_abs' },
  internet_tv_discount_pct:       { col: 'o.internet_tv_discount_pct' },
  internet_tv_discount_period:    { col: 'o.internet_tv_discount_period' },
  hardware_internet_discount_pct: { col: 'o.hardware_internet_discount_pct' },
  hardware_tv_discount_pct:       { col: 'o.hardware_tv_discount_pct' },
  vas_names:                      { col: 'o.vas_names' },
  segment_name:                   { col: 'o.segment_name' },
  is_active:                      { col: 'o.is_active' },
  product_code:                   { col: 'p.code' },

  // Virtual fields backed by offer_channel_status:
  _has_active_channel: {
    virtual: (op) => {
      const exists = `EXISTS (SELECT 1 FROM offer_channel_status s WHERE s.offer_id = o.id AND s.is_active = TRUE)`;
      if (op === 'is_true')  return { sql: exists };
      if (op === 'is_false') return { sql: `NOT ${exists}` };
      return { sql: '' };
    },
  },
  _active_in_channel: {
    virtual: (op, value, p) => {
      if (!value) return { sql: '' };
      const inner = `EXISTS (SELECT 1 FROM offer_channel_status s WHERE s.offer_id = o.id AND s.channel_code = $${p.add(value)} AND s.is_active = TRUE)`;
      if (op === 'eq')  return { sql: inner };
      if (op === 'neq') return { sql: `NOT ${inner}` };
      return { sql: '' };
    },
  },
};

// GET /api/offers/_distinct?field=offer_name - distinct values for a column (autocomplete)
router.get('/_distinct', authMiddleware, async (req, res) => {
  try {
    const field = req.query.field;
    const meta = ALLOWED_FILTER_FIELDS[field];
    if (!meta || !meta.col) {
      return res.status(400).json({ error: 'Неизвестное поле' });
    }
    const col = meta.col;
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 200));
    const result = await pool.query(
      `SELECT DISTINCT ${col} AS v
         FROM offers o
         LEFT JOIN products p ON o.product_id = p.id
        WHERE ${col} IS NOT NULL AND ${col}::TEXT <> ''
        ORDER BY ${col}
        LIMIT $1`,
      [limit]
    );
    res.json({ values: result.rows.map(r => r.v) });
  } catch (err) {
    console.error('GET /offers/_distinct error:', err);
    res.status(500).json({ error: 'Ошибка получения значений', details: err.message });
  }
});

// GET /api/offers - list with joined data
router.get('/', authMiddleware, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const search = req.query.search || '';
    const product = req.query.product || '';
    const sort = req.query.sort || 'o.economic_id';
    const order = req.query.order === 'desc' ? 'DESC' : 'ASC';
    const logic = req.query.logic === 'OR' ? 'OR' : 'AND';

    const conditions = [];
    let params = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(o.economic_offer ILIKE $${params.length} OR o.offer_name ILIKE $${params.length} OR o.segment_name ILIKE $${params.length})`);
    }
    if (product) {
      params.push(product);
      conditions.push(`p.code = $${params.length}`);
    }

    const filterResult = buildFiltersWhere(req.query.filters, logic, ALLOWED_FILTER_FIELDS, params);
    if (filterResult.sql) {
      conditions.push(filterResult.sql);
      params = filterResult.params;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const countQ = `SELECT COUNT(*) FROM offers o LEFT JOIN products p ON o.product_id = p.id ${where}`;
    const dataQ = `
      SELECT o.*,
        p.code AS product_code, p.name AS product_name,
        hi.name AS hardware_internet_name,
        ht.name AS hardware_tv_name,
        oi.name AS ownership_internet_name,
        ot.name AS ownership_tv_name
      FROM offers o
      LEFT JOIN products p ON o.product_id = p.id
      LEFT JOIN hardware hi ON o.hardware_internet_id = hi.id
      LEFT JOIN hardware ht ON o.hardware_tv_id = ht.id
      LEFT JOIN ownership_types oi ON o.hardware_internet_ownership_id = oi.id
      LEFT JOIN ownership_types ot ON o.hardware_tv_ownership_id = ot.id
      ${where}
      ORDER BY ${sort} ${order}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const [countResult, dataResult] = await Promise.all([
      pool.query(countQ, params),
      pool.query(dataQ, params),
    ]);

    // Fetch channel statuses for these offers
    const offerIds = dataResult.rows.map(r => r.id);
    let channelMap = {};
    if (offerIds.length > 0) {
      const chResult = await pool.query(
        'SELECT offer_id, channel_code, is_active FROM offer_channel_status WHERE offer_id = ANY($1)',
        [offerIds]
      );
      for (const ch of chResult.rows) {
        if (!channelMap[ch.offer_id]) channelMap[ch.offer_id] = {};
        channelMap[ch.offer_id][ch.channel_code] = ch.is_active;
      }
    }

    const data = dataResult.rows.map(row => ({
      ...row,
      channels: channelMap[row.id] || {},
    }));

    res.json({
      data,
      pagination: {
        page, limit,
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(countResult.rows[0].count / limit),
      },
    });
  } catch (err) {
    console.error('GET offers error:', err);
    res.status(500).json({ error: 'Ошибка получения офферов', details: err.message });
  }
});

// GET /api/offers/:id
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT o.*,
        p.code AS product_code, p.name AS product_name,
        hi.name AS hardware_internet_name,
        ht.name AS hardware_tv_name
      FROM offers o
      LEFT JOIN products p ON o.product_id = p.id
      LEFT JOIN hardware hi ON o.hardware_internet_id = hi.id
      LEFT JOIN hardware ht ON o.hardware_tv_id = ht.id
      WHERE o.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Оффер не найден' });
    }

    const chResult = await pool.query(
      'SELECT channel_code, is_active FROM offer_channel_status WHERE offer_id = $1',
      [req.params.id]
    );
    const channels = {};
    for (const ch of chResult.rows) {
      channels[ch.channel_code] = ch.is_active;
    }

    res.json({ ...result.rows[0], channels });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка получения оффера' });
  }
});

// PUT /api/offers/:id - update offer + channels
router.put('/:id', authMiddleware, roleMiddleware('admin', 'editor'), async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const oldResult = await client.query('SELECT * FROM offers WHERE id = $1', [req.params.id]);
    if (oldResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Оффер не найден' });
    }
    const oldRecord = oldResult.rows[0];

    const { channels, ...offerData } = req.body;

    // Update offer fields
    if (Object.keys(offerData).length > 0) {
      const fields = Object.keys(offerData);
      const values = Object.values(offerData);
      const setClauses = fields.map((f, i) => `${f} = $${i + 1}`);
      values.push(req.params.id);
      await client.query(
        `UPDATE offers SET ${setClauses.join(', ')} WHERE id = $${values.length}`,
        values
      );
    }

    // Update channel statuses
    if (channels && typeof channels === 'object') {
      for (const [code, active] of Object.entries(channels)) {
        await client.query(
          `INSERT INTO offer_channel_status (offer_id, channel_code, is_active)
           VALUES ($1, $2, $3)
           ON CONFLICT (offer_id, channel_code) DO UPDATE SET is_active = $3`,
          [req.params.id, code, active]
        );
      }
    }

    await client.query('COMMIT');

    const newResult = await pool.query('SELECT * FROM offers WHERE id = $1', [req.params.id]);
    const changedFields = getChangedFields(oldRecord, newResult.rows[0]);

    await logChange({
      userId: req.user.id, username: req.user.username,
      tableName: 'offers', recordId: parseInt(req.params.id),
      action: 'UPDATE', oldValues: oldRecord, newValues: newResult.rows[0],
      changedFields, ipAddress: req.ip,
    });

    res.json(newResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('PUT offers error:', err);
    res.status(500).json({ error: 'Ошибка обновления оффера', details: err.message });
  } finally {
    client.release();
  }
});

// POST /api/offers
router.post('/', authMiddleware, roleMiddleware('admin', 'editor'), async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { channels, ...offerData } = req.body;

    const fields = Object.keys(offerData);
    const values = Object.values(offerData);
    const placeholders = fields.map((_, i) => `$${i + 1}`);
    const result = await client.query(
      `INSERT INTO offers (${fields.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
      values
    );
    const newOffer = result.rows[0];

    // Create channel statuses
    if (channels && typeof channels === 'object') {
      for (const [code, active] of Object.entries(channels)) {
        await client.query(
          'INSERT INTO offer_channel_status (offer_id, channel_code, is_active) VALUES ($1, $2, $3)',
          [newOffer.id, code, active]
        );
      }
    }

    await client.query('COMMIT');

    await logChange({
      userId: req.user.id, username: req.user.username,
      tableName: 'offers', recordId: newOffer.id,
      action: 'INSERT', oldValues: null, newValues: newOffer,
      changedFields: fields, ipAddress: req.ip,
    });

    res.status(201).json(newOffer);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST offers error:', err);
    res.status(500).json({ error: 'Ошибка создания оффера', details: err.message });
  } finally {
    client.release();
  }
});

// DELETE /api/offers/:id
router.delete('/:id', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const old = await pool.query('SELECT * FROM offers WHERE id = $1', [req.params.id]);
    if (old.rows.length === 0) return res.status(404).json({ error: 'Оффер не найден' });

    await pool.query('DELETE FROM offers WHERE id = $1', [req.params.id]);

    await logChange({
      userId: req.user.id, username: req.user.username,
      tableName: 'offers', recordId: parseInt(req.params.id),
      action: 'DELETE', oldValues: old.rows[0], newValues: null,
      ipAddress: req.ip,
    });

    res.json({ message: 'Оффер удалён' });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка удаления' });
  }
});

module.exports = router;
