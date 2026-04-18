const express = require('express');
const pool = require('../config/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

router.get('/', authMiddleware, async (req, res) => {
  try {
    const [
      offersCount,
      activeByChannel,
      byProduct,
      hardwareCount,
      vasCount,
      recentChanges,
      restrictionsCount,
    ] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM offers'),
      pool.query(`
        SELECT channel_code, COUNT(*) FILTER (WHERE is_active = true) AS active_count,
               COUNT(*) AS total_count
        FROM offer_channel_status
        GROUP BY channel_code ORDER BY channel_code
      `),
      pool.query(`
        SELECT p.code, p.name, COUNT(o.id) AS count
        FROM offers o LEFT JOIN products p ON o.product_id = p.id
        GROUP BY p.code, p.name ORDER BY count DESC
      `),
      pool.query('SELECT COUNT(*) FROM hardware'),
      pool.query('SELECT COUNT(*) FROM vas_offers'),
      pool.query(`
        SELECT table_name, action, username, created_at, record_id
        FROM audit_log ORDER BY created_at DESC LIMIT 10
      `),
      pool.query('SELECT COUNT(*) FROM offer_restrictions'),
    ]);

    res.json({
      total_offers: parseInt(offersCount.rows[0].count),
      total_hardware: parseInt(hardwareCount.rows[0].count),
      total_vas: parseInt(vasCount.rows[0].count),
      total_restrictions: parseInt(restrictionsCount.rows[0].count),
      active_by_channel: activeByChannel.rows,
      by_product: byProduct.rows,
      recent_changes: recentChanges.rows,
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ error: 'Ошибка получения статистики' });
  }
});

module.exports = router;
