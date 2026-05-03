const express = require('express');
const crypto = require('crypto');
const pgPool = require('../config/db');
const oraclePool = require('../config/oracle');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { main, oracle } = require('../services/storage');
const EXPORTED_TABLES = require('../services/storage/exported-tables');
const { logOracleAction } = require('../services/oracleLog');

// Stable hash of a row across DBs. Sort keys, normalize Date → ISO,
// numeric values come from pg as strings on both sides — same on both sides.
function rowHash(row) {
  const keys = Object.keys(row).sort();
  const obj = {};
  for (const k of keys) {
    let v = row[k];
    if (v instanceof Date) v = v.toISOString();
    obj[k] = v === undefined ? null : v;
  }
  return crypto.createHash('md5').update(JSON.stringify(obj)).digest('hex');
}

const router = express.Router();

// All Oracle routes are admin-only.
router.use(authMiddleware, roleMiddleware('admin'));

// Compare two information_schema column lists. Returns merged list ordered
// by the original ordinal_position from whichever side has the column.
function compareColumns(pgCols, oracleCols) {
  const oracleByName = Object.fromEntries(oracleCols.map(c => [c.column_name, c]));
  const pgByName     = Object.fromEntries(pgCols.map(c => [c.column_name, c]));
  const out = [];

  for (const pg of pgCols) {
    const o = oracleByName[pg.column_name];
    if (!o) {
      out.push({ name: pg.column_name, pg, oracle: null, state: 'pg_only' });
    } else if (typesEqual(pg, o)) {
      out.push({ name: pg.column_name, pg, oracle: o, state: 'in_sync' });
    } else {
      out.push({ name: pg.column_name, pg, oracle: o, state: 'type_mismatch' });
    }
  }
  for (const o of oracleCols) {
    if (!pgByName[o.column_name]) {
      out.push({ name: o.column_name, pg: null, oracle: o, state: 'oracle_only' });
    }
  }

  out.sort((a, b) => {
    const oa = (a.pg?.ordinal_position ?? a.oracle?.ordinal_position ?? 9999);
    const ob = (b.pg?.ordinal_position ?? b.oracle?.ordinal_position ?? 9999);
    return oa - ob;
  });
  return out;
}

function typesEqual(a, b) {
  return a.data_type === b.data_type
    && (a.character_maximum_length ?? null) === (b.character_maximum_length ?? null)
    && (a.numeric_precision ?? null) === (b.numeric_precision ?? null)
    && (a.numeric_scale ?? null) === (b.numeric_scale ?? null);
}

// GET /api/oracle/status - адаптер живой? сколько строк в каждой таблице?
router.get('/status', async (req, res) => {
  try {
    await oracle.ping();
    const counts = {};
    for (const table of EXPORTED_TABLES) {
      try {
        counts[table] = await oracle.getRowCount(table);
      } catch (err) {
        counts[table] = null;
      }
    }
    res.json({
      connected: true,
      label: oracle.label,
      tables: EXPORTED_TABLES,
      counts,
    });
  } catch (err) {
    console.error('GET /oracle/status error:', err);
    res.status(503).json({ connected: false, label: oracle.label, error: err.message });
  }
});

// POST /api/oracle/init-from-pg - залить текущее состояние основной PG в макет.
// Всё в одной транзакции на стороне макета. При любой ошибке — ROLLBACK,
// в журнал пишется одна строка со статусом error.
router.post('/init-from-pg', async (req, res) => {
  const txClient = await oracle.beginTx();
  const summary = [];
  try {
    for (const table of EXPORTED_TABLES) {
      await oracle.truncate(table, txClient);
      const src = await pgPool.query(`SELECT * FROM ${table}`);
      const inserted = await oracle.insertRows(table, src.rows, txClient);
      summary.push({ table, rows: inserted });
    }
    await txClient.query('COMMIT');

    // Лог пишется после успешного коммита, по одной записи на таблицу.
    for (const item of summary) {
      await logOracleAction({
        userId: req.user.id,
        username: req.user.username,
        tableName: item.table,
        action: 'INIT_FROM_PG',
        rowsCount: item.rows,
        status: 'success',
        payload: null,
      });
    }

    const total = summary.reduce((s, x) => s + x.rows, 0);
    res.json({ ok: true, tables: summary.length, totalRows: total, summary });
  } catch (err) {
    try { await txClient.query('ROLLBACK'); } catch {}
    console.error('POST /oracle/init-from-pg error:', err);
    await logOracleAction({
      userId: req.user.id,
      username: req.user.username,
      tableName: null,
      action: 'INIT_FROM_PG',
      status: 'error',
      error: err.message,
      payload: { partialSummary: summary },
    });
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    txClient.release();
  }
});

// GET /api/oracle/schema/diff - сводка по всем таблицам
router.get('/schema/diff', async (req, res) => {
  try {
    const summary = [];
    for (const table of EXPORTED_TABLES) {
      const pgCols = await main.getColumns(table);
      const exists = await oracle.tableExists(table);
      if (!exists) {
        summary.push({
          table, status: 'missing',
          pgColumns: pgCols.length, oracleColumns: 0,
          pgOnly: pgCols.length, oracleOnly: 0, mismatched: 0,
        });
        continue;
      }
      const oracleCols = await oracle.getColumns(table);
      const diff = compareColumns(pgCols, oracleCols);
      const counts = { pg_only: 0, oracle_only: 0, type_mismatch: 0, in_sync: 0 };
      for (const c of diff) counts[c.state]++;
      const status = (counts.pg_only + counts.oracle_only + counts.type_mismatch === 0)
        ? 'in_sync' : 'drift';
      summary.push({
        table, status,
        pgColumns: pgCols.length, oracleColumns: oracleCols.length,
        pgOnly: counts.pg_only, oracleOnly: counts.oracle_only,
        mismatched: counts.type_mismatch,
      });
    }
    res.json({ tables: summary });
  } catch (err) {
    console.error('GET /oracle/schema/diff error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/oracle/schema/diff/:table - подробный диф по одной таблице
router.get('/schema/diff/:table', async (req, res) => {
  try {
    const table = req.params.table;
    if (!EXPORTED_TABLES.includes(table)) {
      return res.status(400).json({ error: 'Таблица не входит в экспорт' });
    }
    const pgCols = await main.getColumns(table);
    const exists = await oracle.tableExists(table);
    if (!exists) {
      return res.json({
        table, status: 'missing',
        columns: pgCols.map(c => ({ name: c.column_name, pg: c, oracle: null, state: 'pg_only' })),
      });
    }
    const oracleCols = await oracle.getColumns(table);
    const columns = compareColumns(pgCols, oracleCols);
    const status = columns.every(c => c.state === 'in_sync') ? 'in_sync' : 'drift';
    res.json({ table, status, columns });
  } catch (err) {
    console.error('GET /oracle/schema/diff/:table error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/oracle/schema/:table/add-columns - добавить указанные колонки в Oracle
// body: { columns: ["col1", "col2"] }  (имена из основной PG)
router.post('/schema/:table/add-columns', async (req, res) => {
  const table = req.params.table;
  if (!EXPORTED_TABLES.includes(table)) {
    return res.status(400).json({ error: 'Таблица не входит в экспорт' });
  }
  const requested = Array.isArray(req.body?.columns) ? req.body.columns : [];
  if (requested.length === 0) {
    return res.status(400).json({ error: 'Не указаны колонки для добавления' });
  }

  let txClient;
  try {
    if (!(await oracle.tableExists(table))) {
      return res.status(409).json({ error: 'Таблица отсутствует в Oracle, сначала создайте её' });
    }

    const pgCols = await main.getColumns(table);
    const oracleCols = await oracle.getColumns(table);
    const oracleNames = new Set(oracleCols.map(c => c.column_name));

    const targets = pgCols.filter(c => requested.includes(c.column_name) && !oracleNames.has(c.column_name));
    if (targets.length === 0) {
      return res.json({ ok: true, added: 0, columns: [] });
    }

    txClient = await oracle.beginTx();
    for (const c of targets) {
      await oracle.addColumn(table, c, txClient);
    }
    await txClient.query('COMMIT');

    for (const c of targets) {
      await logOracleAction({
        userId: req.user.id, username: req.user.username,
        tableName: table,
        action: 'SCHEMA_ADD_COL',
        payload: { column: c.column_name, ddl: oracle.renderColumnDDL(c) },
        status: 'success',
      });
    }

    res.json({ ok: true, added: targets.length, columns: targets.map(c => c.column_name) });
  } catch (err) {
    if (txClient) { try { await txClient.query('ROLLBACK'); } catch {} }
    console.error('POST /oracle/schema/:table/add-columns error:', err);
    await logOracleAction({
      userId: req.user.id, username: req.user.username,
      tableName: table,
      action: 'SCHEMA_ADD_COL',
      status: 'error', error: err.message,
      payload: { columns: requested },
    });
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    if (txClient) txClient.release();
  }
});

// POST /api/oracle/schema/:table/create - создать таблицу в Oracle по схеме PG
router.post('/schema/:table/create', async (req, res) => {
  const table = req.params.table;
  if (!EXPORTED_TABLES.includes(table)) {
    return res.status(400).json({ error: 'Таблица не входит в экспорт' });
  }

  let txClient;
  try {
    if (await oracle.tableExists(table)) {
      return res.status(409).json({ error: 'Таблица уже существует в Oracle' });
    }
    const pgCols = await main.getColumns(table);
    const pkCols = await main.getPrimaryKey(table);

    txClient = await oracle.beginTx();
    const sql = await oracle.createTable(table, pgCols, pkCols, txClient);
    await txClient.query('COMMIT');

    await logOracleAction({
      userId: req.user.id, username: req.user.username,
      tableName: table,
      action: 'SCHEMA_CREATE_TABLE',
      payload: { sql },
      status: 'success',
    });

    res.json({ ok: true, sql });
  } catch (err) {
    if (txClient) { try { await txClient.query('ROLLBACK'); } catch {} }
    console.error('POST /oracle/schema/:table/create error:', err);
    await logOracleAction({
      userId: req.user.id, username: req.user.username,
      tableName: table,
      action: 'SCHEMA_CREATE_TABLE',
      status: 'error', error: err.message,
    });
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    if (txClient) txClient.release();
  }
});

// =====================================================
// DATA DIFF / SYNC
// =====================================================

// Compute whole-row diff for a table.
// Returns: { totals, toInsert: [{hash, row}], toDelete: [{hash, row}] }.
// `previewLimit` truncates the inline rows array; totals are always exact.
async function computeDataDiff(table, { previewLimit = 50 } = {}) {
  if (!(await oracle.tableExists(table))) {
    return { missingTable: true };
  }
  const [pgRes, oracleRes] = await Promise.all([
    pgPool.query(`SELECT * FROM ${table}`),
    oraclePool.query(`SELECT * FROM ${table}`),
  ]);
  const pgRows = pgRes.rows;
  const oracleRows = oracleRes.rows;

  const pgMap = new Map();
  const oracleMap = new Map();
  for (const r of pgRows) pgMap.set(rowHash(r), r);
  for (const r of oracleRows) oracleMap.set(rowHash(r), r);

  const toInsert = [];
  const toDelete = [];
  for (const [h, row] of pgMap) {
    if (!oracleMap.has(h)) toInsert.push({ hash: h, row });
  }
  for (const [h, row] of oracleMap) {
    if (!pgMap.has(h)) toDelete.push({ hash: h, row });
  }

  return {
    missingTable: false,
    totals: {
      pg: pgRows.length,
      oracle: oracleRows.length,
      toInsert: toInsert.length,
      toDelete: toDelete.length,
    },
    toInsertPreview: toInsert.slice(0, previewLimit),
    toDeletePreview: toDelete.slice(0, previewLimit),
    toInsert,
    toDelete,
  };
}

// GET /api/oracle/data/diff/:table
router.get('/data/diff/:table', async (req, res) => {
  const table = req.params.table;
  if (!EXPORTED_TABLES.includes(table)) {
    return res.status(400).json({ error: 'Таблица не входит в экспорт' });
  }
  try {
    const limit = Math.min(500, Math.max(1, parseInt(req.query.preview) || 50));
    const diff = await computeDataDiff(table, { previewLimit: limit });
    if (diff.missingTable) {
      return res.status(409).json({ error: 'Таблица отсутствует в Oracle, сначала создайте её' });
    }
    res.json({
      table,
      totals: diff.totals,
      toInsert: diff.toInsertPreview,
      toDelete: diff.toDeletePreview,
    });
  } catch (err) {
    console.error('GET /oracle/data/diff/:table error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/oracle/data/:table/sync — синхронизировать таблицу в Oracle с PG.
// Атомарно, в одной транзакции. Сначала DELETE (oracle_only), потом INSERT (pg_only).
router.post('/data/:table/sync', async (req, res) => {
  const table = req.params.table;
  if (!EXPORTED_TABLES.includes(table)) {
    return res.status(400).json({ error: 'Таблица не входит в экспорт' });
  }

  let txClient;
  try {
    const diff = await computeDataDiff(table, { previewLimit: 0 });
    if (diff.missingTable) {
      return res.status(409).json({ error: 'Таблица отсутствует в Oracle, сначала создайте её' });
    }

    if (diff.toInsert.length === 0 && diff.toDelete.length === 0) {
      return res.json({ ok: true, inserted: 0, deleted: 0, message: 'Расхождений нет' });
    }

    const pkCols = await oracle.getPrimaryKey(table);

    txClient = await oracle.beginTx();

    let deleted = 0;
    if (diff.toDelete.length > 0) {
      if (pkCols.length === 1) {
        const pk = pkCols[0];
        const ids = diff.toDelete.map(x => x.row[pk]).filter(v => v != null);
        if (ids.length > 0) {
          const r = await txClient.query(`DELETE FROM ${table} WHERE ${pk} = ANY($1)`, [ids]);
          deleted = r.rowCount;
        }
      } else if (pkCols.length > 1) {
        // Composite PK: delete row-by-row
        for (const item of diff.toDelete) {
          const conds = pkCols.map((c, i) => `${c} = $${i + 1}`);
          const params = pkCols.map(c => item.row[c]);
          const r = await txClient.query(`DELETE FROM ${table} WHERE ${conds.join(' AND ')}`, params);
          deleted += r.rowCount;
        }
      } else {
        throw new Error(`Таблица ${table} не имеет PK — не могу удалить лишние строки`);
      }
    }

    let inserted = 0;
    if (diff.toInsert.length > 0) {
      inserted = await oracle.insertRows(table, diff.toInsert.map(x => x.row), txClient);
    }

    await txClient.query('COMMIT');

    if (deleted > 0) {
      await logOracleAction({
        userId: req.user.id, username: req.user.username,
        tableName: table, action: 'DATA_DELETE',
        rowsCount: deleted, status: 'success',
      });
    }
    if (inserted > 0) {
      await logOracleAction({
        userId: req.user.id, username: req.user.username,
        tableName: table, action: 'DATA_INSERT',
        rowsCount: inserted, status: 'success',
      });
    }

    res.json({ ok: true, inserted, deleted });
  } catch (err) {
    if (txClient) { try { await txClient.query('ROLLBACK'); } catch {} }
    console.error('POST /oracle/data/:table/sync error:', err);
    await logOracleAction({
      userId: req.user.id, username: req.user.username,
      tableName: table, action: 'DATA_SYNC',
      status: 'error', error: err.message,
    });
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    if (txClient) txClient.release();
  }
});

// =====================================================
// HISTORY (журнал)
// =====================================================

// GET /api/oracle/log?page=1&limit=50&table_name=&action=&status=&username=&date_from=&date_to=
router.get('/log', async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    if (req.query.table_name) {
      params.push(req.query.table_name);
      conditions.push(`table_name = $${params.length}`);
    }
    if (req.query.action) {
      params.push(req.query.action);
      conditions.push(`action = $${params.length}`);
    }
    if (req.query.status) {
      params.push(req.query.status);
      conditions.push(`status = $${params.length}`);
    }
    if (req.query.username) {
      params.push(`%${req.query.username}%`);
      conditions.push(`username ILIKE $${params.length}`);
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
    const countQ = `SELECT COUNT(*) FROM oracle_export_log ${where}`;
    const dataQ  = `SELECT * FROM oracle_export_log ${where}
                    ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`;

    const [c, d] = await Promise.all([
      pgPool.query(countQ, params),
      pgPool.query(dataQ, params),
    ]);

    res.json({
      data: d.rows,
      pagination: {
        page, limit,
        total: parseInt(c.rows[0].count),
        totalPages: Math.ceil(c.rows[0].count / limit),
      },
    });
  } catch (err) {
    console.error('GET /oracle/log error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
