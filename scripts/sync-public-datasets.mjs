import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parse } from 'csv-parse/sync'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const execFileAsync = promisify(execFile)
const cfCliPath = path.join(root, 'node_modules', 'cf', 'bin', 'cf')
const dryRun = !process.argv.includes('--apply')
const collections = {
  payroll: 'Folha-de-pagamento_2015-2026_CSV',
  thirteenth: 'Folha-de-pagamento_13o_2015-2026_CSV',
  servers: 'Servidores-e-Vereadores_2015-2026_CSV',
}
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const requiredEnv = ['R2_BUCKET_NAME', 'DATASET_SYNC_URL', 'DATASET_SYNC_TOKEN']

const collectCsvFiles = async (folder) => {
  const entries = await fs.readdir(folder, { withFileTypes: true })
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(folder, entry.name)
    if (entry.isDirectory()) return collectCsvFiles(fullPath)
    return entry.isFile() && entry.name.toLowerCase().endsWith('.csv') ? [fullPath] : []
  }))
  return nested.flat()
}

const records = []
for (const [collection, directory] of Object.entries(collections)) {
  const basePath = path.join(root, directory)
  for (const filePath of await collectCsvFiles(basePath)) {
    const relativePath = path.relative(basePath, filePath).split(path.sep).join('/')
    const [content, stats] = await Promise.all([fs.readFile(filePath), fs.stat(filePath)])
    const raw = content.toString('utf8')
    const rows = raw.trim() && raw.trim() !== 'A'
      ? parse(raw, { columns: true, skip_empty_lines: true, bom: true, relax_quotes: true })
      : []
    const match = relativePath.match(/(?:^|\/)(\d{4})\/[^/]*?(\d{4})-(\d{2})|(?:^|\/)(\d{4})\/[^/]*?(\d{4})\.csv$/i)
    const year = Number(match?.[1] ?? match?.[4] ?? match?.[5] ?? 0)
    const month = Number(match?.[3] ?? 0) || null
    records.push({ collection, relativePath, filePath, content, rows, sourceSha256: sha256(content), year, month, modifiedAt: stats.mtimeMs })
  }
}
records.sort((a, b) => `${a.collection}/${a.relativePath}`.localeCompare(`${b.collection}/${b.relativePath}`))
const latestModifiedAt = records.length ? Math.max(...records.map((record) => record.modifiedAt)) : Date.now()
const snapshotAt = process.env.DATASET_SNAPSHOT_AT || new Date(latestModifiedAt).toISOString()

const manifest = {
  snapshotAt,
  files: records.map(({ collection, relativePath, sourceSha256, rows, year, month }) => ({ collection, relativePath, sourceSha256, rowCount: rows.length, year, month })),
}
const manifestJson = JSON.stringify(manifest)
const manifestSha256 = sha256(manifestJson)
const versionId = `dataset-${manifestSha256.slice(0, 20)}`
const totalRows = records.reduce((total, record) => total + record.rows.length, 0)
const manifestPath = path.join(root, '.cache', 'dataset-sync', `${versionId}.manifest.json`)
const recordByPath = new Map(records.map((record) => [`${record.collection}/${record.relativePath}`, record]))
const rowsFor = (collection, relativePath) => recordByPath.get(`${collection}/${relativePath}`)?.rows ?? []
const amount = (value) => {
  const normalized = String(value ?? '').replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}
const gross = (row) => amount(row['Venc. Referência']) + amount(row['Gratificações']) + amount(row['Gratif. Pessoais']) + amount(row['Auxílios']) + amount(row['Férias'])
const monthlyMetrics = []
for (let year = 2015; year <= 2026; year += 1) {
  const thirteenthRows = rowsFor('thirteenth', `${year}/Folha-de-pagamento_13o_${year}.csv`)
  const thirteenthGross = thirteenthRows.reduce((sum, row) => sum + gross(row), 0)
  for (let month = 1; month <= 12; month += 1) {
    const monthKey = `${year}-${String(month).padStart(2, '0')}`
    const payrollRows = rowsFor('payroll', `${year}/Folha-de-pagamento_${monthKey}.csv`)
    const serverRows = rowsFor('servers', `${year}/Servidores-e-Vereadores_${monthKey}.csv`)
    const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
    const active = new Map()
    for (const row of serverRows) {
      const key = String(row['Matrícula'] ?? '')
      const dismissal = row['Data de Demissão'] ?? ''
      if (key && !active.has(key) && (!/^\d{4}-\d{2}-\d{2}$/.test(dismissal) || dismissal > periodEnd)) active.set(key, row)
    }
    const movements = (field) => new Set(serverRows
      .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[field] ?? '') && row[field].slice(0, 7) === monthKey)
      .map((row) => `${row['Matrícula']}|${row[field]}`)).size
    const payrollValues = {
      active: active.size,
      gross: payrollRows.reduce((sum, row) => sum + gross(row), 0),
      net: payrollRows.reduce((sum, row) => sum + amount(row['Remun. Líquida']), 0),
      rows: payrollRows.length,
      available: payrollRows.length > 0 ? 1 : 0,
      thirteenthGross,
      thirteenthAvailable: thirteenthRows.length > 0 ? 1 : 0,
    }
    const serverValues = {
      active: active.size,
      gross: payrollValues.gross,
      admissions: movements('Data de Admissão'),
      departures: movements('Data de Demissão'),
      available: active.size > 0 && payrollRows.length > 0 ? 1 : 0,
    }
    for (const [metricKey, metricValue] of Object.entries(payrollValues)) monthlyMetrics.push({ collection: 'payroll', year, month, metricKey, metricValue })
    for (const [metricKey, metricValue] of Object.entries(serverValues)) monthlyMetrics.push({ collection: 'servers', year, month, metricKey, metricValue })
  }
}

console.log(JSON.stringify({ mode: dryRun ? 'dry-run' : 'apply', versionId, snapshotAt, fileCount: records.length, rowCount: totalRows, metricCount: monthlyMetrics.length, manifestSha256 }, null, 2))
if (dryRun) {
  console.log('Nenhuma alteração remota foi feita. Autentique o CLI cf e use --apply para sincronizar D1 e R2.')
  process.exit(0)
}

const missing = requiredEnv.filter((key) => !process.env[key])
if (missing.length) throw new Error(`Variáveis de ambiente obrigatórias ausentes: ${missing.join(', ')}`)

const uploadWithConcurrency = async (items, concurrency, task) => {
  let index = 0
  let completed = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++]
      await task(item)
      completed += 1
      if (completed % 50 === 0 || completed === items.length) console.log(`R2: ${completed}/${items.length} arquivos enviados.`)
    }
  })
  await Promise.all(workers)
}

const syncId = randomUUID()
const maxNewRows = Number(process.env.DATASET_SYNC_MAX_NEW_ROWS ?? 75000)
if (!Number.isInteger(maxNewRows) || maxNewRows < 1) throw new Error('DATASET_SYNC_MAX_NEW_ROWS deve ser um inteiro positivo.')
const syncUrl = process.env.DATASET_SYNC_URL.replace(/\/$/, '')
const syncRequest = async (body) => {
  const response = await fetch(syncUrl, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.DATASET_SYNC_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  })
  const rawPayload = await response.text()
  let payload = rawPayload
  try { payload = JSON.parse(rawPayload) } catch {}
  if (!response.ok) throw new Error(`Worker de sincronização retornou HTTP ${response.status}: ${typeof payload === 'string' ? payload : JSON.stringify(payload).slice(0, 800)}`)
  return payload
}

try {
  await fs.mkdir(path.dirname(manifestPath), { recursive: true })
  await fs.writeFile(manifestPath, manifestJson, 'utf8')
  const skipR2 = process.argv.includes('--skip-r2')
  if (skipR2 && !process.argv.includes('--apply')) throw new Error('--skip-r2 só pode ser usado junto com --apply.')
  if (!skipR2) await uploadWithConcurrency(records, 8, async (record) => {
    record.r2Key = `snapshots/${versionId}/${record.collection}/${record.relativePath}`
    await execFileAsync(process.execPath, [cfCliPath, 'r2', 'objects', 'put', record.r2Key, '--bucket-name', process.env.R2_BUCKET_NAME, '--file', record.filePath, '--content-type', 'text/csv; charset=utf-8'], { cwd: root, maxBuffer: 1024 * 1024 })
  })
  else records.forEach((record) => { record.r2Key = `snapshots/${versionId}/${record.collection}/${record.relativePath}` })
  const manifestKey = `snapshots/${versionId}/manifest.json`
  if (!skipR2) await execFileAsync(process.execPath, [cfCliPath, 'r2', 'objects', 'put', manifestKey, '--bucket-name', process.env.R2_BUCKET_NAME, '--file', manifestPath, '--content-type', 'application/json'], { cwd: root, maxBuffer: 1024 * 1024 })

  console.log(`Preparando sincronização autenticada (${Buffer.byteLength(JSON.stringify({ action: 'start', versionId, syncId, monthlyMetrics }))} bytes no manifesto de métricas).`)
  await syncRequest({ action: 'start', versionId, syncId, monthlyMetrics })
  let importedFiles = 0
  let importedRowsThisRun = 0
  let deferredFiles = 0
  for (const record of records) {
    const result = await syncRequest({ action: 'file', versionId, syncId, collection: record.collection, relativePath: record.relativePath,
      remainingRows: Math.max(0, maxNewRows - importedRowsThisRun) })
    importedFiles += 1
    if (result.deferred) deferredFiles += 1
    if (result.imported && !result.skipped) importedRowsThisRun += record.rows.length
    if (importedFiles % 25 === 0 || importedFiles === records.length) console.log(`D1 via Worker: ${importedFiles}/${records.length} arquivos conferidos, ${importedRowsThisRun} linhas novas nesta execução.`)
  }
  if (deferredFiles > 0) {
    await syncRequest({ action: 'pause', versionId, syncId, maxNewRows })
    console.log(`Carga pausada com segurança após ${importedRowsThisRun} linhas novas, com ${deferredFiles} arquivos pendentes. Execute novamente depois para continuar e ativar a versão somente após a validação completa.`)
    process.exitCode = 0
  } else {
  const finalized = await syncRequest({ action: 'finalize', versionId, syncId })
  console.log(`Versão ${versionId} íntegra e ativa. ${finalized.file_count} arquivos, ${finalized.row_count} linhas e ${finalized.metricCount} métricas. CSVs originais preservados no R2.`)
  }
} catch (error) {
  const message = String(error?.message ?? error)
  if (/daily_write_limit|exceeded D1's free tier daily row write limit/i.test(message)) {
    console.warn('Carga pausada pela cota diária gratuita do D1. Nenhum snapshot incompleto foi ativado. Execute novamente o script de retomada após a renovação da cota.')
    process.exitCode = 75
  } else {
    throw error
  }
} finally {
  await fs.rm(manifestPath, { force: true })
}
