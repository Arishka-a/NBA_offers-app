// Storage adapters.
// `main`   — основная PG (источник правды).
// `oracle` — макет Oracle (PG, потом будет реальный Oracle).
// Остальной код приложения должен работать только через эти два объекта,
// чтобы при подключении настоящего Oracle менялся только один файл.

const pgPool = require('../../config/db');
const oraclePool = require('../../config/oracle');
const PgAdapter = require('./pg-adapter');

const main   = new PgAdapter(pgPool, 'main-pg');
const oracle = new PgAdapter(oraclePool, 'mock-pg');

module.exports = { main, oracle };
