let database = null

export const setPrimaryDatabase = (binding) => {
  database = binding && typeof binding.prepare === 'function' ? binding : null
}

const queryRows = async (statement, ...parameters) => {
  const result = await statement.bind(...parameters).all()
  return result?.results ?? []
}

/**
 * Returns null when D1 has no active dataset/file, allowing the existing CSV
 * asset reader to remain the compatibility fallback. An active empty CSV
 * returns an empty array so a legitimate empty period is not mistaken for a
 * missing import.
 */
export const readDatasetRows = async ({ collection, relativePath }) => {
  if (!database || !collection || !relativePath) return null

  const normalizedPath = String(relativePath).replaceAll('\\', '/').replace(/^\/+/, '')
  let rows
  try {
    rows = await queryRows(database.prepare(`
      SELECT f.row_count, r.payload_json
      FROM dataset_state s
      JOIN dataset_version_files f ON f.version_id = s.active_version_id
      LEFT JOIN dataset_rows r ON r.source_sha256 = f.source_sha256
      WHERE s.singleton = 1 AND f.collection = ? AND f.relative_path = ?
      ORDER BY r.row_number
    `), collection, normalizedPath)
  } catch (error) {
    if (/no such table/i.test(String(error?.message ?? error))) return null
    throw error
  }

  if (!rows.length) return null
  return rows.filter((row) => typeof row.payload_json === 'string').map((row) => JSON.parse(row.payload_json))
}

export const hasDatasetFile = async ({ collection, relativePath }) => {
  if (!database || !collection || !relativePath) return null
  const normalizedPath = String(relativePath).replaceAll('\\', '/').replace(/^\/+/, '')
  try {
    const rows = await queryRows(database.prepare(`
      SELECT 1 AS found
      FROM dataset_state s
      JOIN dataset_version_files f ON f.version_id = s.active_version_id
      WHERE s.singleton = 1 AND f.collection = ? AND f.relative_path = ?
      LIMIT 1
    `), collection, normalizedPath)
    return rows.length > 0
  } catch (error) {
    if (/no such table/i.test(String(error?.message ?? error))) return null
    throw error
  }
}

export const getActiveDatasetVersion = async () => {
  if (!database) return null
  try {
    const rows = await queryRows(database.prepare(`
      SELECT v.id, v.snapshot_at, v.file_count, v.row_count, v.activated_at
      FROM dataset_state s
      JOIN dataset_versions v ON v.id = s.active_version_id
      WHERE s.singleton = 1 AND v.status = 'active'
      LIMIT 1
    `))
    return rows[0] ?? null
  } catch (error) {
    if (/no such table/i.test(String(error?.message ?? error))) return null
    throw error
  }
}

export const readMonthlyMetrics = async ({ collection, year, month = 12, exactYear = false }) => {
  if (!database || !collection) return null
  try {
    const periodFilter = exactYear ? 'm.year = ? AND m.month <= ?' : '(m.year < ? OR (m.year = ? AND m.month <= ?))'
    const periodParameters = exactYear ? [year, month] : [year, year, month]
    const rows = await queryRows(database.prepare(`
      SELECT m.year, m.month, m.metric_key, m.metric_value, m.metadata_json
      FROM dataset_state s
      JOIN monthly_metrics m ON m.version_id = s.active_version_id
      WHERE s.singleton = 1 AND m.collection = ? AND ${periodFilter}
      ORDER BY m.year, m.month, m.metric_key
    `), collection, ...periodParameters)
    if (!rows.length) return null

    const grouped = new Map()
    for (const row of rows) {
      const key = `${row.year}-${row.month}`
      if (!grouped.has(key)) grouped.set(key, { year: row.year, month: row.month })
      const entry = grouped.get(key)
      const value = Number(row.metric_value)
      const numericValue = Number.isFinite(value) ? value : 0
      entry[row.metric_key] = ['available', 'thirteenthAvailable'].includes(row.metric_key) ? numericValue === 1 : numericValue
      if (row.metadata_json) Object.assign(entry, JSON.parse(row.metadata_json))
    }
    return [...grouped.values()]
  } catch (error) {
    if (/no such table/i.test(String(error?.message ?? error))) return null
    throw error
  }
}
