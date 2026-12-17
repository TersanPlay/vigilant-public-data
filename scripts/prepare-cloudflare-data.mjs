import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'csv-parse/sync'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const publicData = path.join(root, 'public', 'data')
const datasets = {
  payroll: 'Folha-de-pagamento_2015-2026_CSV',
  thirteenth: 'Folha-de-pagamento_13o_2015-2026_CSV',
  servers: 'Servidores-e-Vereadores_2015-2026_CSV',
}
const snapshotAt = '2026-12-14T00:00:00-03:00'
const number = (value) => {
  const normalized = String(value ?? '').replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}
const readRows = async (file) => {
  try {
    const raw = await fs.readFile(file, 'utf8')
    if (raw.trim() === 'A' || !raw.trim()) return []
    return parse(raw, { columns: true, skip_empty_lines: true, bom: true, relax_quotes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}
const grossAmount = (row) => number(row['Venc. Referência']) + number(row['Gratificações']) + number(row['Gratif. Pessoais']) + number(row['Auxílios']) + number(row['Férias'])

const csvFiles = async (directory) => {
  const files = []
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await csvFiles(fullPath))
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.csv')) files.push(fullPath)
  }
  return files
}

await fs.mkdir(publicData, { recursive: true })

for (const collection of ['payroll', 'thirteenth']) {
  const source = path.join(root, datasets[collection])
  const destination = path.join(publicData, datasets[collection])
  await fs.mkdir(destination, { recursive: true })
  for (const file of await csvFiles(source)) {
    const relative = path.relative(source, file)
    const target = path.join(destination, relative)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.copyFile(file, target)
  }
}

const payrollHistory = []
const serverHistory = []
for (let year = 2015; year <= 2026; year += 1) {
  const thirteenthFile = path.join(root, datasets.thirteenth, String(year), `Folha-de-pagamento_13o_${year}.csv`)
  const thirteenthRows = await readRows(thirteenthFile)
  const thirteenthGross = thirteenthRows.reduce((total, row) => total + grossAmount(row), 0)

  for (let month = 1; month <= 12; month += 1) {
    const monthKey = `${year}-${String(month).padStart(2, '0')}`
    const payrollFile = path.join(root, datasets.payroll, String(year), `Folha-de-pagamento_${monthKey}.csv`)
    const serverFile = path.join(root, datasets.servers, String(year), `Servidores-e-Vereadores_${monthKey}.csv`)
    const [payrollRows, serverRows] = await Promise.all([readRows(payrollFile), readRows(serverFile)])
    const serverActive = new Map()
    const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
    const periodKey = `${year}-${String(month).padStart(2, '0')}`
    const movements = (field) => new Set(serverRows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[field] ?? '') && row[field].slice(0, 7) === periodKey).map((row) => `${row['Matrícula']}|${row[field]}`)).size

    for (const row of serverRows) {
      const key = String(row['Matrícula'] ?? '')
      const demissao = row['Data de Demissão'] ?? ''
      if (key && !serverActive.has(key) && (!/^\d{4}-\d{2}-\d{2}$/.test(demissao) || demissao > periodEnd)) serverActive.set(key, row)
    }

    payrollHistory.push({
      year,
      month,
      gross: payrollRows.reduce((total, row) => total + grossAmount(row), 0),
      net: payrollRows.reduce((total, row) => total + number(row['Remun. Líquida']), 0),
      rows: payrollRows.length,
      available: payrollRows.length > 0,
      thirteenthGross,
      thirteenthAvailable: thirteenthRows.length > 0,
    })
    serverHistory.push({
      year,
      month,
      active: serverActive.size,
      gross: payrollRows.reduce((total, row) => total + grossAmount(row), 0),
      admissions: movements('Data de Admissão'),
      departures: movements('Data de Demissão'),
      available: serverActive.size > 0 && payrollRows.length > 0,
    })
  }
}
await fs.writeFile(path.join(publicData, 'payroll-history.json'), JSON.stringify({ snapshotAt, months: payrollHistory }), 'utf8')
await fs.writeFile(path.join(publicData, 'servers-history.json'), JSON.stringify({ snapshotAt, months: serverHistory }), 'utf8')

const serverSource = path.join(root, datasets.servers)
const serverFiles = await csvFiles(serverSource)
const bundle = { snapshotAt, files: {} }
for (const file of serverFiles) {
  const relative = path.relative(serverSource, file).split(path.sep).join('/')
  bundle.files[relative] = await fs.readFile(file, 'utf8')
}
await fs.writeFile(path.join(publicData, 'servers-bundle.json'), JSON.stringify(bundle), 'utf8')

const totalBytes = Object.values(bundle.files).reduce((total, contents) => total + Buffer.byteLength(contents), 0)
console.log(`Cloudflare dataset ready: ${serverFiles.length} server CSVs bundled (${(totalBytes / 1024 / 1024).toFixed(1)} MiB raw).`)
