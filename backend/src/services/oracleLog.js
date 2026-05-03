const pool = require('../config/db');

// Logging should never crash the calling request — swallow errors and just
// print them. The actual data operation has already happened (or not); the
// journal is best-effort.
async function logOracleAction({
  userId, username, tableName, action,
  direction = 'TO_ORACLE', payload = null, rowsCount = null,
  status, error = null,
}) {
  try {
    await pool.query(
      `INSERT INTO oracle_export_log
         (user_id, username, table_name, action, direction, payload, rows_count, status, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        userId, username, tableName, action, direction,
        payload ? JSON.stringify(payload) : null,
        rowsCount, status, error,
      ]
    );
  } catch (logErr) {
    console.error('logOracleAction failed:', logErr.message);
  }
}

module.exports = { logOracleAction };
