// Universal filter parser. Builds parameterized WHERE fragments.
// Never interpolates user input as identifiers — column names come from a
// caller-provided whitelist; operators come from a fixed map below.

const SCALAR_OPS = {
  eq:  (col, v, p) => ({ sql: `${col} = $${p.add(v)}` }),
  neq: (col, v, p) => ({ sql: `${col} <> $${p.add(v)}` }),
  gt:  (col, v, p) => ({ sql: `${col} > $${p.add(v)}` }),
  gte: (col, v, p) => ({ sql: `${col} >= $${p.add(v)}` }),
  lt:  (col, v, p) => ({ sql: `${col} < $${p.add(v)}` }),
  lte: (col, v, p) => ({ sql: `${col} <= $${p.add(v)}` }),
  equals:      (col, v, p) => ({ sql: `${col}::TEXT = $${p.add(String(v))}` }),
  contains:    (col, v, p) => ({ sql: `${col}::TEXT ILIKE $${p.add(`%${v}%`)}` }),
  starts_with: (col, v, p) => ({ sql: `${col}::TEXT ILIKE $${p.add(`${v}%`)}` }),
  is_empty:     (col) => ({ sql: `(${col} IS NULL OR ${col}::TEXT = '')` }),
  is_not_empty: (col) => ({ sql: `(${col} IS NOT NULL AND ${col}::TEXT <> '')` }),
  in: (col, v, p) => {
    const arr = Array.isArray(v) ? v : [v];
    if (arr.length === 0) return { sql: 'FALSE' };
    return { sql: `${col} = ANY($${p.add(arr)})` };
  },
  not_in: (col, v, p) => {
    const arr = Array.isArray(v) ? v : [v];
    if (arr.length === 0) return { sql: 'TRUE' };
    return { sql: `NOT (${col} = ANY($${p.add(arr)}))` };
  },
  between: (col, v, p) => {
    if (!Array.isArray(v) || v.length < 2 || v[0] == null || v[1] == null) {
      return { sql: '' };
    }
    return { sql: `${col} BETWEEN $${p.add(v[0])} AND $${p.add(v[1])}` };
  },
  is_true:  (col) => ({ sql: `${col} = TRUE` }),
  is_false: (col) => ({ sql: `(${col} = FALSE OR ${col} IS NULL)` }),
};

function makeParamHelper(initial = []) {
  const arr = initial.slice();
  return {
    arr,
    add(v) { arr.push(v); return arr.length; },
  };
}

function isValueRequired(op) {
  return !['is_empty', 'is_not_empty', 'is_true', 'is_false'].includes(op);
}

/**
 * @param {string|Array|null} filtersInput  raw `filters` query param (JSON string or parsed)
 * @param {string} logic                    'AND' | 'OR'
 * @param {Object} allowedFields            { key: { col } | { virtual: fn(op, value, paramHelper) -> {sql} } }
 * @param {Array}  existingParams           params already collected for other WHERE conditions
 * @returns {{ sql: string, params: any[] }}
 */
function buildFiltersWhere(filtersInput, logic, allowedFields, existingParams = []) {
  let filters = filtersInput;
  if (typeof filters === 'string') {
    try { filters = JSON.parse(filters); } catch { filters = []; }
  }
  if (!Array.isArray(filters) || filters.length === 0) {
    return { sql: '', params: existingParams.slice() };
  }

  const p = makeParamHelper(existingParams);
  const joiner = (logic === 'OR') ? 'OR' : 'AND';
  const fragments = [];

  for (const f of filters) {
    if (!f || typeof f !== 'object' || !f.field || !f.operator) continue;
    const meta = allowedFields[f.field];
    if (!meta) continue;

    if (isValueRequired(f.operator) && (f.value === undefined || f.value === null || f.value === '')) {
      // Skip incomplete rows silently — allows users to leave a draft row.
      continue;
    }

    if (typeof meta.virtual === 'function') {
      const r = meta.virtual(f.operator, f.value, p);
      if (r && r.sql) fragments.push(r.sql);
      continue;
    }

    const fn = SCALAR_OPS[f.operator];
    if (!fn) continue;
    const r = fn(meta.col, f.value, p);
    if (r && r.sql) fragments.push(r.sql);
  }

  if (fragments.length === 0) return { sql: '', params: p.arr };
  return { sql: '(' + fragments.join(` ${joiner} `) + ')', params: p.arr };
}

module.exports = { buildFiltersWhere };
