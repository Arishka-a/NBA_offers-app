const pool = require('../config/db');

async function logChange({ userId, username, tableName, recordId, action, oldValues, newValues, changedFields, ipAddress }) {
  try {
    await pool.query(
      `INSERT INTO audit_log (user_id, username, table_name, record_id, action, old_values, new_values, changed_fields, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        userId || null,
        username || 'system',
        tableName,
        recordId || null,
        action,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        changedFields || null,
        ipAddress || null,
      ]
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

function getChangedFields(oldObj, newObj) {
  const changed = [];
  const allKeys = new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})]);
  for (const key of allKeys) {
    if (JSON.stringify(oldObj?.[key]) !== JSON.stringify(newObj?.[key])) {
      changed.push(key);
    }
  }
  return changed;
}

module.exports = { logChange, getChangedFields };
