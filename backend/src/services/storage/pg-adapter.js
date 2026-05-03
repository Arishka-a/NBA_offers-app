// PgAdapter — uniform interface over a pg.Pool.
// Used today against the "Oracle mock" Postgres. The plan is to ship an
// `oracle-adapter.js` with the same shape (using node-oracledb) when the
// real Oracle becomes available.

class PgAdapter {
  constructor(pool, label) {
    this.pool = pool;
    this.label = label;
  }

  async ping() {
    await this.pool.query('SELECT 1');
    return true;
  }

  // Returns a client checked out from the pool with BEGIN already issued.
  // Caller must call COMMIT or ROLLBACK and release().
  async beginTx() {
    const client = await this.pool.connect();
    await client.query('BEGIN');
    return client;
  }

  async listTables() {
    const r = await this.pool.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' ORDER BY table_name`
    );
    return r.rows.map(x => x.table_name);
  }

  async tableExists(table) {
    const r = await this.pool.query(
      `SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = $1`,
      [table]
    );
    return r.rowCount > 0;
  }

  async getColumns(table) {
    const r = await this.pool.query(
      `SELECT column_name, data_type, is_nullable, column_default,
              character_maximum_length, numeric_precision, numeric_scale,
              ordinal_position
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position`,
      [table]
    );
    return r.rows;
  }

  async getPrimaryKey(table) {
    const r = await this.pool.query(
      `SELECT a.attname AS column_name
         FROM pg_index i
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = ('public.' || $1)::regclass AND i.indisprimary
        ORDER BY array_position(i.indkey::int[], a.attnum)`,
      [table]
    );
    return r.rows.map(x => x.column_name);
  }

  async getRowCount(table, client) {
    const runner = client || this.pool;
    const r = await runner.query(`SELECT COUNT(*)::INT AS c FROM ${table}`);
    return r.rows[0].c;
  }

  async truncate(table, client) {
    const runner = client || this.pool;
    await runner.query(`TRUNCATE TABLE ${table} RESTART IDENTITY CASCADE`);
  }

  // Bulk-insert rows. `rows` — array of plain objects. All rows must have
  // the same key set (we read it from the first row).
  async insertRows(table, rows, client) {
    if (!rows || rows.length === 0) return 0;
    const runner = client || this.pool;
    const cols = Object.keys(rows[0]);
    const colList = cols.join(', ');

    const CHUNK = 500;
    let inserted = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const params = [];
      const placeholderRows = chunk.map((row) => {
        const placeholders = cols.map((c) => {
          params.push(row[c]);
          return `$${params.length}`;
        });
        return `(${placeholders.join(', ')})`;
      });
      await runner.query(
        `INSERT INTO ${table} (${colList}) VALUES ${placeholderRows.join(', ')}`,
        params
      );
      inserted += chunk.length;
    }
    return inserted;
  }
  // Render an information_schema-shaped column spec as a DDL fragment
  // (just "<name> <type>"). Defaults and NOT NULL are intentionally omitted:
  // - DEFAULT often references sequences that don't exist on the target.
  // - NOT NULL on ALTER TABLE ... ADD COLUMN fails for non-empty tables.
  // The user can adjust nullability/defaults manually if needed.
  renderColumnDDL(spec) {
    const t = spec.data_type;
    let typeStr = t;
    if (t === 'character varying') {
      typeStr = spec.character_maximum_length
        ? `VARCHAR(${spec.character_maximum_length})`
        : 'VARCHAR';
    } else if (t === 'character') {
      typeStr = `CHAR(${spec.character_maximum_length || 1})`;
    } else if (t === 'numeric') {
      if (spec.numeric_precision != null) {
        typeStr = spec.numeric_scale
          ? `NUMERIC(${spec.numeric_precision}, ${spec.numeric_scale})`
          : `NUMERIC(${spec.numeric_precision})`;
      } else {
        typeStr = 'NUMERIC';
      }
    } else if (t === 'timestamp with time zone') {
      typeStr = 'TIMESTAMPTZ';
    } else if (t === 'timestamp without time zone') {
      typeStr = 'TIMESTAMP';
    } else if (t === 'double precision') {
      typeStr = 'DOUBLE PRECISION';
    }
    return `${spec.column_name} ${typeStr}`;
  }

  async addColumn(table, spec, client) {
    const runner = client || this.pool;
    const ddl = this.renderColumnDDL(spec);
    await runner.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }

  async dropColumn(table, columnName, client) {
    const runner = client || this.pool;
    await runner.query(`ALTER TABLE ${table} DROP COLUMN ${columnName}`);
  }

  async createTable(table, columns, primaryKeyCols = [], client) {
    const runner = client || this.pool;
    const colDefs = columns.map(c => '  ' + this.renderColumnDDL(c));
    if (primaryKeyCols.length > 0) {
      colDefs.push(`  PRIMARY KEY (${primaryKeyCols.join(', ')})`);
    }
    const sql = `CREATE TABLE ${table} (\n${colDefs.join(',\n')}\n)`;
    await runner.query(sql);
    return sql;
  }
}

module.exports = PgAdapter;
