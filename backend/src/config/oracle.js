const { Pool } = require('pg');

// Pool against the "Oracle mock" Postgres. In production this whole module
// gets replaced by an oracledb-backed pool with the same surface area
// (or the storage adapter is swapped — see services/storage/index.js).
const pool = new Pool({
  connectionString: process.env.ORACLE_DATABASE_URL
    || 'postgresql://oracle_mock:oracle_mock_pass@localhost:5433/nba_oracle_mock',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  console.error('Unexpected oracle-mock pool error:', err);
});

module.exports = pool;
