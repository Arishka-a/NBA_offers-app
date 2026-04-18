const express = require('express');
const pool = require('../config/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

router.get('/', authMiddleware, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 30));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    if (req.query.table_name) {
      params.push(req.query.table_name);
      conditions.push(`table_name = $${params.length}`);
    }
    if (req.query.username) {
      params.push(`%${req.query.username}%`);
      conditions.push(`username ILIKE $${params.length}`);
    }
    if (req.query.action) {
      params.push(req.query.action);
      conditions.push(`action = $${params.length}`);
    }
    if (req.query.date_from) {
      params.push(req.query.date_from);
      conditions.push(`created_at >= $${params.length}`);
    }
    if (req.query.date_to) {
      params.push(req.query.date_to);
      conditions.push(`created_at <= $${params.length}`);
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const [countResult, dataResult] = await Promise.all([
      pool.query(`SELECT COUNT(*) FROM audit_log ${where}`, params),
      pool.query(`SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`, params),
    ]);

    res.json({
      data: dataResult.rows,
      pagination: {
        page, limit,
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(countResult.rows[0].count / limit),
      },
    });
  } catch (err) {
    console.error('Audit log error:', err);
    res.status(500).json({ error: 'Ошибка получения логов' });
  }
});

module.exports = router;
