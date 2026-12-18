import { parse } from 'csv-parse/sync'

const COLLECTIONS = new Set(['payroll', 'thirteenth', 'servers'])
const MAX_BODY_BYTES = 2 * 1024 * 1024
const ROW_GROUP_SIZE = 30
const BATCH_SIZE = 40

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

const digest = async (value) => {
  const bytes = value instanceof ArrayBuffer ? value : new TextEncoder().encode(value)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const validVersionId = (value) => typeof value === 'string' && /^dataset-[a-f0-9]{20}$/.test(value)
const validSyncId = (value) => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)
const validFilePath = (value) => typeof value === 'string'
  && value.length <= 300
  && !value.startsWith('/')
  && value.split('/').every((segment) => segment && segment !== '.' && segment !== '..')

const statementsInBatches = async (db, statements, batchSize = BATCH_SIZE) => {
  for (let offset = 0; offset < statements.length; offset += batchSize) {
    await db.batch(statements.slice(offset, offset + batchSize))
  }
}

const readManifest = async (bucket, versionId) => {
  const object = await bucket.get(`snapshots/${versionId}/manifest.json`)
  if (!object) throw new Error('manifest_missing')
  const bytes = await object.arrayBuffer()
  const manifestHash = await digest(bytes)
  if (`dataset-${manifestHash.slice(0, 20)}` !== versionId) throw new Error('manifest_hash_mismatch')
  const manifest = JSON.parse(new TextDecoder().decode(bytes))
  if (!Array.isArray(manifest.files) || manifest.files.length < 1 || manifest.files.length > 1000) throw new Error('manifest_invalid')
  for (const file of manifest.files) {
    if (!COLLECTIONS.has(file.collection) || !validFilePath(file.relativePath)
      || !/^[a-f0-9]{64}$/.test(file.sourceSha256)
      || !Number.isInteger(file.rowCount) || file.rowCount < 0
      || !Number.isInteger(file.year) || file.year < 0 || file.year > 2100
      || (file.month !== null && (!Number.isInteger(file.month) || file.month < 1 || file.month > 12))) {
      throw new Error('manifest_entry_invalid')
    }
  }
  return { manifest, manifestHash }
}

const startImport = async ({ db, bucket, input }) => {
  const { versionId, syncId, monthlyMetrics } = input
  if (!validVersionId(versionId) || !validSyncId(syncId) || !Array.isArray(monthlyMetrics) || monthlyMetrics.length !== 1728) {
    return json({ error: 'invalid_import_request' }, 400)
  }
  const { manifest, manifestHash } = await readManifest(bucket, versionId)
  const rowCount = manifest.files.reduce((sum, file) => sum + file.rowCount, 0)
  const manifestSummary = JSON.stringify({ snapshotAt: manifest.snapshotAt, manifestSha256: manifestHash, fileCount: manifest.files.length, rowCount })
  const statements = [
    db.prepare(`UPDATE dataset_sync_runs SET status = 'failed',
      finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
      error_summary = COALESCE(error_summary, 'Execução interrompida antes desta retomada.')
      WHERE status = 'running' AND id <> ?`).bind(syncId),
    db.prepare(`INSERT INTO dataset_versions (id, snapshot_at, status, manifest_sha256, manifest_json, file_count, row_count)
      VALUES (?, ?, 'staging', ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET status = CASE WHEN dataset_versions.status = 'active' THEN 'active' ELSE 'staging' END,
        snapshot_at = excluded.snapshot_at, manifest_sha256 = excluded.manifest_sha256,
        manifest_json = excluded.manifest_json, file_count = excluded.file_count, row_count = excluded.row_count`)
      .bind(versionId, manifest.snapshotAt, manifestHash, manifestSummary, manifest.files.length, rowCount),
    db.prepare(`INSERT INTO dataset_sync_runs (id, status, file_count, row_count) VALUES (?, 'running', ?, ?)
      ON CONFLICT(id) DO UPDATE SET status = 'running', file_count = excluded.file_count, row_count = excluded.row_count,
        finished_at = NULL, error_summary = NULL`).bind(syncId, manifest.files.length, rowCount),
  ]
  for (let offset = 0; offset < manifest.files.length; offset += 10) {
    const group = manifest.files.slice(offset, offset + 10)
    const values = group.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(',')
    const params = group.flatMap((file) => [versionId, file.collection, file.relativePath, file.sourceSha256, file.rowCount, file.year, file.month,
      `snapshots/${versionId}/${file.collection}/${file.relativePath}`])
    statements.push(db.prepare(`INSERT OR IGNORE INTO dataset_version_files
      (version_id, collection, relative_path, source_sha256, row_count, year, month, r2_key)
      VALUES ${values}`).bind(...params))
  }

  for (const metric of monthlyMetrics) {
    if (!COLLECTIONS.has(metric.collection) || !Number.isInteger(metric.year) || !Number.isInteger(metric.month)
      || metric.month < 1 || metric.month > 12 || typeof metric.metricKey !== 'string'
      || !/^[A-Za-z][A-Za-z0-9]{0,40}$/.test(metric.metricKey) || !Number.isFinite(metric.metricValue)) {
      return json({ error: 'invalid_metric' }, 400)
    }
  }
  for (let offset = 0; offset < monthlyMetrics.length; offset += 12) {
    const group = monthlyMetrics.slice(offset, offset + 12)
    const values = group.map(() => "(?, ?, ?, ?, ?, ?, '{}')").join(',')
    const params = group.flatMap((metric) => [versionId, metric.collection, metric.year, metric.month, metric.metricKey, metric.metricValue])
    statements.push(db.prepare(`INSERT OR IGNORE INTO monthly_metrics
      (version_id, collection, year, month, metric_key, metric_value, metadata_json) VALUES ${values}`).bind(...params))
  }

  await statementsInBatches(db, statements)
  return json({ accepted: true, versionId, fileCount: manifest.files.length, rowCount, metricCount: monthlyMetrics.length })
}

const importFile = async ({ db, bucket, input }) => {
  const { versionId, syncId, collection, relativePath } = input
  if (!validVersionId(versionId) || !validSyncId(syncId) || !COLLECTIONS.has(collection) || !validFilePath(relativePath)) {
    return json({ error: 'invalid_file_request' }, 400)
  }
  const fileRows = await db.prepare(`SELECT source_sha256, row_count, r2_key, imported_at
    FROM dataset_version_files WHERE version_id = ? AND collection = ? AND relative_path = ?`)
    .bind(versionId, collection, relativePath).all()
  const file = fileRows.results?.[0]
  if (!file) return json({ error: 'file_not_in_manifest' }, 404)
  if (file.imported_at) return json({ imported: true, skipped: true, relativePath })
  if (Number.isInteger(input.remainingRows) && input.remainingRows >= 0 && Number(file.row_count) > input.remainingRows) {
    return json({ imported: false, deferred: true, relativePath, rowCount: Number(file.row_count) })
  }

  const object = await bucket.get(file.r2_key)
  if (!object) throw new Error('source_file_missing')
  const bytes = await object.arrayBuffer()
  if (await digest(bytes) !== file.source_sha256) throw new Error('source_hash_mismatch')
  const raw = new TextDecoder().decode(bytes)
  const rows = raw.trim() && raw.trim() !== 'A'
    ? parse(raw, { columns: true, skip_empty_lines: true, bom: true, relax_quotes: true })
    : []
  if (rows.length !== Number(file.row_count)) throw new Error('source_row_count_mismatch')

  const statements = []
  for (let offset = 0; offset < rows.length; offset += ROW_GROUP_SIZE) {
    const group = rows.slice(offset, offset + ROW_GROUP_SIZE)
    const values = group.map(() => '(?, ?, ?)').join(',')
    const params = group.flatMap((row, index) => [file.source_sha256, offset + index + 1, JSON.stringify(row)])
    statements.push(db.prepare(`INSERT OR IGNORE INTO dataset_rows (source_sha256, row_number, payload_json) VALUES ${values}`).bind(...params))
  }
  statements.push(db.prepare(`UPDATE dataset_version_files SET imported_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE version_id = ? AND collection = ? AND relative_path = ? AND source_sha256 = ?`)
    .bind(versionId, collection, relativePath, file.source_sha256))
  await statementsInBatches(db, statements)
  return json({ imported: true, relativePath, rowCount: rows.length })
}

const finalizeImport = async ({ db, bucket, input }) => {
  const { versionId, syncId } = input
  if (!validVersionId(versionId) || !validSyncId(syncId)) return json({ error: 'invalid_finalize_request' }, 400)
  const versionResult = await db.prepare(`SELECT file_count, row_count, status FROM dataset_versions WHERE id = ?`).bind(versionId).all()
  const version = versionResult.results?.[0]
  if (!version) return json({ error: 'version_not_found' }, 404)
  const result = await db.prepare(`SELECT COUNT(*) AS file_count, COALESCE(SUM(row_count), 0) AS row_count,
    SUM(CASE WHEN imported_at IS NOT NULL THEN 1 ELSE 0 END) AS imported_count
    FROM dataset_version_files WHERE version_id = ?`).bind(versionId).all()
  const actual = result.results?.[0]
  const metricResult = await db.prepare(`SELECT COUNT(*) AS metric_count FROM monthly_metrics WHERE version_id = ?`).bind(versionId).all()
  const metricCount = Number(metricResult.results?.[0]?.metric_count ?? 0)
  if (Number(actual?.file_count) !== Number(version.file_count)
    || Number(actual?.row_count) !== Number(version.row_count)
    || Number(actual?.imported_count) !== Number(version.file_count)
    || metricCount !== 1728) {
    return json({ error: 'verification_failed', expected: { fileCount: version.file_count, rowCount: version.row_count, metricCount: 1728 }, actual: { ...actual, metricCount } }, 409)
  }

  const manifestObject = await bucket.get(`snapshots/${versionId}/manifest.json`)
  if (!manifestObject) throw new Error('manifest_missing')
  const manifest = JSON.parse(await manifestObject.text())
  const statements = [
    db.prepare(`UPDATE dataset_versions SET status = 'superseded'
      WHERE id = (SELECT active_version_id FROM dataset_state WHERE singleton = 1) AND id <> ?`).bind(versionId),
    db.prepare(`UPDATE dataset_versions SET status = 'active', activated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND status IN ('staging', 'active')`).bind(versionId),
    db.prepare(`UPDATE dataset_state SET active_version_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE singleton = 1`).bind(versionId),
    db.prepare(`UPDATE dataset_sync_runs SET status = 'completed', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`).bind(syncId),
  ]
  await db.batch(statements)
  return json({ active: true, versionId, snapshotAt: manifest.snapshotAt, ...actual, metricCount })
}

const pauseImport = async ({ db, input }) => {
  if (!validVersionId(input.versionId) || !validSyncId(input.syncId)) return json({ error: 'invalid_pause_request' }, 400)
  await db.batch([
    db.prepare(`UPDATE dataset_versions SET status = 'failed' WHERE id = ? AND status = 'staging'`).bind(input.versionId),
    db.prepare(`UPDATE dataset_sync_runs SET status = 'failed', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), error_summary = ? WHERE id = ?`)
      .bind(`Carga pausada por limite operacional de ${Number(input.maxNewRows) || 0} linhas por execução. Pode ser retomada sem reenviar os objetos R2.`, input.syncId),
  ])
  return json({ paused: true, resumable: true, versionId: input.versionId })
}

export const handleDatasetSyncRequest = async (request, env) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const token = env.DATASET_SYNC_TOKEN
  const authorization = request.headers.get('authorization') ?? ''
  if (typeof token !== 'string' || !token || authorization !== `Bearer ${token}`) return json({ error: 'unauthorized' }, 401)
  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_BODY_BYTES) return json({ error: 'request_too_large' }, 413)
  let input
  try {
    const text = await request.text()
    if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) return json({ error: 'request_too_large' }, 413)
    input = JSON.parse(text)
  } catch {
    return json({ error: 'invalid_json' }, 400)
  }
  if (!input || typeof input !== 'object' || !['start', 'file', 'finalize', 'pause'].includes(input.action)) {
    return json({ error: 'invalid_action' }, 400)
  }
  if (!env.DB || !env.RAW_SOURCES) return json({ error: 'sync_bindings_unavailable' }, 503)
  const context = { db: env.DB, bucket: env.RAW_SOURCES, input }
  try {
    if (input.action === 'start') return await startImport(context)
    if (input.action === 'file') return await importFile(context)
    if (input.action === 'pause') return await pauseImport(context)
    return await finalizeImport(context)
  } catch (error) {
    const message = String(error?.message ?? error)
    if (/exceeded D1's free tier daily row write limit/i.test(message)) {
      console.warn(JSON.stringify({ event: 'dataset_sync_paused_by_daily_write_limit', action: input.action, versionId: input.versionId }))
      return json({ error: 'daily_write_limit', resumable: true, message: 'A cota diária gratuita de gravações do D1 foi atingida. A carga pode ser retomada após a renovação da cota.' }, 429)
    }
    await env.DB.prepare(`UPDATE dataset_versions SET status = 'failed' WHERE id = ? AND status = 'staging'`)
      .bind(input.versionId ?? '').run().catch(() => {})
    await env.DB.prepare(`UPDATE dataset_sync_runs SET status = 'failed', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), error_summary = ? WHERE id = ?`)
      .bind(message.slice(0, 1000), input.syncId ?? '').run().catch(() => {})
    console.error(JSON.stringify({ event: 'dataset_sync_failed', action: input.action, versionId: input.versionId, message }))
    return json({ error: 'dataset_sync_failed', message: message.slice(0, 200) }, 500)
  }
}
