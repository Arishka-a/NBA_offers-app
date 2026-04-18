const express = require('express');
const pool = require('../config/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

router.get('/products', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM products ORDER BY code');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Ошибка' });
  }
});

router.get('/ownership-types', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM ownership_types ORDER BY id');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Ошибка' });
  }
});

router.get('/hardware-list', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query('SELECT id, name FROM hardware ORDER BY name');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Ошибка' });
  }
});

router.get('/channels', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM channels ORDER BY code');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Ошибка' });
  }
});

module.exports = router;
