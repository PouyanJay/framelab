// The shared Studio issues a fixed set of prepared statements. Translate only
// those templates. No request data, IDs, or preferences are interpolated.
function statement(template, params) {
  let n = 0
  const ignore = template.startsWith('INSERT OR IGNORE INTO ')
  const sql =
    template
      .replace(/^INSERT OR IGNORE INTO /, 'INSERT INTO ')
      .replace(
        /\b(FROM|INTO|UPDATE|JOIN) (members|sessions|challenges|throttle|studio_defaults|release_jobs)\b/g,
        '$1 framelab.$2',
      )
      .replace('SET hits=hits+1 WHERE hits<=', 'SET hits=throttle.hits+1 WHERE throttle.hits<=')
      .replaceAll('?', () => '$' + ++n) + (ignore ? ' ON CONFLICT DO NOTHING' : '')
  if (n !== params.length || !sql.includes('framelab.')) throw Error('Unexpected Studio statement')
  return [sql, params.map((p) => (p instanceof Uint8Array ? Buffer.from(p) : p))]
}

export function storage(driver) {
  const execute = async (args) => {
    const { rows, rowCount } = await driver.query(...args)
    for (const row of rows) if (row.counter !== undefined) row.counter = Number(row.counter)
    return { results: rows, meta: { changes: rowCount } }
  }
  const DB = {
    prepare(template) {
      return {
        bind(...params) {
          const args = statement(template, params)
          const run = () => execute(args)
          return { args, run, all: run, first: async () => (await run()).results[0] ?? null }
        },
      }
    },
    batch: (queries) => driver.batch(queries.map((q) => q.args)),
  }
  const now = () => Math.floor(Date.now() / 1000)
  const OAUTH_KV = {
    async get(name, opts) {
      const { rows } = await driver.query(
        'SELECT value FROM framelab.oauth WHERE name=$1 AND (expires IS NULL OR expires>$2)',
        [name, now()],
      )
      if (!rows.length) return null
      return (opts?.type ?? opts) === 'json' ? JSON.parse(rows[0].value) : rows[0].value
    },
    async put(name, value, opts = {}) {
      if (typeof value !== 'string') throw TypeError('Expected a text grant')
      const expires =
        opts.expiration ?? (opts.expirationTtl != null ? now() + opts.expirationTtl : null)
      await driver.query(
        'INSERT INTO framelab.oauth(name,value,expires) VALUES ($1,$2,$3) ON CONFLICT(name) DO UPDATE SET value=excluded.value,expires=excluded.expires',
        [name, value, expires],
      )
      if (Math.random() < 0.04)
        await driver.query(
          'DELETE FROM framelab.oauth WHERE name IN (SELECT name FROM framelab.oauth WHERE expires<=$1 LIMIT 200)',
          [now()],
        )
    },
    async delete(name) {
      await driver.query('DELETE FROM framelab.oauth WHERE name=$1', [name])
    },
    async list({ prefix = '', cursor = '', limit = 1000 } = {}) {
      const size = Math.min(1000, Math.max(1, limit))
      const { rows } = await driver.query(
        'SELECT name FROM framelab.oauth WHERE starts_with(name,$1) AND name>$2 AND (expires IS NULL OR expires>$3) ORDER BY name LIMIT $4',
        [prefix, cursor, now(), size + 1],
      )
      const keys = rows.slice(0, size)
      return rows.length <= size
        ? { keys, list_complete: true }
        : { keys, list_complete: false, cursor: keys.at(-1).name }
    },
  }
  return { DB, OAUTH_KV }
}

export async function initialize(driver, migration) {
  const { rows } = await driver.query("SELECT to_regclass('framelab.schema_version') AS ready", [])
  if (!rows[0]?.ready)
    await driver.batch(
      migration
        .split(';')
        .filter((s) => s.trim())
        .map((sql) => [sql, []]),
    )
  const check = await driver.query(
    'SELECT max(version) AS version FROM framelab.schema_version',
    [],
  )
  if (check.rows[0]?.version !== 1) throw Error('Check the FrameLab database version')
  return storage(driver)
}
