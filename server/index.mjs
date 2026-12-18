import express from 'express'
import { AsyncLocalStorage } from 'node:async_hooks'
import { parse } from 'csv-parse/sync'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getActiveDatasetVersion, hasDatasetFile, readDatasetRows, readMonthlyMetrics } from './d1-dataset-store.mjs'
import { advanceProgressiveList, isTransientSourceFailure } from './progressive-list.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const app = express()
const port = Number(process.env.PORT || 4174)
const requestContext = new AsyncLocalStorage()
const maxSaplRequestBudgetUnits = 32
let datasetAssetFetcher = null
let serverDatasetBundlePromise = null
let legislationCatalogStore = null

export { app, port }

export const setDatasetAssetFetcher = (fetcher) => {
  datasetAssetFetcher = typeof fetcher === 'function' ? fetcher : null
}

export const setLegislationCatalogStore = (store) => {
  legislationCatalogStore = store && typeof store.readSnapshot === 'function' ? store : null
}

export const runWithWorkerRequestContext = (request, callback, waitUntil) => requestContext.run({
  saplRequests: 0,
  saplBudgetUnits: 0,
  saplCacheHits: 0,
  saplCacheStale: 0,
  origin: new URL(request.url).origin,
  waitUntil: typeof waitUntil === 'function' ? waitUntil : null,
}, callback)

const collections = {
  payroll: path.join(root, 'Folha-de-pagamento_2015-2026_CSV'),
  thirteenth: path.join(root, 'Folha-de-pagamento_13o_2015-2026_CSV'),
  servers: path.join(root, 'Servidores-e-Vereadores_2015-2026_CSV'),
}

const cache = new Map()
const maxCachedSourceFiles = 32
const cacheSourceText = (key, entry) => {
  if (cache.has(key)) cache.delete(key)
  while (cache.size >= maxCachedSourceFiles) cache.delete(cache.keys().next().value)
  cache.set(key, entry)
}
const historyCache = new Map()
const cabinetHistoryCache = new Map()
const qddExecutionCache = new Map()
const qddExecutionInFlight = new Map()
const qddExecutionDetailCache = new Map()
const qddMovementCache = new Map()
let qddExerciseSourcesCache = null
const qddExecutionCacheTtlMs = 5 * 60 * 1000
const qddExpenseNames = {
  '3.1.90.11.00': 'Vencimentos e vantagens fixas',
  '3.3.90.46.00': 'Auxílio-alimentação',
  '3.3.90.39.00': 'Serviços de terceiros — pessoa jurídica',
  '3.1.90.13.00': 'Obrigações patronais',
  '3.3.90.30.00': 'Material de consumo',
  '3.3.90.35.00': 'Serviços de consultoria',
  '3.3.90.33.00': 'Passagens e despesas com locomoção',
}
const serverDatasetBundlePath = '/data/servers-bundle.json'
const preparedPayrollHistoryPath = '/data/payroll-history.json'
const preparedServerHistoryPath = '/data/servers-history.json'
const preparedHistoryBundlePromises = new Map()
const readPreparedHistory = async (assetPath) => {
  if (!datasetAssetFetcher) return null
  if (!preparedHistoryBundlePromises.has(assetPath)) preparedHistoryBundlePromises.set(assetPath, (async () => {
    const response = await datasetAssetFetcher(assetPath)
    if (!response.ok) throw new Error(`Resumo histórico indisponível (HTTP ${response.status}).`)
    return response.json()
  })().catch((error) => {
    preparedHistoryBundlePromises.delete(assetPath)
    throw error
  }))
  return preparedHistoryBundlePromises.get(assetPath)
}
const isServerDataset = (file) => {
  const relative = path.relative(collections.servers, file)
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
}
const serverDatasetKey = (file) => path.relative(collections.servers, file).split(path.sep).join('/')
const readServerDatasetBundle = async () => {
  if (!serverDatasetBundlePromise) {
    serverDatasetBundlePromise = (async () => {
      const response = await datasetAssetFetcher(serverDatasetBundlePath)
      if (!response.ok) throw new Error(`Pacote de dados históricos de servidores indisponível (HTTP ${response.status}).`)
      return response.json()
    })().catch((error) => {
      serverDatasetBundlePromise = null
      throw error
    })
  }
  return serverDatasetBundlePromise
}
const datasetAssetPath = (file) => {
  if (isServerDataset(file)) return serverDatasetBundlePath
  for (const base of Object.values(collections)) {
    const relative = path.relative(base, file)
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      return `/data/${path.basename(base)}/${relative.split(path.sep).map(encodeURIComponent).join('/')}`
    }
  }
  return null
}

const datasetExists = async (file) => {
  for (const [collection, base] of Object.entries(collections)) {
    const relativePath = path.relative(base, file)
    if (relativePath && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)) {
      const exists = await hasDatasetFile({ collection, relativePath })
      if (exists !== null) return exists
      break
    }
  }
  const assetPath = datasetAssetPath(file)
  if (datasetAssetFetcher && assetPath) {
    if (isServerDataset(file)) {
      const bundle = await readServerDatasetBundle()
      return Object.hasOwn(bundle.files ?? {}, serverDatasetKey(file))
    }
    const response = await datasetAssetFetcher(assetPath, { method: 'HEAD' })
    return response.ok && !response.headers.get('content-type')?.includes('text/html')
  }
  await fs.access(file)
  return true
}

const text = async (file) => {
  const assetPath = datasetAssetPath(file)
  if (datasetAssetFetcher && assetPath) {
    const hit = cache.get(file)
    if (hit) return hit.value
    if (isServerDataset(file)) {
      const bundle = await readServerDatasetBundle()
      const value = bundle.files?.[serverDatasetKey(file)]
      if (typeof value !== 'string') throw new Error(`Arquivo de dados não encontrado: ${path.basename(file)}`)
      cacheSourceText(file, { mtime: 0, value })
      return value
    }
    const response = await datasetAssetFetcher(assetPath)
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error(`Arquivo de dados não encontrado: ${path.basename(file)}`)
    const value = await response.text()
    cacheSourceText(file, { mtime: 0, value })
    return value
  }
  const stat = await fs.stat(file)
  const hit = cache.get(file)
  if (hit?.mtime === stat.mtimeMs) return hit.value
  const value = await fs.readFile(file, 'utf8')
  cacheSourceText(file, { mtime: stat.mtimeMs, value })
  return value
}

const csv = async (file) => {
  for (const [collection, base] of Object.entries(collections)) {
    const relativePath = path.relative(base, file)
    if (relativePath && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)) {
      const rows = await readDatasetRows({ collection, relativePath })
      if (rows !== null) return rows
      break
    }
  }
  const raw = await text(file)
  if (raw.trim() === 'A' || !raw.trim()) return []
  return parse(raw, { columns: true, skip_empty_lines: true, bom: true, relax_quotes: true })
}

const number = (value) => {
  const normalized = String(value ?? '').replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
const cabinetLotacaoAliases = { 'sadisvam dos santos pereira': ['sadisvan'] }
const integer = (value, fallback, min, max) => {
  const parsed = Number.parseInt(String(value), 10)
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback
}
const period = (query) => ({
  year: integer(query.year, 2026, 2015, 2026),
  month: integer(query.month, 11, 1, 13),
})

const serverFile = (year, month) => path.join(collections.servers, String(year), `Servidores-e-Vereadores_${year}-${String(month).padStart(2, '0')}.csv`)
const payrollFile = (year, month) => path.join(collections.payroll, String(year), `Folha-de-pagamento_${year}-${String(month).padStart(2, '0')}.csv`)
const thirteenthFile = (year) => path.join(collections.thirteenth, String(year), `Folha-de-pagamento_13o_${year}.csv`)

const payrollLotacaoMap = async (year, month, payrollRows = null) => {
  const [serverRows, sourceRows] = await Promise.all([
    csv(serverFile(year, month)),
    payrollRows ? Promise.resolve(payrollRows) : csv(payrollFile(year, month)),
  ])
  const payrollKeys = new Set(sourceRows.map((row) => String(row['Matrícula'] ?? '')))
  const grouped = new Map()
  for (const row of serverRows) {
    const key = String(row['Matrícula'] ?? '')
    if (!payrollKeys.has(key)) continue
    if (!grouped.has(key)) grouped.set(key, new Set())
    if (row['Lotação']) grouped.get(key).add(row['Lotação'])
  }
  return new Map([...grouped].map(([key, values]) => [key, values.size === 1 ? [...values][0] : null]))
}

const thirteenthLotacaoMap = async (payrollRows, year) => {
  const payrollKeys = new Set(payrollRows.map((row) => String(row['Matrícula'] ?? '')))
  const latestByPerson = new Map()
  const sourceMonths = new Set()

  // Usa dezembro do ano selecionado como primeira referência. Quando essa
  // competência ainda não foi publicada, busca o registro mais recente de
  // cada matrícula nos meses anteriores do mesmo ano.
  for (let month = 12; month >= 1; month -= 1) {
    const rows = await csv(serverFile(year, month))
    for (const row of rows) {
      const key = String(row['Matrícula'] ?? '')
      const lotacao = row['Lotação']
      if (payrollKeys.has(key) && lotacao && !latestByPerson.has(key)) {
        latestByPerson.set(key, lotacao)
        sourceMonths.add(month)
      }
    }
  }

  return { lots: latestByPerson, sourceMonths: [...sourceMonths] }
}

const paginate = (rows, query) => {
  const page = integer(query.page, 1, 1, 100000)
  const pageSize = integer(query.pageSize, 20, 10, 100)
  const start = (page - 1) * pageSize
  return { page, pageSize, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / pageSize)), rows: rows.slice(start, start + pageSize) }
}

const filterRows = (rows, query) => {
  const q = normalize(query.q)
  const cargo = normalize(query.cargo)
  const lotacao = normalize(query.lotacao)
  const vinculo = normalize(query.vinculo)
  const movement = ['admissions', 'departures'].includes(query.movement) ? query.movement : ''
  const movementPeriod = `${integer(query.year, 2026, 2015, 2026)}-${String(integer(query.month, 11, 1, 12)).padStart(2, '0')}`
  return rows.filter((row) => {
    const haystack = normalize(`${row.nome} ${row.matricula} ${row.cargo} ${row.lotacao ?? ''}`)
    const movementDate = movement === 'admissions' ? row.admissao : movement === 'departures' ? row.demissao : ''
    return (!q || haystack.includes(q)) && (!cargo || normalize(row.cargo) === cargo) && (!lotacao || normalize(row.lotacao) === lotacao) && (!vinculo || normalize(row.vinculo) === vinculo) && (!movement || (typeof movementDate === 'string' && movementDate.slice(0, 7) === movementPeriod))
  })
}
const distinctPeople = (rows) => {
  const groups = new Map()
  for (const row of rows) {
    if (!row.matricula) continue
    if (!groups.has(row.matricula)) groups.set(row.matricula, [])
    groups.get(row.matricula).push(row)
  }
  return [...groups].map(([matricula, group]) => {
    const resolve = (key, fallback) => {
      const values = [...new Set(group.map((row) => row[key]).filter(Boolean))]
      return values.length === 1 ? values[0] : values.length > 1 ? fallback : ''
    }
    return { ...group[0], matricula, nome: resolve('nome', 'Nome não identificado'), cargo: resolve('cargo', 'Cargo não identificado'), lotacao: resolve('lotacao', 'Lotação não identificada'), vinculo: resolve('vinculo', 'Vínculo não identificado'), funcao: resolve('funcao', 'Função não identificada'), admissao: resolve('admissao', ''), demissao: resolve('demissao', '') }
  })
}
const sendCsv = (res, filename, columns, rows) => {
  const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const content = [columns.map(([, title]) => cell(title)).join(';'), ...rows.map((row) => columns.map(([key]) => cell(row[key])).join(';'))].join('\r\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send(`\uFEFF${content}`)
}

app.disable('x-powered-by')
app.use((req, _res, next) => {
  const inherited = requestContext.getStore()
  requestContext.run({
    ...inherited,
    saplRequests: 0,
    saplBudgetUnits: inherited?.saplBudgetUnits ?? 0,
    saplCacheHits: inherited?.saplCacheHits ?? 0,
    saplCacheStale: inherited?.saplCacheStale ?? 0,
    origin: inherited?.origin ?? `${req.protocol}://${req.get('host')}`,
    waitUntil: inherited?.waitUntil ?? null,
  }, next)
})
app.use((_, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'")
  next()
})
app.use((req, res, next) => {
  const startedAt = Date.now()
  res.on('finish', () => {
    if (!req.path.startsWith('/api/')) return
    const requestMetrics = requestContext.getStore()
    console.log(JSON.stringify({
      event: 'http_request',
      route: req.path,
      method: req.method,
      status: res.statusCode,
      duration_ms: Date.now() - startedAt,
      sapl_requests: requestMetrics?.saplRequests ?? 0,
      sapl_budget_units: requestMetrics?.saplBudgetUnits ?? 0,
      sapl_cache_hits: requestMetrics?.saplCacheHits ?? 0,
      sapl_cache_stale: requestMetrics?.saplCacheStale ?? 0,
      dataset_snapshot_at: process.env.DATASET_SNAPSHOT_AT ?? null,
    }))
  })
  next()
})

const qddMonthLabels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const qddNumber = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const normalized = String(value ?? '').trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}
const qddSources = [
  { code: '45071590', years: [2011, 2017], label: 'Portal ASPEC · exercício 2011–2017' },
  { code: '45079590', years: [2018, 2022], label: 'Portal ASPEC · exercício 2018–2022' },
  { code: '45079589', years: [2023, 2026], label: 'Portal ASPEC · exercício 2023–2026' },
]
const qddSourceUrl = (code) => `https://www.governotransparente.com.br/transparencia/${code}/consulta/consolidada/empenho?clean=false`
const qddApiJson = async (url, timeout = 25000) => {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Referer: 'https://www.governotransparente.com.br/',
    },
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw new Error(`API ASPEC respondeu HTTP ${response.status}`)
  const value = await response.json()
  if (value && !Array.isArray(value) && value.error) throw new Error(String(value.error))
  return value
}
const fetchQddExerciseSources = async () => {
  if (qddExerciseSourcesCache && Date.now() - qddExerciseSourcesCache.cachedAt < 60 * 60 * 1000) return qddExerciseSourcesCache.value
  const results = await Promise.allSettled(qddSources.map(async (source) => {
    const exercises = await qddApiJson(`https://www.governotransparente.com.br/transparencia/api/v1/json/exercicios/${source.code}`)
    if (!Array.isArray(exercises)) throw new Error(`A lista de exercícios da fonte ${source.code} está indisponível`)
    return { source, exercises }
  }))
  const groups = results.filter((result) => result.status === 'fulfilled').map((result) => result.value)
  if (!groups.length) throw new Error('As fontes oficiais de exercícios estão indisponíveis')
  const byYear = new Map()
  for (const { source, exercises } of groups) {
    for (const exercise of exercises) {
      const year = Number.parseInt(String(exercise.nome), 10)
      if (year < source.years[0] || year > source.years[1]) continue
      // A entidade do período mais recente é a referência canônica para 2023.
      byYear.set(year, { year, exerciseId: Number(exercise.id), sourceEntityCode: source.code, sourceLabel: source.label, sourceUrl: qddSourceUrl(source.code) })
    }
  }
  const value = [...byYear.values()].sort((a, b) => a.year - b.year)
  if (!value.length) throw new Error('A fonte oficial não informou exercícios disponíveis')
  qddExerciseSourcesCache = { cachedAt: Date.now(), value }
  return value
}
const qddDateToIso = (value) => {
  const text = String(value ?? '').trim()
  const brazilian = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (brazilian) return `${brazilian[3]}-${brazilian[2]}-${brazilian[1]}`
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''
}
const qddCleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
const qddNatureCode = (value) => String(value ?? '').match(/\d+(?:\.\d+){2,}/)?.[0] ?? ''

const qddMovementKinds = [
  { key: 'liquidations', endpoint: 'liquidacoesdesporc', label: 'Liquidações do exercício' },
  { key: 'payments', endpoint: 'pagamentos', label: 'Pagamentos do exercício' },
  { key: 'restLiquidations', endpoint: 'liquidacoesrestpag', label: 'Liquidações de restos a pagar' },
  { key: 'restPayments', endpoint: 'pagamentosrestpag', label: 'Pagamentos de restos a pagar' },
]
const qddMapMovement = (row, kind) => ({
  kind,
  date: qddDateToIso(row.dataMovimento),
  document: qddCleanText(row.numeroLiquidacao ?? row.numeroDocumento ?? row.numeroEmpenho),
  supplier: qddCleanText(row.credor),
  amount: qddNumber(row.valor),
  registrationStatus: qddCleanText(row.registro) || 'Situação não informada',
  id: Number(row.idLiquidacao ?? row.idPagamento) || null,
  idEmpenho: Number(row.idEmpenho) || null,
  invoiceType: qddCleanText(row.tipoNF),
  invoiceNumber: qddCleanText(row.numeroNF),
  invoiceSeries: qddCleanText(row.serieNF),
  invoiceDate: qddDateToIso(row.emissaoNF),
})
const fetchQddMovementKind = async (source, year, kind, startDate, endDate) => {
  const key = `${source.sourceEntityCode}:${source.exerciseId}:${year}:${kind.key}`
  const cached = qddMovementCache.get(key)
  if (cached && Date.now() - cached.cachedAt < 60 * 60 * 1000) return cached.value
  const base = 'https://www.governotransparente.com.br/transparencia/api/v1/json'
  const params = new URLSearchParams({ exer: String(source.exerciseId), inicio: startDate, fim: endDate })
  try {
    const count = await qddApiJson(`${base}/${kind.endpoint}/${source.sourceEntityCode}/count?${params}`)
    const total = Number(count?.totalDeRegistros)
    if (!Number.isFinite(total) || total < 0) throw new Error('A API não retornou uma contagem válida')
    const pageSize = 100
    const pages = Array.from({ length: Math.ceil(total / pageSize) }, (_, index) => index + 1)
    const batches = []
    for (let index = 0; index < pages.length; index += 4) {
      batches.push(...await Promise.all(pages.slice(index, index + 4).map(async (page) => {
        const pageParams = new URLSearchParams(params)
        pageParams.set('page', String(page))
        pageParams.set('pagesize', String(pageSize))
        const items = await qddApiJson(`${base}/${kind.endpoint}/${source.sourceEntityCode}?${pageParams}`)
        if (!Array.isArray(items)) throw new Error('A API retornou uma página inválida')
        return items.map((item) => qddMapMovement(item, kind.key))
      })))
    }
    const movements = batches.flat()
    if (movements.length !== total) throw new Error(`A consulta retornou ${movements.length} de ${total} registros`)
    const value = { key: kind.key, label: kind.label, available: true, total, movements }
    qddMovementCache.set(key, { cachedAt: Date.now(), value })
    return value
  } catch (error) {
    return { key: kind.key, label: kind.label, available: false, total: null, movements: [], error: error.message }
  }
}
const fetchQddMovementLedger = async (source, year, startDate, endDate) => {
  const results = await Promise.all(qddMovementKinds.map((kind) => fetchQddMovementKind(source, year, kind, startDate, endDate)))
  const byExpenseId = new Map()
  for (const result of results) for (const movement of result.movements) {
    if (!movement.idEmpenho) continue
    if (!byExpenseId.has(movement.idEmpenho)) byExpenseId.set(movement.idEmpenho, [])
    byExpenseId.get(movement.idEmpenho).push(movement)
  }
  return {
    byExpenseId,
    status: results.map(({ key, label, available, total, error }) => ({ key, label, available, total, ...(error ? { error } : {}) })),
  }
}

const fetchQddHistoricalExecution = async (year) => {
  const sources = await fetchQddExerciseSources()
  const source = sources.find((item) => item.year === year)
  if (!source) throw new Error(`A fonte oficial não disponibilizou o exercício ${year}`)
  const startDate = `01/01/${year}`
  const endDate = year === new Date().getFullYear()
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date())
    : `31/12/${year}`
  const params = new URLSearchParams({ exer: String(source.exerciseId), inicio: startDate, fim: endDate })
  const base = 'https://www.governotransparente.com.br/transparencia/api/v1/json'
  const countResult = await qddApiJson(`${base}/empenhos/${source.sourceEntityCode}/count?${params}`)
  const totalRecords = Number(countResult?.totalDeRegistros)
  if (!Number.isFinite(totalRecords) || totalRecords < 0) throw new Error(`A API não retornou uma contagem válida para ${year}`)
  const pageSize = 100
  const pageCount = Math.ceil(totalRecords / pageSize)
  const pages = await Promise.all(Array.from({ length: pageCount }, async (_, index) => {
    const pageParams = new URLSearchParams(params)
    pageParams.set('page', String(index + 1))
    pageParams.set('pagesize', String(pageSize))
    const rows = await qddApiJson(`${base}/empenhos/${source.sourceEntityCode}?${pageParams}`)
    if (!Array.isArray(rows)) throw new Error(`A API retornou uma página inválida do exercício ${year}`)
    return rows
  }))
  const rows = pages.flat()
  if (rows.length !== totalRecords) throw new Error(`A consulta do exercício ${year} retornou ${rows.length} de ${totalRecords} registros. Tente atualizar novamente.`)

  const totals = { committed: 0, liquidated: 0, paid: 0 }
  const months = Array.from({ length: 12 }, (_, index) => ({ month: qddMonthLabels[index], value: 0 }))
  const natureMap = new Map()
  let latestTransactionDate = ''
  const expenseRecords = rows.map((row) => {
    const status = qddCleanText(row.registro) || 'Situação não informada'
    const multiplier = /anulad/i.test(status) ? -1 : 1
    const committed = qddNumber(row.valor)
    const liquidated = qddNumber(row.totalLiquidado)
    const paid = qddNumber(row.totalPago)
    const date = qddDateToIso(row.dataMovimento)
    if (date > latestTransactionDate) latestTransactionDate = date
    if (date.startsWith(`${year}-`)) {
      const monthIndex = Number(date.slice(5, 7)) - 1
      if (monthIndex >= 0 && monthIndex < 12) months[monthIndex].value += committed * multiplier
    }
    totals.committed += committed * multiplier
    // Anulação reverte o empenho, mas não apaga liquidações ou pagamentos já registrados.
    totals.liquidated += liquidated
    totals.paid += paid

    const nature = qddCleanText(row.naturezaDaDespesa)
    const natureCode = qddNatureCode(nature)
    const key = natureCode || nature || 'Classificação não informada'
    const expenseType = natureMap.get(key) ?? {
      code: natureCode,
      name: qddExpenseNames[natureCode] ?? (nature.replace(/^\d+(?:\.\d+)*\s*-\s*/, '') || 'Classificação não informada'),
      records: 0,
      committed: 0,
      liquidated: 0,
      paid: 0,
    }
    expenseType.records += 1
    expenseType.committed += committed * multiplier
    expenseType.liquidated += liquidated
    expenseType.paid += paid
    natureMap.set(key, expenseType)

    return {
      id: Number(row.idEmpenho) || null,
      number: qddCleanText(row.numeroEmpenho ?? row.numeroDocumento),
      date,
      supplier: qddCleanText(row.credor),
      description: '',
      nature,
      natureCode,
      committed,
      liquidated,
      paid,
      registrationStatus: status,
      multiplier,
      cnpjCpf: qddCleanText(row.cnpjcpf),
      modality: qddCleanText(row.modalidadeLicitacao),
      function: '',
      subfunction: '',
      program: '',
      activity: '',
      classification: '',
      fundingSource: '',
      sourceEntityCode: source.sourceEntityCode,
      exerciseId: source.exerciseId,
    }
  })
  const movementLedger = await fetchQddMovementLedger(source, year, startDate, endDate)
  for (const record of expenseRecords) record.movements = record.id ? movementLedger.byExpenseId.get(record.id) ?? [] : []
  return {
    year,
    checkedAt: new Date().toISOString(),
    latestTransactionDate,
    records: rows.length,
    cancelledRecords: expenseRecords.filter((record) => record.multiplier < 0).length,
    ...totals,
    monthlyCommitments: months,
    paidNatureCount: [...natureMap.values()].filter((item) => item.paid > 0).length,
    expenseTypes: [...natureMap.values()].filter((item) => item.paid > 0).sort((a, b) => b.paid - a.paid).slice(0, 7),
    expenseRecords,
    sourceEntityCode: source.sourceEntityCode,
    sourceLabel: source.sourceLabel,
    sourceUrl: source.sourceUrl,
    detailEndpointAvailable: true,
    includesCancelledRecords: true,
    movementEndpoints: movementLedger.status,
  }
}

const fetchQddExpenseDetail = async (year, id) => {
  const sources = await fetchQddExerciseSources()
  const source = sources.find((item) => item.year === year)
  if (!source) throw new Error(`A fonte oficial não disponibilizou o exercício ${year}`)
  const key = `${source.sourceEntityCode}:${source.exerciseId}:${id}`
  const cached = qddExecutionDetailCache.get(key)
  if (cached && Date.now() - cached.cachedAt < 60 * 60 * 1000) return cached.value
  const value = await qddApiJson(`https://www.governotransparente.com.br/transparencia/api/v1/json/empenho/detalhe/${source.sourceEntityCode}/${source.exerciseId}/${id}`)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('A fonte não retornou os detalhes deste empenho')
  const detail = {
    issueDate: qddDateToIso(value.data),
    type: qddCleanText(value.tipo),
    number: qddCleanText(value.numero),
    supplier: qddCleanText(value.credor),
    cnpjCpf: qddCleanText(value.cnpjcpf),
    unit: qddCleanText(value.unidadeOrcamentaria),
    function: qddCleanText(value.funcao),
    subfunction: qddCleanText(value.subFuncao),
    program: qddCleanText(value.programa),
    activity: qddCleanText(value.atividade),
    classification: qddCleanText(value.classificacaoEconomica),
    nature: qddCleanText(value.naturezaDaDespesa),
    modality: qddCleanText(value.modalidade),
    registrationStatus: qddCleanText(value.registro),
    description: qddCleanText(value.historico),
    fundingSource: qddCleanText(value.fonteDeRecurso),
    sourceEntityCode: source.sourceEntityCode,
    sourceLabel: source.sourceLabel,
    sourceUrl: source.sourceUrl,
  }
  qddExecutionDetailCache.set(key, { cachedAt: Date.now(), value: detail })
  return detail
}

const fetchQddExecution = async (year) => {
  const cached = qddExecutionCache.get(year)
  if (cached && Date.now() - cached.cachedAt < qddExecutionCacheTtlMs) return { ...cached.value, cacheStatus: 'cached' }
  const currentRequest = qddExecutionInFlight.get(year)
  if (currentRequest) return currentRequest

  const request = (async () => {
    try {
      if (year < 2026) {
        const value = await fetchQddHistoricalExecution(year)
        qddExecutionCache.set(year, { cachedAt: Date.now(), value })
        return { ...value, cacheStatus: 'fresh' }
      }
      const shortYear = String(year).slice(-2)
      const endDate = year === new Date().getFullYear()
        ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date())
        : `31/12/${year}`
      const url = new URL(`https://www.governotransparente.com.br/app/portal/api/v1/json/despesa/consolidada/empenho/45079589`)
      url.search = new URLSearchParams({ ano: shortYear, limit: '-1', inicio: `01/01/${year}`, fim: endDate }).toString()
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json, text/plain, */*',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Referer: 'https://www.governotransparente.com.br/transparencia/45079589/consulta/consolidada/empenho?clean=false',
        },
        signal: AbortSignal.timeout(20000),
      })
      if (!response.ok) throw new Error(`Fonte ASPEC respondeu HTTP ${response.status}`)
      const rows = await response.json()
      if (!Array.isArray(rows)) throw new Error('A resposta da fonte ASPEC não contém uma lista de lançamentos')
      const source = (await fetchQddExerciseSources()).find((item) => item.year === year)
      if (!source) throw new Error(`A fonte oficial não disponibilizou o exercício ${year}`)

      const totals = { committed: 0, liquidated: 0, paid: 0 }
      const months = Array.from({ length: 12 }, (_, index) => ({ month: qddMonthLabels[index], value: 0 }))
      const natureMap = new Map()
      let latestTransactionDate = ''
      for (const row of rows) {
        const committed = qddNumber(row.empenhado)
        const liquidated = qddNumber(row.liquidado)
        const paid = qddNumber(row.gasto)
        totals.committed += committed
        totals.liquidated += liquidated
        totals.paid += paid

        const transactionDate = String(row.data ?? '')
        if (transactionDate > latestTransactionDate) latestTransactionDate = transactionDate
        const monthNumber = Number(transactionDate.slice(5, 7))
        if (transactionDate.startsWith(`${year}-`) && monthNumber >= 1 && monthNumber <= 12) months[monthNumber - 1].value += committed

        const code = String(row.naturezaCodigo ?? '')
        const key = code || String(row.naturezaCodigoNome ?? row.natureza ?? 'Classificação não informada')
        const nature = natureMap.get(key) ?? {
          code,
          name: qddExpenseNames[code] ?? String(row.naturezaCodigoNome ?? row.natureza ?? 'Classificação não informada').replace(/^\d+(?:\.\d+)*\s*-\s*/, ''),
          records: 0,
          committed: 0,
          liquidated: 0,
          paid: 0,
        }
        nature.records += 1
        nature.committed += committed
        nature.liquidated += liquidated
        nature.paid += paid
        natureMap.set(key, nature)
      }

      const value = {
        year,
        checkedAt: new Date().toISOString(),
        latestTransactionDate,
        records: rows.length,
        ...totals,
        monthlyCommitments: months,
        paidNatureCount: [...natureMap.values()].filter((item) => item.paid > 0).length,
        expenseTypes: [...natureMap.values()].filter((item) => item.paid > 0).sort((a, b) => b.paid - a.paid).slice(0, 7),
        expenseRecords: rows.map((row) => ({
          id: Number(row.idEmpenho) || null,
          number: String(row.empenho ?? ''),
          date: String(row.data ?? ''),
          supplier: String(row.fornecedor ?? ''),
          description: String(row.historico ?? ''),
          nature: String(row.naturezaCodigoNome ?? row.natureza ?? ''),
          natureCode: String(row.naturezaCodigo ?? ''),
          committed: qddNumber(row.empenhado),
          liquidated: qddNumber(row.liquidado),
          paid: qddNumber(row.gasto),
          function: String(row.funcao ?? ''),
          subfunction: String(row.subfuncao ?? ''),
          fundingSource: String(row.fonteRecurso ?? ''),
          registrationStatus: 'Realizado',
          multiplier: 1,
          sourceEntityCode: '45079589',
          exerciseId: source.exerciseId,
        })),
        sourceEntityCode: '45079589',
        sourceLabel: 'Portal ASPEC · exercício 2023–2026',
        sourceUrl: qddSourceUrl('45079589'),
        detailEndpointAvailable: true,
        includesCancelledRecords: false,
      }
      const movementLedger = await fetchQddMovementLedger(source, year, `01/01/${year}`, endDate)
      for (const record of value.expenseRecords) record.movements = record.id ? movementLedger.byExpenseId.get(record.id) ?? [] : []
      value.movementEndpoints = movementLedger.status
      qddExecutionCache.set(year, { cachedAt: Date.now(), value })
      return { ...value, cacheStatus: 'fresh' }
    } catch (error) {
      if (cached) return { ...cached.value, cacheStatus: 'stale', refreshFailed: true }
      throw error
    } finally {
      qddExecutionInFlight.delete(year)
    }
  })()
  qddExecutionInFlight.set(year, request)
  return request
}

app.get('/api/qdd-execution-years', async (_req, res, next) => {
  try {
    const sources = await fetchQddExerciseSources()
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.json({ years: sources.map(({ year, sourceEntityCode, sourceLabel, sourceUrl }) => ({ year, sourceEntityCode, sourceLabel, sourceUrl })) })
  } catch (error) { next(error) }
})

app.get('/api/qdd-execution', async (req, res, next) => {
  try {
    const year = integer(req.query.year, 2026, 2011, 2026)
    const value = await fetchQddExecution(year)
    res.setHeader('Cache-Control', 'no-store')
    res.json(value)
  } catch (error) { next(error) }
})

app.get('/api/qdd-execution/:year/records/:id', async (req, res, next) => {
  try {
    const year = integer(req.params.year, 0, 2011, 2026)
    const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
    if (!year || !id) return res.status(400).json({ error: 'Ano e identificador do empenho são obrigatórios.' })
    const value = await fetchQddExpenseDetail(year, id)
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.json(value)
  } catch (error) { next(error) }
})

app.get('/api/meta', async (_req, res, next) => {
  try {
    const activeVersion = await getActiveDatasetVersion()
    const updatedAt = datasetAssetFetcher
      ? activeVersion?.snapshot_at || process.env.DATASET_SNAPSHOT_AT || null
      : new Date(Math.max(...(await Promise.all(Object.values(collections).map((dir) => fs.stat(dir)))).map((item) => item.mtimeMs))).toISOString()
    res.json({
      range: { from: 2015, to: 2026 },
      monthlyPeriods: 144,
      thirteenthPeriods: 12,
      serverPeriods: 144,
      updatedAt,
      source: 'Câmara Municipal de Parauapebas',
    })
  } catch (error) { next(error) }
})

app.get('/api/payroll', async (req, res, next) => {
  try {
    const { year, month } = period(req.query)
    const isThirteenth = month === 13
    const file = isThirteenth ? thirteenthFile(year) : payrollFile(year, month)
    const sourceRows = await csv(file)
    // O arquivo do 13º não traz lotação. Cruzamos as matrículas com o cadastro
    // funcional do ano selecionado, priorizando dezembro e fazendo fallback
    // para o último mês disponível no mesmo ano.
    const thirteenthLots = isThirteenth ? await thirteenthLotacaoMap(sourceRows, year) : null
    const lots = isThirteenth ? thirteenthLots.lots : await payrollLotacaoMap(year, month)
    const rows = sourceRows.map((row) => ({
      matricula: String(row['Matrícula'] ?? ''),
      nome: row['Nome'] ?? '',
      cargo: row['Cargo'] ?? '',
      lotacao: lots.get(String(row['Matrícula'] ?? '')) ?? 'Lotação não identificada',
      vencimento: number(row['Venc. Referência']),
      gratificacoes: number(row['Gratificações']),
      gratificacoesPessoais: number(row['Gratif. Pessoais']),
      auxilios: number(row['Auxílios']),
      ferias: number(row['Férias']),
      redutor: number(row['Redutor Constitucional']),
      descontos: number(row['Descontos Legais']),
      liquido: number(row['Remun. Líquida']),
    }))
    const rowsWithVinculo = rows
    if (!isThirteenth) {
      const serverRows = await csv(serverFile(year, month))
      const links = new Map()
      for (const row of serverRows) {
        const key = String(row['Matrícula'] ?? '')
        if (!links.has(key)) links.set(key, new Set())
        if (row['Vinculo']) links.get(key).add(row['Vinculo'])
      }
      for (const row of rowsWithVinculo) {
        const choices = links.get(row.matricula)
        row.vinculo = choices?.size === 1 ? [...choices][0] : 'Vínculo não identificado'
      }
    } else {
      for (const row of rowsWithVinculo) row.vinculo = 'Não disponível para 13º'
    }
    const filtered = filterRows(rows, req.query)
    const options = {
      cargos: [...new Set(rows.map((row) => row.cargo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      lotacoes: [...new Set(rows.map((row) => row.lotacao).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    }
    const totals = filtered.reduce((acc, row) => {
      const vencimentos = row.vencimento + row.gratificacoes + row.gratificacoesPessoais + row.auxilios + row.ferias
      acc.bruto += vencimentos
      acc.vencimentos += row.vencimento
      acc.gratificacoes += row.gratificacoes + row.gratificacoesPessoais
      acc.auxilios += row.auxilios
      acc.ferias += row.ferias
      acc.redutor += row.redutor
      acc.descontos += row.descontos
      acc.liquido += row.liquido
      acc.matriculas.add(row.matricula)
      return acc
    }, { bruto: 0, vencimentos: 0, gratificacoes: 0, auxilios: 0, ferias: 0, redutor: 0, descontos: 0, liquido: 0, matriculas: new Set() })
    totals.servidores = totals.matriculas.size
    totals.mediaBruta = totals.servidores ? totals.bruto / totals.servidores : 0
    delete totals.matriculas
    const composition = (field) => Object.entries(filtered.reduce((acc, row) => {
      const key = String(row[field] || 'Não identificado')
      acc[key] = (acc[key] ?? 0) + (row.vencimento + row.gratificacoes + row.gratificacoesPessoais + row.auxilios + row.ferias)
      return acc
    }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
    totals.byLotacao = composition('lotacao')
    totals.byCargo = composition('cargo')
    totals.byVinculo = composition('vinculo')
    if (req.query.format === 'csv') return sendCsv(res, `folha-${year}-${String(month).padStart(2, '0')}.csv`, [['nome','Nome'],['matricula','Matrícula'],['cargo','Cargo'],['lotacao','Setor'],['vinculo','Vínculo'],['vencimento','Vencimento de referência'],['gratificacoes','Gratificações'],['gratificacoesPessoais','Gratificações pessoais'],['auxilios','Auxílios'],['ferias','Férias'],['redutor','Redutor constitucional'],['descontos','Descontos legais'],['liquido','Remuneração líquida']], filtered)
    if (req.query.history === 'true') {
      const monthCount = 12
      const activeVersion = datasetAssetFetcher ? await getActiveDatasetVersion() : null
      const cacheKey = `payroll-history-${year}-${monthCount}-${activeVersion?.id ?? 'assets'}`
      if (!historyCache.has(cacheKey)) historyCache.set(cacheKey, datasetAssetFetcher
        ? (activeVersion
          ? readMonthlyMetrics({ collection: 'payroll', year, month: 12, exactYear: true }).then((metrics) => metrics ?? readPreparedHistory(preparedPayrollHistoryPath).then((bundle) => (bundle?.months ?? []).filter((entry) => entry.year === year)))
          : readPreparedHistory(preparedPayrollHistoryPath).then((bundle) => (bundle?.months ?? []).filter((entry) => entry.year === year)))
        : Promise.all(Array.from({ length: monthCount }, async (_, index) => {
        const currentMonth = index + 1
        const monthRows = await csv(payrollFile(year, currentMonth))
        const serverRows = await csv(serverFile(year, currentMonth))
        const thirteenthRows = await csv(thirteenthFile(year))
        const staff = new Set(serverRows.map((row) => String(row['Matrícula'] ?? '')).filter(Boolean))
        const gross = monthRows.reduce((sum, row) => sum + number(row['Venc. Referência']) + number(row['Gratificações']) + number(row['Gratif. Pessoais']) + number(row['Auxílios']) + number(row['Férias']), 0)
        const thirteenthGross = thirteenthRows.reduce((sum, row) => sum + number(row['Venc. Referência']) + number(row['Gratificações']) + number(row['Gratif. Pessoais']) + number(row['Auxílios']) + number(row['Férias']), 0)
        const net = monthRows.reduce((sum, row) => sum + number(row['Remun. Líquida']), 0)
        return { year, month: currentMonth, active: staff.size, gross, net, rows: monthRows.length, available: monthRows.length > 0, thirteenthGross, thirteenthAvailable: thirteenthRows.length > 0 }
      })))
      totals.history = await historyCache.get(cacheKey)
    } else totals.history = []
    const filename = path.basename(file)
    const lotacaoReference = isThirteenth ? {
      year,
      latestMonth: Math.max(0, ...thirteenthLots.sourceMonths),
      matched: filtered.filter((row) => row.lotacao !== 'Lotação não identificada').length,
      unmatched: filtered.filter((row) => row.lotacao === 'Lotação não identificada').length,
    } : null
    res.json({ status: rows.length ? 'available' : 'empty', year, month, isThirteenth, lotacaoReference, options, totals, downloadUrl: `/files/${isThirteenth ? 'thirteenth' : 'payroll'}/${year}/${filename}`, ...paginate(filtered, req.query) })
  } catch (error) { next(error) }
})

app.get('/api/servers', async (req, res, next) => {
  try {
    const { year, month } = period(req.query)
    if (month === 13) return res.status(400).json({ error: 'A base de servidores não possui período de 13º.' })
    const file = serverFile(year, month)
    const sourceRows = await csv(file)
    const rows = sourceRows.map((row) => ({
      matricula: String(row['Matrícula'] ?? ''),
      nome: row['Nome'] ?? '', cargo: row['Cargo'] ?? '', lotacao: row['Lotação'] ?? '',
      funcao: row['Função'] ?? '', cargaHoraria: row['Carga Horária semanal'] ?? '',
      vinculo: row['Vinculo'] ?? '', admissao: row['Data de Admissão'] ?? '', demissao: row['Data de Demissão'] ?? '',
    }))
    const historyMonthCount = (year - 2015 + 1) * 12
    const activeVersion = datasetAssetFetcher ? await getActiveDatasetVersion() : null
    const historyCacheKey = `servers-history-${year}-${month}-${activeVersion?.id ?? 'assets'}`
    if (req.query.history === 'true' && !historyCache.has(historyCacheKey)) historyCache.set(historyCacheKey, datasetAssetFetcher
      ? (activeVersion
        ? readMonthlyMetrics({ collection: 'servers', year, month: 12 }).then((metrics) => metrics ?? readPreparedHistory(preparedServerHistoryPath).then((bundle) => (bundle?.months ?? []).slice(0, historyMonthCount)))
        : readPreparedHistory(preparedServerHistoryPath).then((bundle) => (bundle?.months ?? []).slice(0, historyMonthCount)))
      : Promise.all(Array.from({ length: historyMonthCount }, async (_, index) => {
          const currentYear = 2015 + Math.floor(index / 12)
          const currentMonth = index % 12 + 1
          const historyRows = await csv(serverFile(currentYear, currentMonth))
          const active = new Map()
          const periodKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`
          const periodEnd = new Date(Date.UTC(currentYear, currentMonth, 0)).toISOString().slice(0, 10)
          for (const row of historyRows) {
            const key = String(row['Matrícula'] ?? '')
            const demissao = row['Data de Demissão'] ?? ''
            if (key && !active.has(key) && (!/^\d{4}-\d{2}-\d{2}$/.test(demissao) || demissao > periodEnd)) active.set(key, row)
          }
          const payrollRows = await csv(payrollFile(currentYear, currentMonth))
          const movements = (field) => new Set(historyRows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[field] ?? '') && row[field].slice(0, 7) === periodKey).map((row) => `${row['Matrícula']}|${row[field]}`)).size
          return { year: currentYear, month: currentMonth, active: active.size, gross: payrollRows.reduce((sum, row) => sum + number(row['Venc. Referência']) + number(row['Gratificações']) + number(row['Gratif. Pessoais']) + number(row['Auxílios']) + number(row['Férias']), 0), admissions: movements('Data de Admissão'), departures: movements('Data de Demissão'), available: active.size > 0 && payrollRows.length > 0 }
        })))
    const allPeriods = req.query.history === 'true' ? await historyCache.get(historyCacheKey) : []
    const filtered = filterRows(rows, req.query)
    const options = {
      cargos: [...new Set(rows.map((row) => row.cargo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      lotacoes: [...new Set(rows.map((row) => row.lotacao).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      vinculos: [...new Set(rows.map((row) => row.vinculo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    }
    const people = distinctPeople(rows)
    const payrollRows = await csv(payrollFile(year, month))
    const payrollLinks = new Map()
    for (const row of payrollRows) {
      const key = String(row['Matrícula'] ?? '')
      if (!payrollLinks.has(key)) payrollLinks.set(key, [])
      payrollLinks.get(key).push(number(row['Venc. Referência']) + number(row['Gratificações']) + number(row['Gratif. Pessoais']) + number(row['Auxílios']) + number(row['Férias']))
    }
    const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
    const activePeople = people.filter((row) => !/^\d{4}-\d{2}-\d{2}$/.test(String(row.demissao)) || row.demissao > periodEnd)
    const byVinculoAtivos = Object.entries(activePeople.reduce((acc, row) => { const key = row.vinculo || 'Não identificado'; acc[key] = (acc[key] ?? 0) + 1; return acc }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
    const totals = {
      ativos: activePeople.length,
      byVinculoAtivos,
      byVinculo: Object.entries(people.reduce((acc, row) => { const key = row.vinculo || 'Não identificado'; acc[key] = (acc[key] ?? 0) + 1; return acc }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      byLotacao: Object.entries(people.reduce((acc, row) => { const key = row.lotacao || 'Lotação não identificada'; acc[key] = (acc[key] ?? 0) + 1; return acc }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      byCargo: Object.entries(people.reduce((acc, row) => { const key = row.cargo || 'Não identificado'; acc[key] = (acc[key] ?? 0) + 1; return acc }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      custoBruto: payrollRows.reduce((sum, row) => sum + number(row['Venc. Referência']) + number(row['Gratificações']) + number(row['Gratif. Pessoais']) + number(row['Auxílios']) + number(row['Férias']), 0),
      mediaPorCargo: Object.entries(people.reduce((acc, row) => { const key = row.cargo || 'Não identificado'; const amounts = payrollLinks.get(row.matricula) ?? []; const entry = acc[key] ?? { total: 0, count: 0 }; if (amounts.length) { entry.total += amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length; entry.count += 1 }; acc[key] = entry; return acc }, {})).map(([label, value]) => ({ label, value: value.count ? value.total / value.count : null })).sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
      admissions: people.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.admissao) && row.admissao.slice(0, 7) === `${year}-${String(month).padStart(2, '0')}`).length,
      departures: sourceRows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row['Data de Demissão'] ?? '') && row['Data de Demissão'].slice(0, 7) === `${year}-${String(month).padStart(2, '0')}`).length,
      history: allPeriods,
    }
    if (req.query.format === 'csv') return sendCsv(res, `servidores-${year}-${String(month).padStart(2, '0')}.csv`, [['nome','Nome'],['matricula','Matrícula'],['cargo','Cargo'],['lotacao','Setor'],['funcao','Função'],['vinculo','Vínculo'],['cargaHoraria','Carga horária semanal'],['admissao','Data de admissão'],['demissao','Data de desligamento']], filtered)
    res.json({ status: rows.length ? 'available' : 'empty', year, month, options, totals, downloadUrl: `/files/servers/${year}/${path.basename(file)}`, ...paginate(filtered, req.query) })
  } catch (error) { next(error) }
})

let representativesCache = null
const representativePhotos = new Map()
const representativeProfileCache = new Map()
const representativeCoreCache = new Map()
const representativeProfileInFlight = new Map()
const representativeDataDirectory = path.join(root, '.cache', 'sapl')
const representativeProfileTtl = 15 * 60 * 1000
const representativeProfileVersion = 7
const legislationCache = new Map()
let legislationSourceSnapshot = null
let legislationSourceInFlight = null
const SAPL_API = 'https://sapl.parauapebas.pa.leg.br/api/'
const SAPL_ORIGIN = 'https://sapl.parauapebas.pa.leg.br'

const saplCacheKey = async (target, origin, stale = false) => {
  const bytes = new TextEncoder().encode(target.toString())
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const key = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const url = new URL(`/__edge-cache/sapl/${key}`, origin)
  if (stale) url.searchParams.set('stale', '1')
  return new Request(url, { method: 'GET' })
}

const acquireSaplBudgetLock = async (context) => {
  if (!context) return { reserve: () => true, release: () => {} }
  const previous = context.saplBudgetLock ?? Promise.resolve()
  let unlock
  const gate = new Promise((resolve) => { unlock = resolve })
  context.saplBudgetLock = previous.then(() => gate)
  await previous
  return {
    reserve(units) {
      if (context.saplBudgetUnits + units > maxSaplRequestBudgetUnits) return false
      context.saplBudgetUnits += units
      return true
    },
    release() { unlock() },
  }
}

const readCachedSaplPage = async (cache, key) => {
  if (!cache) return null
  try {
    const response = await cache.match(key)
    return response ? await response.json() : null
  } catch { return null }
}

async function saplJson(url) {
  const target = new URL(url)
  if (target.hostname !== 'sapl.parauapebas.pa.leg.br') throw new Error('Origem SAPL inválida')
  if (target.protocol === 'http:') target.protocol = 'https:'

  const context = requestContext.getStore()
  const isWorker = process.env.CLOUDFLARE_WORKER === '1'
  const workerCache = isWorker ? globalThis.caches?.default : null
  const cacheOrigin = context?.origin ?? 'https://vigilant-public-data.tersandropbs.workers.dev'
  const freshKey = workerCache ? await saplCacheKey(target, cacheOrigin) : null
  const staleKey = workerCache ? await saplCacheKey(target, cacheOrigin, true) : null
  const budgetLock = isWorker ? await acquireSaplBudgetLock(context) : null
  if (isWorker && !budgetLock.reserve(1)) {
    budgetLock.release()
    throw new Error('SAPL request budget exceeded for this Worker invocation')
  }
  const freshValue = await readCachedSaplPage(workerCache, freshKey)
  if (freshValue !== null) {
    if (context) context.saplCacheHits = (context.saplCacheHits ?? 0) + 1
    budgetLock?.release()
    return freshValue
  }

  const useStalePage = async (reason) => {
    const staleValue = await readCachedSaplPage(workerCache, staleKey)
    if (staleValue !== null) {
      if (context) context.saplCacheStale = (context.saplCacheStale ?? 0) + 1
      console.warn(JSON.stringify({ event: 'sapl_page_stale_cache_used', path: target.pathname, reason }))
      return staleValue
    }
    return null
  }

  if (isWorker && budgetLock && !budgetLock.reserve(workerCache ? 3 : 1)) {
    budgetLock.release()
    throw new Error('SAPL request budget exceeded for this Worker invocation')
  }
  if (isWorker && context) context.saplRequests += 1
  budgetLock?.release()

  try {
    const response = await fetch(target, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error(`SAPL respondeu com status ${response.status}`)
    const body = await response.text()
    const value = JSON.parse(body)
    if (workerCache && freshKey && staleKey) {
      const headers = { 'content-type': 'application/json; charset=utf-8' }
      const freshResponse = new Response(body, { headers: { ...headers, 'cache-control': 'public, max-age=0, s-maxage=300' } })
      const staleResponse = new Response(body, { headers: { ...headers, 'cache-control': 'public, max-age=0, s-maxage=86400' } })
      const writes = Promise.all([workerCache.put(freshKey, freshResponse), workerCache.put(staleKey, staleResponse)])
        .catch((error) => console.warn(JSON.stringify({ event: 'sapl_page_cache_write_failed', path: target.pathname, message: String(error?.message ?? error).slice(0, 200) })))
      if (context?.waitUntil) context.waitUntil(writes)
      else await writes
    }
    return value
  } catch (error) {
    const staleValue = await useStalePage(error?.message ?? 'fetch_failed')
    if (staleValue !== null) return staleValue
    throw error
  }
}

async function saplList(endpoint, filters = {}, expand = '') {
  const url = new URL(endpoint.replace(/^\/+/, ''), SAPL_API)
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  url.searchParams.set('page_size', '100')
  if (expand) url.searchParams.set('expand', expand)
  const firstPage = await saplJson(url.toString())
  const rows = [...(Array.isArray(firstPage.results) ? firstPage.results : [])]
  const pageCount = Math.min(1000, Math.max(1, Number(firstPage.pagination?.total_pages) || 1))
  for (let start = 2; start <= pageCount; start += 3) {
    const pageNumbers = Array.from({ length: Math.min(3, pageCount - start + 1) }, (_, index) => start + index)
    const pages = await Promise.all(pageNumbers.map(async (pageNumber) => {
      const pageUrl = new URL(url)
      pageUrl.searchParams.set('page', String(pageNumber))
      try { return await saplJson(pageUrl.toString()) }
      catch (error) {
        if (!String(error?.message ?? '').includes('status 404')) throw error
        await new Promise((resolve) => setTimeout(resolve, 250))
        return saplJson(pageUrl.toString())
      }
    }))
    for (const page of pages) rows.push(...(Array.isArray(page.results) ? page.results : []))
  }
  return rows
}

async function saplListByMatterIds(endpoint, matterIds, filters = {}, expand = '') {
  const uniqueIds = [...new Set(matterIds.map(Number).filter(Number.isSafeInteger))]
  const batches = []
  for (let offset = 0; offset < uniqueIds.length; offset += 40) batches.push(uniqueIds.slice(offset, offset + 40))
  const results = []
  for (let offset = 0; offset < batches.length; offset += 3) {
    const page = await Promise.all(batches.slice(offset, offset + 3).map((ids) => saplList(
      endpoint,
      { ...filters, materia__in: ids.join(',') },
      expand,
    )))
    results.push(...page.flat())
  }
  return results
}

const withinDates = (value, start, end) => {
  const date = String(value ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= start && date <= end
}

const apiOrPageUrl = (path) => {
  if (!path) return ''
  try {
    const raw = String(path).trim().replace(/^http:\/\//i, 'https://')
    const url = new URL(raw, SAPL_ORIGIN)
    if (!['https:', 'http:'].includes(url.protocol)) return ''
    if (url.protocol === 'http:') url.protocol = 'https:'
    if (url.hostname === new URL(SAPL_ORIGIN).hostname && /(?:^|\/)api(?:\/|$)/i.test(url.pathname)) return ''
    return url.toString()
  } catch { return '' }
}

const normalizeLegislationText = (value) => normalize(String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' '))
const asRelationId = (value) => Number(typeof value === 'object' && value ? value.id : value)
const saplMatterUrl = (value) => { const id = asRelationId(value); return id > 0 ? `${SAPL_ORIGIN}/materia/${id}` : `${SAPL_ORIGIN}/materia/pesquisar-materia` }
const saplNormUrl = (value) => { const id = asRelationId(value); return id > 0 ? `${SAPL_ORIGIN}/norma/${id}` : `${SAPL_ORIGIN}/norma/pesquisar` }
const saplSessionUrl = (value) => { const id = asRelationId(value); return id > 0 ? `${SAPL_ORIGIN}/sessao/${id}/resumo` : `${SAPL_ORIGIN}/sessao/pesquisar-sessao` }
const legislationRecordUrl = (item) => apiOrPageUrl(item.link_detail_backend) || `${SAPL_ORIGIN}/norma/${item.id}`
const legislationProgressCachePath = '/__edge-cache/legislation-source-v1'
const legislationSnapshotTtlMs = 5 * 60 * 1000

const reserveSaplBudgetUnits = async (units) => {
  const context = requestContext.getStore()
  if (process.env.CLOUDFLARE_WORKER !== '1' || !context) return true
  const lock = await acquireSaplBudgetLock(context)
  const reserved = lock.reserve(units)
  lock.release()
  return reserved
}

const readLegislationProgress = async (cache, key) => {
  if (legislationCatalogStore?.readProgress) {
    try {
      const durable = await legislationCatalogStore.readProgress()
      if (durable?.checkpoint) return durable.checkpoint
    } catch (error) {
      console.warn(JSON.stringify({ event: 'legislation_progress_store_read_failed', message: String(error?.message ?? error).slice(0, 200) }))
    }
  }
  if (!(await reserveSaplBudgetUnits(1))) return
  return readCachedSaplPage(cache, key)
}

const persistLegislationProgress = async (cache, key, checkpoint) => {
  if (checkpoint.complete) {
    const normaRows = checkpoint.rows ?? []
    const snapshot = { time: Number(checkpoint.completedAt) || Date.now(), ...legislationRelationsFromRows(normaRows), normaRows }
    try {
      await legislationCatalogStore?.writeSnapshot?.(snapshot)
      await legislationCatalogStore?.clearProgress?.()
    } catch (error) {
      console.warn(JSON.stringify({ event: 'legislation_snapshot_store_write_failed', message: String(error?.message ?? error).slice(0, 200) }))
    }
  } else {
    try { await legislationCatalogStore?.writeProgress?.(checkpoint) }
    catch (error) {
      console.warn(JSON.stringify({ event: 'legislation_progress_store_write_failed', message: String(error?.message ?? error).slice(0, 200) }))
    }
  }
  if (!(await reserveSaplBudgetUnits(1))) return
  const response = new Response(JSON.stringify(checkpoint), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=86400' },
  })
  const write = cache.put(key, response).catch((error) => {
    console.warn(JSON.stringify({ event: 'legislation_progress_cache_write_failed', message: String(error?.message ?? error).slice(0, 200) }))
  })
  const context = requestContext.getStore()
  if (context?.waitUntil) context.waitUntil(write)
  else await write
}

const legislationRelationsFromRows = (normaRows) => {
  const typeMap = new Map()
  const subjectMap = new Map()
  const authorRows = []
  for (const item of normaRows) {
    const itemType = item.tipo && typeof item.tipo === 'object' ? item.tipo : null
    if (itemType?.id !== undefined) typeMap.set(Number(itemType.id), itemType)
    for (const author of Array.isArray(item.autores) ? item.autores : []) {
      if (author && typeof author === 'object' && author.id !== undefined) authorRows.push({ norma: { id: item.id }, autor: author })
    }
    for (const subject of Array.isArray(item.assuntos) ? item.assuntos : []) {
      if (subject && typeof subject === 'object' && subject.id !== undefined) subjectMap.set(Number(subject.id), subject)
    }
  }
  return { typeRows: [...typeMap.values()], authorRows, subjectRows: [...subjectMap.values()] }
}

const loadLegislationSourceSnapshot = async () => {
  const cache = process.env.CLOUDFLARE_WORKER === '1' ? globalThis.caches?.default : null
  if (!cache) {
    const [typeRows, authorRows, subjectRows, normaRows] = await Promise.all([
      saplList('norma/tiponormajuridica/', { page_size: 100 }, ''),
      saplList('norma/autorianorma/', { page_size: 100 }, 'autor'),
      saplList('norma/assuntonorma/', { page_size: 100 }, ''),
      saplList('norma/normajuridica/', { o: '-ano,-data,-numero' }, 'tipo,materia,assuntos,autores'),
    ])
    return { complete: true, snapshot: { time: Date.now(), typeRows, authorRows, subjectRows, normaRows } }
  }

  const origin = requestContext.getStore()?.origin ?? 'https://vigilant-public-data.tersandropbs.workers.dev'
  const progressKey = new Request(new URL(legislationProgressCachePath, origin), { method: 'GET' })
  const cachedProgress = await readLegislationProgress(cache, progressKey)
  const isFreshComplete = cachedProgress?.complete && Date.now() - Number(cachedProgress.completedAt) < 5 * 60 * 1000
  if (isFreshComplete) {
    const normaRows = cachedProgress.rows ?? []
    const snapshot = { time: Number(cachedProgress.completedAt), ...legislationRelationsFromRows(normaRows), normaRows }
    await persistLegislationProgress(cache, progressKey, { ...cachedProgress, complete: true })
    return { complete: true, snapshot }
  }

  if (cachedProgress?.complete) {
    const normaRows = cachedProgress.rows ?? []
    const snapshot = { time: Number(cachedProgress.completedAt) || Number(cachedProgress.updatedAt) || Date.now(), ...legislationRelationsFromRows(normaRows), normaRows }
    let snapshotStoredDurably = false
    try {
      await legislationCatalogStore?.writeSnapshot?.(snapshot)
      snapshotStoredDurably = Boolean(legislationCatalogStore?.writeSnapshot)
    } catch (error) {
      console.warn(JSON.stringify({ event: 'legislation_snapshot_store_write_failed', message: String(error?.message ?? error).slice(0, 200) }))
    }
    if (snapshotStoredDurably) {
      try { await legislationCatalogStore?.clearProgress?.() } catch { /* a stale checkpoint is safe to replace */ }
      try { await cache.delete(progressKey) } catch { /* an old cache entry is safe to ignore */ }
    } else {
      const restartCheckpoint = { rows: [], nextPage: 1, totalPages: Number(cachedProgress.totalPages) || null, complete: false, updatedAt: Date.now() }
      await persistLegislationProgress(cache, progressKey, restartCheckpoint)
    }
    return { complete: true, snapshot, stale: true }
  }

  const checkpoint = cachedProgress && !cachedProgress.complete ? cachedProgress : null
  const listUrl = new URL('norma/normajuridica/', SAPL_API)
  listUrl.searchParams.set('o', '-ano,-data,-numero')
  listUrl.searchParams.set('page_size', '100')
  listUrl.searchParams.set('expand', 'tipo,materia,assuntos,autores')
  let advanced
  try {
    advanced = await advanceProgressiveList(checkpoint, async (pageNumber) => {
      const pageUrl = new URL(listUrl)
      if (pageNumber > 1) pageUrl.searchParams.set('page', String(pageNumber))
      return saplJson(pageUrl.toString())
    }, { maxPages: 7 })
  } catch (error) {
    const saved = error?.progressiveCheckpoint ?? checkpoint
    if (saved) await persistLegislationProgress(cache, progressKey, { ...saved, complete: false, updatedAt: Date.now() })
    if (isTransientSourceFailure(error)) {
      return {
        complete: false,
        retryable: true,
        progress: { loadedPages: Math.max(0, Number(saved?.nextPage ?? 1) - 1), totalPages: Number(saved?.totalPages) || null },
      }
    }
    throw error
  }
  const nextCheckpoint = {
    ...advanced.checkpoint,
    complete: advanced.complete,
    updatedAt: Date.now(),
    completedAt: advanced.complete ? Date.now() : null,
  }
  await persistLegislationProgress(cache, progressKey, nextCheckpoint)
  if (!advanced.complete) {
    return {
      complete: false,
      progress: { loadedPages: Math.max(0, nextCheckpoint.nextPage - 1), totalPages: Number(nextCheckpoint.totalPages) || null },
    }
  }

  const normaRows = nextCheckpoint.rows
  return { complete: true, snapshot: { time: Date.now(), ...legislationRelationsFromRows(normaRows), normaRows } }
}

app.get('/api/legislation', async (req, res, next) => {
  try {
    const page = integer(req.query.page, 1, 1, 100000)
    const pageSize = integer(req.query.pageSize, 20, 10, 100)
    const query = String(req.query.q ?? '').trim()
    const typeId = String(req.query.type ?? '').trim()
    const year = String(req.query.year ?? '').trim()
    const number = String(req.query.number ?? '').trim()
    const author = String(req.query.author ?? '').trim()
    const subject = String(req.query.subject ?? '').trim()
    const vigency = String(req.query.vigency ?? '').trim()
    const origin = String(req.query.origin ?? '').trim()
    const from = String(req.query.from ?? '').trim()
    const to = String(req.query.to ?? '').trim()
    const cacheKey = `legislation:${JSON.stringify({ page, pageSize, query, typeId, year, number, author, subject, vigency, origin, from, to })}`
    const hit = legislationCache.get(cacheKey)
    if (hit && Date.now() - hit.time < 90000) return res.json(hit.value)

    if (!legislationSourceSnapshot && legislationCatalogStore?.readSnapshot) {
      try {
        const durable = await legislationCatalogStore.readSnapshot()
        const snapshot = durable?.snapshot
        if (Number.isFinite(Number(snapshot?.time))
          && Array.isArray(snapshot?.normaRows)
          && Array.isArray(snapshot?.typeRows)
          && Array.isArray(snapshot?.authorRows)
          && Array.isArray(snapshot?.subjectRows)) legislationSourceSnapshot = snapshot
      } catch (error) {
        console.warn(JSON.stringify({ event: 'legislation_snapshot_store_read_failed', message: String(error?.message ?? error).slice(0, 200) }))
      }
    }

    const refreshLegislationSnapshot = () => {
      if (!legislationSourceInFlight) legislationSourceInFlight = loadLegislationSourceSnapshot().then((loaded) => {
        if (loaded.complete) legislationSourceSnapshot = loaded.snapshot
        return loaded
      }).catch((error) => {
        console.error(JSON.stringify({ event: 'legislation_catalog_refresh_failed', message: String(error?.message ?? error).slice(0, 240) }))
        throw error
      }).finally(() => { legislationSourceInFlight = null })
      return legislationSourceInFlight
    }

    const hasSnapshot = Boolean(legislationSourceSnapshot?.normaRows)
    const snapshotIsStale = hasSnapshot && Date.now() - legislationSourceSnapshot.time >= legislationSnapshotTtlMs
    let loaded = null
    if (!hasSnapshot) {
      try { loaded = await refreshLegislationSnapshot() }
      catch (error) {
        if (!isTransientSourceFailure(error)) throw error
        loaded = { complete: false, retryable: true, progress: { loadedPages: 0, totalPages: null } }
      }
      if (loaded.complete) legislationSourceSnapshot = loaded.snapshot
      if (!loaded.complete && !legislationSourceSnapshot) {
        res.setHeader('Retry-After', '2')
        return res.status(503).json({ status: 'unavailable', retryable: true, progress: loaded.progress, message: loaded.retryable ? 'A fonte oficial está respondendo de forma intermitente. A consulta será retomada do último lote confirmado.' : 'O acervo está sendo carregado em etapas para respeitar o limite da fonte oficial. A consulta será retomada automaticamente.' })
      }
      if (loaded.complete && Date.now() - loaded.snapshot.time >= legislationSnapshotTtlMs) {
        const refresh = refreshLegislationSnapshot().catch(() => null)
        const waitUntil = requestContext.getStore()?.waitUntil
        if (waitUntil) waitUntil(refresh)
      }
    } else if (snapshotIsStale) {
      const refresh = refreshLegislationSnapshot().catch(() => null)
      const waitUntil = requestContext.getStore()?.waitUntil
      if (waitUntil) waitUntil(refresh)
    }
    const { typeRows, authorRows, subjectRows, normaRows } = legislationSourceSnapshot
    const typeMap = new Map(typeRows.map((item) => [Number(item.id), item]))
    const authorsByNorm = new Map()
    for (const link of authorRows) {
      const normId = asRelationId(link.norma)
      if (!Number.isSafeInteger(normId)) continue
      const authorRow = link.autor && typeof link.autor === 'object' ? link.autor : null
      if (!authorRow) continue
      const list = authorsByNorm.get(normId) ?? []
      if (!list.some((item) => item.id === Number(authorRow.id))) list.push({ id: Number(authorRow.id), name: String(authorRow.nome ?? authorRow.nome_parlamentar ?? authorRow.nome_completo ?? authorRow.__str__ ?? '') })
      authorsByNorm.set(normId, list)
    }
    const subjectMap = new Map(subjectRows.map((item) => [Number(item.id), String(item.assunto ?? item.descricao ?? '')]))
    const mapNorma = (item) => {
      const itemType = item.tipo && typeof item.tipo === 'object' ? item.tipo : typeMap.get(asRelationId(item.tipo))
      const linkedAuthors = authorsByNorm.get(Number(item.id)) ?? (Array.isArray(item.autores) ? item.autores.filter((authorItem) => authorItem && typeof authorItem === 'object').map((authorItem) => ({ id: Number(authorItem.id), name: String(authorItem.nome ?? authorItem.nome_parlamentar ?? authorItem.nome_completo ?? authorItem.__str__ ?? '') })) : [])
      const assuntoIds = Array.isArray(item.assuntos) ? item.assuntos.map(asRelationId).filter(Number.isSafeInteger) : []
      const linkedSubjects = assuntoIds.map((id) => subjectMap.get(id)).filter(Boolean)
      const title = String(item.__str__ ?? `${itemType?.descricao ?? itemType?.sigla ?? 'Norma'} nº ${item.numero ?? ''}/${item.ano ?? ''}`)
      return {
        id: Number(item.id), title, number: String(item.numero ?? ''), year: String(item.ano ?? ''), typeId: String(itemType?.id ?? item.tipo ?? ''), type: String(itemType?.descricao ?? itemType?.sigla ?? 'Tipo não informado'),
        summary: String(item.ementa ?? ''), index: String(item.indexacao ?? ''), date: String(item.data ?? ''), publishedAt: String(item.data_publicacao ?? ''), publishedAtEnd: String(item.data_vigencia ?? ''),
        textUrl: apiOrPageUrl(item.texto_integral), sourceUrl: legislationRecordUrl(item), linkMatter: asRelationId(item.materia) || null,
        origin: String(item.esfera_federacao?.__str__ ?? item.esfera_federacao ?? ''), authors: linkedAuthors.filter((person) => person.name), subjects: linkedSubjects,
        authorIds: linkedAuthors.map((person) => person.id), subjectIds: assuntoIds,
        status: item.data_vigencia ? 'Data final registrada' : 'Sem data final informada',
      }
    }
    const records = normaRows.map(mapNorma)
    const normalizedQuery = normalizeLegislationText(query)
    const filtered = records.filter((item) => {
      if (normalizedQuery && !normalizeLegislationText(`${item.title} ${item.number} ${item.year} ${item.type} ${item.summary} ${item.index} ${item.origin} ${item.authors.map((person) => person.name).join(' ')} ${item.subjects.join(' ')}`).includes(normalizedQuery)) return false
      if (typeId && item.typeId !== typeId) return false
      if (year && item.year !== year) return false
      if (number && !normalizeLegislationText(item.number).includes(normalizeLegislationText(number))) return false
      if (author && /^\d+$/.test(author) && !item.authorIds.includes(Number(author))) return false
      if (subject && /^\d+$/.test(subject) && !item.subjectIds.includes(Number(subject))) return false
      if (['E', 'F', 'M'].includes(origin) && item.origin !== origin) return false
      if (from && (!item.publishedAt || item.publishedAt.slice(0, 10) < from)) return false
      if (to && (!item.publishedAt || item.publishedAt.slice(0, 10) > to)) return false
      if (vigency === 'with-end-date' && !item.publishedAtEnd) return false
      if (vigency === 'without-end-date' && item.publishedAtEnd) return false
      return true
    })
    const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
    const rows = filtered.slice((page - 1) * pageSize, page * pageSize)

    const featuredSpecs = [
      (item) => /lei orgânica municipal/i.test(item.type) && /atualizad/i.test(item.summary),
      (item) => /regimento interno/i.test(item.title),
      (item) => /4\.231/.test(item.title) && /lei/i.test(item.type),
      (item) => /4\.629/.test(item.title) && /2015/.test(item.title) && /lei/i.test(item.type),
    ]
    const featured = []
    const seen = new Set()
    for (const matchRecord of featuredSpecs) {
      const match = records.find((item) => !seen.has(item.id) && matchRecord(item))
      if (match) { seen.add(match.id); featured.push(match) }
    }
    const value = {
      status: 'available', count: filtered.length, page, pageSize, pages: pageCount, rows, featured,
      sourceSnapshotAt: new Date(legislationSourceSnapshot.time).toISOString(),
      types: typeRows.map((item) => ({ id: Number(item.id), label: String(item.descricao ?? item.sigla ?? item.__str__ ?? '') })).filter((item) => item.label).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
      authors: [...new Map([...authorsByNorm.values()].flat().filter((item) => item.name).map((item) => [item.id, item])).values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      subjects: [...subjectMap.entries()].map(([id, label]) => ({ id, label })).filter((item) => item.label).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
      administrativeActs: { status: 'restricted', message: 'A rota de tipos de documentos administrativos consultada na API do SAPL respondeu HTTP 401. Como o acesso público a esse acervo não foi confirmado, esta página não o apresenta como completo nem inventa registros.', alternativeSourceUrl: 'https://mail.parauapebas.pa.leg.br/portal/competencias-organizacionais' },
      sourceUrl: `${SAPL_ORIGIN}/norma/pesquisar`, source: 'SAPL · Câmara Municipal de Parauapebas', queriedAt: new Date().toISOString(),
    }
    legislationCache.set(cacheKey, { time: Date.now(), value })
    res.json(value)
  } catch (error) {
    const message = String(error?.message ?? error)
    if (/SAPL request budget exceeded|Too many subrequests/i.test(message)) {
      res.setHeader('Retry-After', '2')
      return res.status(503).json({ status: 'unavailable', retryable: true, message: 'A consulta foi dividida para respeitar o limite da fonte oficial. Tente novamente em instantes.' })
    }
    next(error)
  }
})

app.get('/api/legislation/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isSafeInteger(id) || id < 1) return res.sendStatus(400)
    const normUrl = new URL(`norma/normajuridica/${id}/`, SAPL_API)
    normUrl.searchParams.set('expand', 'tipo,materia,assuntos,autores')
    const norm = await saplJson(normUrl.toString())
    const record = {
      id, title: String(norm.__str__ ?? `Norma nº ${norm.numero ?? ''}/${norm.ano ?? ''}`), number: String(norm.numero ?? ''), year: String(norm.ano ?? ''),
      typeId: String(asRelationId(norm.tipo) || ''), type: String(norm.tipo?.descricao ?? norm.tipo?.sigla ?? 'Tipo não informado'), summary: String(norm.ementa ?? ''), index: String(norm.indexacao ?? ''),
      note: String(norm.observacao ?? ''), date: String(norm.data ?? ''), publishedAt: String(norm.data_publicacao ?? ''), publishedAtEnd: String(norm.data_vigencia ?? ''),
      origin: String(norm.esfera_federacao?.__str__ ?? norm.esfera_federacao ?? ''), textUrl: apiOrPageUrl(norm.texto_integral), sourceUrl: legislationRecordUrl(norm), linkedMatter: norm.materia && typeof norm.materia === 'object' ? { id: Number(norm.materia.id), title: String(norm.materia.__str__ ?? `Matéria legislativa ${norm.materia.id}`), sourceUrl: apiOrPageUrl(norm.materia.link_detail_backend) || `${SAPL_ORIGIN}/materia/${norm.materia.id}` } : null,
      authors: Array.isArray(norm.autores) ? norm.autores.filter((item) => item && typeof item === 'object').map((item) => ({ id: Number(item.id), name: String(item.nome ?? item.nome_parlamentar ?? item.nome_completo ?? item.__str__ ?? '') })).filter((item) => item.name) : [],
      subjects: Array.isArray(norm.assuntos) ? norm.assuntos.map((item) => String(typeof item === 'object' ? item.assunto ?? item.descricao ?? item.__str__ ?? '' : '')).filter(Boolean) : [],
    }
    const [relatedResult, reverseRelatedResult, attachmentsResult, authorResult, citedResult, textResult] = await Promise.allSettled([
      saplList('norma/normarelacionada/', { norma_principal: id }, 'norma_relacionada,tipo_vinculo'),
      saplList('norma/normarelacionada/', { norma_relacionada: id }, 'norma_principal,tipo_vinculo'),
      saplList('norma/anexonormajuridica/', { norma: id }, ''),
      saplList('norma/autorianorma/', { norma: id }, 'autor'),
      saplList('norma/legislacaocitada/', { norma: id }, ''),
      saplList('compilacao/textoarticulado/', { object_id: id }, ''),
    ])
    const rows = (result) => result.status === 'fulfilled' ? result.value : []
    const relatedRecords = [...rows(relatedResult).map((item) => ({ item, relatedNorm: item.norma_relacionada })), ...rows(reverseRelatedResult).map((item) => ({ item, relatedNorm: item.norma_principal }))]
    const uniqueRelated = new Map()
    for (const { item, relatedNorm } of relatedRecords) {
      const relatedId = asRelationId(relatedNorm)
      if (relatedId) uniqueRelated.set(relatedId, { id: relatedId, title: String(relatedNorm?.__str__ ?? `Norma relacionada nº ${relatedId}`), summary: String(item.resumo ?? ''), relation: String(item.tipo_vinculo?.__str__ ?? item.tipo_vinculo?.descricao ?? ''), sourceUrl: apiOrPageUrl(relatedNorm?.link_detail_backend) || saplNormUrl(relatedId) })
    }
    const related = [...uniqueRelated.values()]
    const attachments = rows(attachmentsResult).map((item) => ({ id: Number(item.id), title: String(item.assunto_anexo ?? item.__str__ ?? 'Documento anexo'), url: apiOrPageUrl(item.anexo_arquivo), year: String(item.ano ?? '') }))
    const authors = rows(authorResult).map((item) => ({ id: asRelationId(item.autor), name: String(item.autor?.nome ?? item.autor?.nome_parlamentar ?? item.autor?.nome_completo ?? item.autor?.__str__ ?? '') })).filter((item) => item.name)
    const citations = await Promise.all(rows(citedResult).map(async (item) => {
      const matterId = asRelationId(item.materia)
      const matter = Number.isSafeInteger(matterId) ? await saplJson(new URL(`materia/materialegislativa/${matterId}/`, SAPL_API).toString()).catch(() => null) : null
      return { id: Number(item.id), label: String(matter?.__str__ ?? 'Matéria vinculada no registro de citação'), summary: String(matter?.ementa ?? ''), sourceUrl: apiOrPageUrl(matter?.link_detail_backend) || (Number.isSafeInteger(matterId) && matterId > 0 ? `${SAPL_ORIGIN}/materia/${matterId}` : `${SAPL_ORIGIN}/materia/pesquisar-materia`) }
    }))
    const textRows = rows(textResult)
    const mapArticulatedText = async (item, documentTitle = '') => {
      const devices = await saplList('compilacao/dispositivo/', { ta: item.id }, '').catch(() => [])
      const fullText = devices.sort((a, b) => Number(a.ordem ?? 0) - Number(b.ordem ?? 0)).map((device) => {
        const sourceText = String(device.texto ?? '')
        const links = [...sourceText.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((match) => ({ label: htmlToText(match[2]), url: apiOrPageUrl(match[1]) })).filter((link) => link.url && new URL(link.url).hostname === 'sapl.parauapebas.pa.leg.br')
        return { id: Number(device.id), order: Number(device.ordem ?? 0), level: Number(device.nivel ?? 0), label: String(device.rotulo ?? ''), text: htmlToText(sourceText), links, startDate: String(device.inicio_vigencia ?? ''), endDate: String(device.fim_vigencia ?? ''), revoked: Boolean(device.dispositivo_de_revogacao), unconstitutional: Boolean(device.inconstitucionalidade) }
      }).filter((device) => device.text)
      return { id: Number(item.id), title: documentTitle || String(item.__str__ ?? `Texto articulado ${item.numero ?? ''}/${item.ano ?? ''}`), summary: String(item.ementa ?? ''), type: String(item.tipo_ta?.__str__ ?? item.tipo_ta ?? ''), sourceUrl: `${SAPL_ORIGIN}/ta/${item.id}/text`, fullText }
    }
    let articulatedTexts = await Promise.all(textRows.map((item) => mapArticulatedText(item)))
    const linkedNormIds = [...new Set(articulatedTexts.flatMap((text) => text.fullText.flatMap((device) => device.links.map((link) => Number(link.url.match(/\/norma\/(\d+)/)?.[1]))).filter((relatedId) => Number.isSafeInteger(relatedId) && relatedId !== id)))].slice(0, 3)
    const linkedArticulatedTexts = (await Promise.all(linkedNormIds.map(async (relatedId) => {
      const [linkedNorm, linkedTextRows] = await Promise.all([
        saplJson(new URL(`norma/normajuridica/${relatedId}/`, SAPL_API).toString()).catch(() => null),
        saplList('compilacao/textoarticulado/', { object_id: relatedId }, '').catch(() => []),
      ])
      const docTitle = String(linkedNorm?.__str__ ?? `Norma relacionada nº ${relatedId}`)
      return Promise.all(linkedTextRows.slice(0, 2).map((item) => mapArticulatedText(item, `Texto relacionado · ${docTitle}`)))
    }))).flat()
    articulatedTexts = [...articulatedTexts, ...linkedArticulatedTexts]
    const taIds = textRows.map((item) => Number(item.id)).filter(Number.isSafeInteger)
    const publications = (await Promise.all(taIds.map((ta) => saplList('compilacao/publicacao/', { ta }, '').catch(() => [])))).flat()
    const value = { status: 'available', record: { ...record, authors: authors.length ? authors : record.authors, related, attachments, citations, articulatedTexts, publications: publications.map((item) => ({ id: Number(item.id), date: String(item.data ?? ''), issue: String(item.numero ?? ''), year: String(item.ano ?? ''), url: apiOrPageUrl(item.url_externa) })) }, sourceUrl: record.sourceUrl, source: 'SAPL · Câmara Municipal de Parauapebas', queriedAt: new Date().toISOString() }
    res.json(value)
  } catch (error) { next(error) }
})
const htmlToText = (value) => String(value ?? '')
  .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<br\s*\/?\s*>|<\/p\s*>/gi, '\n')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, reference) => {
    const named = {
      amp: '&', quot: '"', apos: "'", nbsp: ' ',
      aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', atilde: 'ã', Atilde: 'Ã', auml: 'ä', Auml: 'Ä',
      eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë',
      iacute: 'í', Iacute: 'Í', igrave: 'ì', Igrave: 'Ì', icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï',
      oacute: 'ó', Oacute: 'Ó', ograve: 'ò', Ograve: 'Ò', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ', ouml: 'ö', Ouml: 'Ö',
      uacute: 'ú', Uacute: 'Ú', ugrave: 'ù', Ugrave: 'Ù', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü',
      ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ', ordm: 'º', ordf: 'ª', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’',
      ldquo: '“', rdquo: '”', hellip: '…',
    }
    if (!reference.startsWith('#')) return named[reference] ?? ' '
    const code = reference[1]?.toLowerCase() === 'x' ? parseInt(reference.slice(2), 16) : Number(reference.slice(1))
    return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
  })
  // The SAPL API escapes valid entities in the JSON response, then leaves
  // some entity semicolons encoded as "&#x3B;". Decode that second layer.
  .replace(/&#x3b;/gi, ';')
  .replace(/&(?:aacute|Aacute|agrave|Agrave|acirc|Acirc|atilde|Atilde|auml|Auml|eacute|Eacute|egrave|Egrave|ecirc|Ecirc|euml|Euml|iacute|Iacute|igrave|Igrave|icirc|Icirc|iuml|Iuml|oacute|Oacute|ograve|Ograve|ocirc|Ocirc|otilde|Otilde|ouml|Ouml|uacute|Uacute|ugrave|Ugrave|ucirc|Ucirc|uuml|Uuml|ccedil|Ccedil|ntilde|Ntilde)(?![a-z])/gi, (entity) => ({
    aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', atilde: 'ã', Atilde: 'Ã', auml: 'ä', Auml: 'Ä',
    eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë',
    iacute: 'í', Iacute: 'Í', igrave: 'ì', Igrave: 'Ì', icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï',
    oacute: 'ó', Oacute: 'Ó', ograve: 'ò', Ograve: 'Ò', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ', ouml: 'ö', Ouml: 'Ö',
    uacute: 'ú', Uacute: 'Ú', ugrave: 'ù', Ugrave: 'Ù', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü',
    ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ',
  })[entity.slice(1)] ?? entity)
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim()

app.get('/api/representatives', async (_req, res, next) => {
  try {
    if (representativesCache && Date.now() - representativesCache.time < 600000) return res.json(representativesCache.value)
    let url = 'https://sapl.parauapebas.pa.leg.br/api/parlamentares/parlamentar/?ativo=True'
    const all = []
    let sourceUpdatedAt = null
    while (url) {
      const response = await fetch(url.replace('http://', 'https://'), { signal: AbortSignal.timeout(12000) })
      if (!response.ok) throw new Error(`SAPL respondeu com status ${response.status}`)
      const page = await response.json()
      all.push(...page.results)
      sourceUpdatedAt = page.results?.[0]?.data_ultima_atualizacao ?? sourceUpdatedAt
      url = page.pagination?.links?.next ?? null
    }
    const [mandates, affiliations] = await Promise.all([
      saplList('parlamentares/mandato/', { parlamentar__in: all.map((row) => row.id).join(',') }, 'legislatura'),
      saplList('parlamentares/filiacao/', { parlamentar__in: all.map((row) => row.id).join(',') }, 'partido'),
    ])
    const today = new Date().toISOString().slice(0, 10)
    const rows = all.map((row) => {
      if (row.fotografia) representativePhotos.set(String(row.id), String(row.fotografia).replace('http://', 'https://'))
      const currentMandate = mandates.filter((item) => Number(item.parlamentar) === Number(row.id) && item.data_inicio_mandato && item.data_inicio_mandato <= today && (!item.data_fim_mandato || item.data_fim_mandato >= today)).sort((a, b) => String(b.data_inicio_mandato).localeCompare(String(a.data_inicio_mandato)))[0]
      const currentParty = affiliations.filter((item) => Number(item.parlamentar) === Number(row.id) && item.data <= today && (!item.data_desfiliacao || item.data_desfiliacao >= today)).sort((a, b) => String(b.data).localeCompare(String(a.data)))[0]?.partido
      return { id: row.id, nome: row.nome_parlamentar, nomeCompleto: row.nome_completo, gabinete: row.numero_gab_parlamentar, profissao: row.profissao, partido: currentParty?.sigla ?? '', legislatura: currentMandate?.legislatura?.numero ?? currentMandate?.legislatura ?? null, inicioMandato: currentMandate?.data_inicio_mandato ?? '', fimMandato: currentMandate?.data_fim_mandato ?? '', fotografia: row.fotografia ? `/api/representative-photo/${row.id}` : '', presidente: row.nome_parlamentar === 'Anderson Moratorio' }
    })
    const value = {
      status: 'available', count: all.length, sourceUpdatedAt,
      sourceUrl: `${SAPL_ORIGIN}/parlamentar/`,
      rows,
    }
    representativesCache = { time: Date.now(), value }
    res.json(value)
  } catch (error) { next(error) }
})

app.get('/api/representatives/:id/cabinet-staff', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const fullName = String(req.query.name ?? '').trim()
    if (!Number.isSafeInteger(id) || id < 1 || fullName.length < 5 || fullName.length > 160) return res.sendStatus(400)
    const displayName = String(req.query.displayName ?? '').trim().slice(0, 100)
    const names = [fullName, displayName, ...(cabinetLotacaoAliases[normalize(fullName)] ?? [])].filter(Boolean)
    const lotacoes = [...new Set(names.map((name) => normalize(`GAB. VER. ${name}`)))]
    const cacheKey = `${id}:${lotacoes.sort().join('|')}`
    const cached = cabinetHistoryCache.get(cacheKey)
    if (cached && Date.now() - cached.time < 10 * 60 * 1000) return res.json(cached.value)

    const availableMonths = []
    for (let year = 2015; year <= 2026; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        const file = serverFile(year, month)
        try {
          if (await datasetExists(file)) availableMonths.push({ year, month, file })
        } catch {}
      }
    }
    if (!availableMonths.length) return res.status(404).json({ status: 'unavailable', message: 'Não há exportações locais de servidores disponíveis.' })

    const monthSnapshots = await Promise.all(availableMonths.map(async ({ year, month, file }) => {
      const rows = await csv(file)
      const cabinetRows = rows.filter((row) => {
        if (!lotacoes.includes(normalize(row['Lotação'])) || normalize(row['Cargo']) === 'vereador' || normalize(row['Vinculo']) === 'vereador') return false
        return true
      })
      const people = new Map()
      for (const row of cabinetRows) {
        const key = String(row['Matrícula'] ?? '').trim() || normalize(row['Nome'])
        if (key && !people.has(key)) people.set(key, row)
      }
      const staff = [...people.values()].map((row) => ({ name: String(row['Nome'] ?? 'Nome não informado'), role: String(row['Cargo'] ?? 'Cargo não informado'), function: String(row['Função'] ?? ''), employmentType: String(row['Vinculo'] ?? 'Vínculo não informado'), admissionDate: String(row['Data de Admissão'] ?? '').slice(0, 10), dismissalDate: String(row['Data de Demissão'] ?? '').slice(0, 10) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      return { year, month, rows, staff }
    }))
    const latestSnapshot = [...monthSnapshots].reverse().find((snapshot) => snapshot.rows.length > 0)
    const latestEmptySnapshot = [...monthSnapshots].reverse().find((snapshot) => snapshot.rows.length === 0)
    if (!latestSnapshot) return res.status(404).json({ status: 'unavailable', message: 'As exportações disponíveis não contêm registros para consulta.' })

    const monthlyHistory = monthSnapshots.map((snapshot) => ({
      year: snapshot.year,
      month: snapshot.month,
      count: snapshot.rows.length > 0 && snapshot.staff.length > 0 ? snapshot.staff.length : null,
      status: snapshot.rows.length === 0 ? 'empty-export' : snapshot.staff.length > 0 ? 'available' : 'no-roster',
      staff: snapshot.staff,
    }))
    const annualHistory = new Map()
    for (const snapshot of monthSnapshots.filter((item) => item.rows.length > 0)) {
      const previous = annualHistory.get(snapshot.year)
      if (!previous || snapshot.month > previous.month) annualHistory.set(snapshot.year, { year: snapshot.year, month: snapshot.month, count: snapshot.staff.length || null, staff: snapshot.staff })
    }
    const value = {
      status: 'available',
      source: 'Servidores e vereadores · CSV oficial por competência',
      sourceUrl: 'https://transparencia.parauapebas.pa.leg.br/rh/servidores/',
      representativeId: id,
      cabinet: `Gabinete de ${displayName || fullName}`,
      latestCompetence: { year: latestSnapshot.year, month: latestSnapshot.month },
      latestEmptyCompetence: latestEmptySnapshot ? { year: latestEmptySnapshot.year, month: latestEmptySnapshot.month } : null,
      currentCount: latestSnapshot.staff.length || null,
      staff: latestSnapshot.staff,
      history: [...annualHistory.values()].sort((a, b) => a.year - b.year),
      monthlyHistory,
    }
    cabinetHistoryCache.set(cacheKey, { time: Date.now(), value })
    res.json(value)
  } catch (error) { next(error) }
})

app.get('/api/representatives/:id', async (req, res, next) => {
  let profileCacheKey = null
  let staleProfile = null
  try {
    const id = Number(req.params.id)
    if (!Number.isSafeInteger(id) || id < 1) return res.sendStatus(400)
    const requestedMandateId = req.query.mandate === undefined ? null : Number(req.query.mandate)
    if (requestedMandateId !== null && (!Number.isSafeInteger(requestedMandateId) || requestedMandateId < 1)) return res.sendStatus(400)
    let core = representativeCoreCache.get(id)
    if (!core || Date.now() - core.time >= 900000) {
      const [parliamentarian, mandates, partyRecords] = await Promise.all([
        saplJson(new URL(`parlamentares/parlamentar/${id}/`, SAPL_API).toString()),
        saplList('parlamentares/mandato/', { parlamentar: id }),
        saplList('parlamentares/filiacao/', { parlamentar: id }, 'partido'),
      ])
      const today = new Date().toISOString().slice(0, 10)
      const currentMandate = mandates
        .filter((item) => item.data_inicio_mandato && item.data_inicio_mandato <= today && (!item.data_fim_mandato || item.data_fim_mandato >= today))
        .sort((a, b) => String(b.data_inicio_mandato).localeCompare(String(a.data_inicio_mandato)))[0]
        ?? mandates.sort((a, b) => String(b.data_inicio_mandato).localeCompare(String(a.data_inicio_mandato)))[0]
        ?? null
      core = { parliamentarian, mandates, partyRecords, currentMandate, today, time: Date.now() }
      representativeCoreCache.set(id, core)
    }
    const { parliamentarian, mandates, partyRecords, currentMandate, today } = core
    // The portrait proxy is also used when someone opens a profile directly,
    // without first loading the representatives index which normally warms
    // this map.
    if (parliamentarian.fotografia) {
      representativePhotos.set(String(id), String(parliamentarian.fotografia).replace(/^http:\/\//, 'https://'))
    }
    if (!parliamentarian.ativo) return res.sendStatus(404)
    const selectedMandate = requestedMandateId === null ? currentMandate : mandates.find((item) => Number(item.id) === requestedMandateId)
    if (requestedMandateId !== null && !selectedMandate) return res.sendStatus(404)
    const termStart = selectedMandate?.data_inicio_mandato ?? today
    const termEnd = selectedMandate?.data_fim_mandato && selectedMandate.data_fim_mandato < today ? selectedMandate.data_fim_mandato : today
    const cacheKey = `${id}-${selectedMandate?.id ?? 'sem-mandato'}`
    profileCacheKey = cacheKey
    const persistentProfilePath = path.join(representativeDataDirectory, `representative-${cacheKey}.json`)
    if (req.query.summary !== 'true') {
      const memoryHit = representativeProfileCache.get(cacheKey)
      if (memoryHit && Date.now() - memoryHit.time < (memoryHit.ttl ?? representativeProfileTtl)) return res.json(memoryHit.value)
      let staleValue = null
      try {
        const persisted = JSON.parse(await fs.readFile(persistentProfilePath, 'utf8'))
        if (persisted.version === representativeProfileVersion && persisted.value?.activities && Number.isFinite(Number(persisted.syncedAt))) {
          const persistedTtl = Number(persisted.ttl) || representativeProfileTtl
          if (Date.now() - Number(persisted.syncedAt) < persistedTtl) {
            representativeProfileCache.set(cacheKey, { time: Number(persisted.syncedAt), ttl: persistedTtl, value: persisted.value })
            return res.json(persisted.value)
          }
          staleValue = persisted.value
          staleProfile = persisted.value
        }
      } catch {}
      if (representativeProfileInFlight.has(cacheKey)) {
        if (staleValue) return res.json({ ...staleValue, refreshInProgress: true })
        return res.status(202).json({ status: 'syncing', message: 'A consulta SAPL deste perfil já está em andamento.' })
      }
      representativeProfileInFlight.set(cacheKey, true)
      if (staleValue) res.json({ ...staleValue, refreshInProgress: true })
    }
    const activeParty = partyRecords.filter((item) => item.data <= termEnd && (!item.data_desfiliacao || item.data_desfiliacao >= termStart)).sort((a, b) => String(b.data).localeCompare(String(a.data)))[0]
    if (req.query.summary === 'true') {
      const biography = htmlToText(parliamentarian.biografia)
      return res.json({
        status: 'available',
        source: 'SAPL · Câmara Municipal de Parauapebas',
        sourceUrl: `${SAPL_ORIGIN}/parlamentar/${id}`,
        sourceUpdatedAt: parliamentarian.data_ultima_atualizacao ?? null,
        parliamentarian: {
          id, name: parliamentarian.nome_parlamentar, fullName: parliamentarian.nome_completo,
          office: parliamentarian.numero_gab_parlamentar, profession: parliamentarian.profissao,
          email: parliamentarian.email, website: parliamentarian.endereco_web, biography,
          photoUrl: parliamentarian.fotografia ? `/api/representative-photo/${id}` : '',
        },
        mandate: selectedMandate ? { id: selectedMandate.id, startDate: selectedMandate.data_inicio_mandato, endDate: selectedMandate.data_fim_mandato, votesReceived: selectedMandate.votos_recebidos, titular: selectedMandate.titular, legislature: selectedMandate.legislatura?.numero ?? selectedMandate.legislatura } : null,
        mandates: mandates.map((item) => ({ id: item.id, startDate: item.data_inicio_mandato, endDate: item.data_fim_mandato, votesReceived: item.votos_recebidos, titular: item.titular, legislature: item.legislatura?.numero ?? item.legislatura })),
        party: activeParty ? { name: activeParty.partido?.nome ?? activeParty.partido?.__str__ ?? '', acronym: activeParty.partido?.sigla ?? '', startDate: activeParty.data, endDate: activeParty.data_desfiliacao ?? null } : null,
        activities: { proposals: [], committees: [], partyHistory: [], attendance: [], votes: [], speeches: [], board: [] },
        sourceStatus: { proposicoes: 'loading', autorias: 'loading', tramitacoes: 'loading', normas: 'loading', documentos: 'loading', comissoes: 'loading', relatorias: 'loading', filiacoes: 'loading', presencas: 'loading', presencasOrdem: 'loading', justificativas: 'loading', votacoes: 'loading', pronunciamentos: 'loading', mesaDiretora: 'loading', frentes: 'loading', blocos: 'loading' },
      })
    }
    const sources = {}
    let profileBudgetExhausted = false
    const readSource = async (name, action) => {
      try { const value = await action(); sources[name] = 'available'; return value }
      catch (error) {
        const message = String(error?.message ?? error)
        const isBudgetExhausted = /SAPL request budget exceeded|Too many subrequests/i.test(message)
        sources[name] = isBudgetExhausted ? 'partial' : 'unavailable'
        profileBudgetExhausted ||= isBudgetExhausted
        console.warn(JSON.stringify({ event: isBudgetExhausted ? 'sapl_source_query_budget_reached' : 'sapl_source_query_failed', source: name, message: message.slice(0, 240) }))
        return []
      }
    }

    const [authors, memberships, affiliationRecords, attendanceRecords, votes, speeches, boardMemberships] = await Promise.all([
      readSource('proposicoes', () => saplList('base/autor/parlamentar/')),
      readSource('comissoes', () => saplList('comissoes/participacao/', { parlamentar: id }, 'composicao,cargo')),
      readSource('filiacoes', () => saplList('parlamentares/filiacao/', { parlamentar: id }, 'partido')),
      readSource('presencas', () => saplList('sessao/sessaoplenariapresenca/', { parlamentar: id }, 'sessao_plenaria')),
      readSource('votacoes', () => saplList('sessao/votoparlamentar/', { parlamentar: id }, 'votacao,ordem,expediente')),
      readSource('pronunciamentos', () => saplList('sessao/orador/', { parlamentar: id }, 'sessao_plenaria')),
      readSource('mesaDiretora', () => saplList('parlamentares/composicaomesa/', { parlamentar: id }, 'mesa_diretora,cargo')),
    ])

    const author = authors.find((item) => Number(item.object_id) === id)
    const [authorshipRows, norms, absenceRows, agendaPresenceRows, frontRows, blocRows] = await Promise.all([
      author ? readSource('autorias', () => saplList('materia/autoria/', { autor: author.id }, 'materia,autor')) : Promise.resolve([]),
      author ? readSource('normas', () => saplList('norma/autorianorma/', { autor: author.id }, 'norma,autor')) : Promise.resolve([]),
      readSource('justificativas', () => saplList('sessao/justificativaausencia/', { parlamentar: id }, 'sessao_plenaria')),
      readSource('presencasOrdem', () => saplList('sessao/presencaordemdia/', { parlamentar: id }, 'sessao_plenaria')),
      readSource('frentes', () => saplList('parlamentares/frenteparlamentar/', { parlamentar: id }, 'frente')),
      readSource('blocos', () => saplList('parlamentares/blocomembro/', { parlamentar: id }, 'bloco')),
    ])
    if (!author) { sources.autorias = 'unavailable'; sources.normas = 'unavailable' }
    let materials = []
    if (author && selectedMandate?.data_inicio_mandato) {
      materials = await readSource('proposicoes', () => saplList('materia/materialegislativa/', {
        autores: author.id,
        data_apresentacao__gte: termStart,
        data_apresentacao__lte: termEnd,
      }, 'tipo,regime_tramitacao,autores'))
    } else sources.proposicoes = author ? 'available' : 'unavailable'

    const mandateMatterIds = authorshipRows
      .filter((item) => withinDates(item.materia?.data_apresentacao, termStart, termEnd))
      .map((item) => Number(item.materia?.id ?? item.materia))
    const matterIds = [...new Set([...mandateMatterIds, ...materials.map((item) => Number(item.id))].filter(Number.isSafeInteger))]
    if (!matterIds.length && author) { sources.tramitacoes = 'available'; sources.documentos = 'available' }
    const authoredMaterialById = new Map(materials.map((item) => [Number(item.id), item]))
    const coauthorships = authorshipRows
      .filter((item) => withinDates(item.materia?.data_apresentacao, termStart, termEnd))
      .map((item) => {
        const material = authoredMaterialById.get(Number(item.materia?.id ?? item.materia))
        return {
          id: item.id,
          matterId: Number(item.materia?.id ?? item.materia),
          matter: item.materia?.__str__ ?? material?.__str__ ?? 'Matéria legislativa',
          date: item.materia?.data_apresentacao ?? material?.data_apresentacao ?? '',
          type: material?.tipo?.descricao ?? material?.tipo?.__str__ ?? '',
          status: material ? (material.em_tramitacao ? 'Em tramitação' : 'Fora de tramitação') : '',
          firstAuthor: Boolean(item.primeiro_autor),
          sourceUrl: apiOrPageUrl(item.materia?.link_detail_backend) || saplMatterUrl(item.materia),
        }
      })
      .filter((item) => item.date)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))

    const [tramitations, reportAssignments, attachments] = await Promise.all([
      matterIds.length ? readSource('tramitacoes', () => saplListByMatterIds('materia/tramitacao/', matterIds, { data_tramitacao__gte: termStart, data_tramitacao__lte: termEnd }, 'materia,unidade_tramitacao_local,unidade_tramitacao_destino,status')) : Promise.resolve([]),
      readSource('relatorias', () => saplList('materia/relatoria/', { parlamentar: id }, 'materia,comissao')),
      matterIds.length ? readSource('documentos', () => saplListByMatterIds('materia/documentoacessorio/', matterIds, {}, 'materia,tipo')) : Promise.resolve([]),
    ])

    const compositions = [...new Set(memberships.map((item) => item.composicao?.id).filter(Boolean))]
    const commissionDetails = compositions.length
      ? await readSource('comissoes', () => saplList('comissoes/composicao/', { id__in: compositions.join(',') }, 'comissao,periodo'))
      : []
    const commissionById = new Map(commissionDetails.map((item) => [item.id, item]))
    const commissionActivity = memberships
      .filter((item) => withinDates(item.data_designacao, termStart, termEnd))
      .map((item) => {
        const compositionId = item.composicao?.id ?? item.composicao
        const detail = commissionById.get(compositionId)
        const commission = detail?.comissao
        return {
          id: item.id,
          name: commission?.nome ?? commission?.__str__ ?? item.composicao?.__str__ ?? 'Comissão sem identificação na fonte',
          acronym: commission?.sigla ?? '',
          role: item.cargo?.nome ?? item.cargo?.__str__ ?? 'Membro',
          titular: Boolean(item.titular),
          startDate: item.data_designacao,
          endDate: item.data_desligamento || null,
          sourceUrl: apiOrPageUrl(item.link_detail_backend || detail?.link_detail_backend || item.composicao?.link_detail_backend || detail?.comissao?.link_detail_backend) || `${SAPL_ORIGIN}/comissao/`,
        }
      })
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))

    const firstAuthorByMatterId = new Map(coauthorships.map((item) => [item.matterId, item.firstAuthor]))
    const proposalActivity = materials
      .filter((item) => withinDates(item.data_apresentacao, termStart, termEnd))
      .map((item) => ({
        id: item.id,
        title: item.__str__ ?? 'Matéria legislativa',
        type: item.tipo?.descricao ?? item.tipo?.__str__ ?? '',
        summary: item.ementa ?? '',
        date: item.data_apresentacao,
        status: item.em_tramitacao ? 'Em tramitação' : 'Fora de tramitação',
        result: item.resultado ?? '',
        firstAuthor: firstAuthorByMatterId.get(Number(item.id)),
        sourceUrl: apiOrPageUrl(item.link_detail_backend) || `${SAPL_ORIGIN}/materia/${item.id}`,
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id)

    const partyHistory = affiliationRecords
      .filter((item) => (!item.data_desfiliacao || item.data_desfiliacao >= termStart) && item.data <= termEnd)
      .map((item) => ({
        id: item.id,
        party: item.partido?.nome ?? item.partido?.__str__ ?? item.__str__ ?? 'Partido não informado',
        startDate: item.data,
        endDate: item.data_desfiliacao || null,
        sourceUrl: apiOrPageUrl(item.link_detail_backend) || `${SAPL_ORIGIN}/parlamentar/${id}`,
      }))
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))

    const attendance = attendanceRecords
      .filter((item) => withinDates(item.sessao_plenaria?.data_inicio, termStart, termEnd))
      .map((item) => ({
        id: item.id,
        session: item.sessao_plenaria?.__str__ ?? 'Sessão plenária',
        date: item.sessao_plenaria?.data_inicio,
        sourceUrl: apiOrPageUrl(item.sessao_plenaria?.link_detail_backend) || saplSessionUrl(item.sessao_plenaria),
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))

    const votingActivity = votes
      .filter((item) => withinDates(item.data_hora ?? item.votacao?.data_hora, termStart, termEnd))
      .map((item) => ({
        id: item.id,
        matter: item.votacao?.__str__ ?? 'Registro de votação',
        choice: item.voto ?? 'Voto não informado',
        date: item.data_hora ?? item.votacao?.data_hora,
        sourceUrl: (() => {
          const agendaItem = item.ordem ?? item.expediente ?? item.votacao?.ordem ?? item.votacao?.expediente
          const sessionId = asRelationId(agendaItem?.sessao_plenaria)
          const matterId = asRelationId(agendaItem?.materia ?? item.votacao?.materia)
          const agendaType = item.expediente || item.votacao?.expediente ? 'expediente' : 'ordem'
          if (sessionId > 0 && agendaItem?.id && matterId > 0) return `${SAPL_ORIGIN}/sessao/${sessionId}/votacao-nominal-transparencia/${agendaItem.id}/${matterId}?materia=${agendaType}`
          if (matterId > 0) return `${SAPL_ORIGIN}/materia/${matterId}`
          if (sessionId > 0) return `${SAPL_ORIGIN}/sessao/${sessionId}/resumo`
          return `${SAPL_ORIGIN}/sessao/pesquisar-sessao`
        })(),
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))

    const speechActivity = speeches
      .filter((item) => withinDates(item.sessao_plenaria?.data_inicio, termStart, termEnd))
      .map((item) => ({
        id: item.id,
        session: item.sessao_plenaria?.__str__ ?? 'Sessão plenária',
        date: item.sessao_plenaria?.data_inicio,
        position: item.numero_ordem,
        sourceUrl: apiOrPageUrl(item.sessao_plenaria?.link_detail_backend) || saplSessionUrl(item.sessao_plenaria),
        documentUrl: item.url_discurso || item.upload_anexo || '',
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))

    const boardActivity = boardMemberships
      .map((item) => ({
        id: item.id,
        role: item.cargo?.nome ?? item.cargo?.__str__ ?? '',
        board: item.mesa_diretora?.__str__ ?? 'Mesa diretora',
        startDate: item.mesa_diretora?.data_inicio ?? '',
        endDate: item.mesa_diretora?.data_fim ?? null,
        sourceUrl: apiOrPageUrl(item.mesa_diretora?.link_detail_backend) || `${SAPL_ORIGIN}/parlamentar/${id}`,
      }))
      .filter((item) => (!item.startDate || item.startDate <= termEnd) && (!item.endDate || item.endDate >= termStart))

    const materialById = new Map(materials.map((item) => [Number(item.id), item]))
    const tramitationsActivity = tramitations
      .filter((item) => withinDates(item.data_tramitacao, termStart, termEnd))
      .map((item) => ({ id: item.id, matter: item.materia?.__str__ ?? materialById.get(Number(item.materia?.id ?? item.materia))?.__str__ ?? 'Matéria legislativa', date: item.data_tramitacao, status: item.status?.__str__ ?? item.status?.descricao ?? '', origin: item.unidade_tramitacao_local?.__str__ ?? '', destination: item.unidade_tramitacao_destino?.__str__ ?? '', description: item.descricao_tramitacao ?? '', sourceUrl: apiOrPageUrl(item.materia?.link_detail_backend) || saplMatterUrl(item.materia) }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    const rapporteurships = reportAssignments
      .filter((item) => (!item.data_designacao_relator || item.data_designacao_relator <= termEnd) && (!item.data_destituicao_relator || item.data_destituicao_relator >= termStart))
      .map((item) => ({ id: item.id, matter: item.materia?.__str__ ?? 'Matéria legislativa', commission: item.comissao?.nome ?? item.comissao?.__str__ ?? '', startDate: item.data_designacao_relator ?? '', endDate: item.data_destituicao_relator ?? null, sourceUrl: apiOrPageUrl(item.materia?.link_detail_backend) || saplMatterUrl(item.materia) }))
    const normsActivity = norms
      .filter((item) => { const normDate = item.norma?.data ?? item.norma?.data_publicacao; return withinDates(normDate, termStart, termEnd) })
      .map((item) => ({ id: item.id, title: item.norma?.__str__ ?? item.norma?.ementa ?? 'Norma jurídica', date: item.norma?.data ?? item.norma?.data_publicacao, summary: item.norma?.ementa ?? '', sourceUrl: apiOrPageUrl(item.norma?.link_detail_backend) || saplNormUrl(item.norma) }))
    const documentsActivity = attachments
      .filter((item) => Boolean(item.arquivo) && (!item.data || withinDates(item.data, termStart, termEnd)))
      .map((item) => ({ id: item.id, title: item.nome ?? item.__str__ ?? item.tipo?.__str__ ?? 'Documento público', date: item.data ?? '', url: apiOrPageUrl(item.arquivo), sourceUrl: apiOrPageUrl(item.materia?.link_detail_backend) || saplMatterUrl(item.materia) }))
    const absences = absenceRows
      .filter((item) => withinDates(item.sessao_plenaria?.data_inicio ?? item.data, termStart, termEnd))
      .map((item) => ({ id: item.id, session: item.sessao_plenaria?.__str__ ?? 'Sessão plenária', date: item.sessao_plenaria?.data_inicio ?? item.data, reason: item.justificativa ?? item.descricao ?? '', sourceUrl: apiOrPageUrl(item.sessao_plenaria?.link_detail_backend) || saplSessionUrl(item.sessao_plenaria) }))
    const agendaPresence = agendaPresenceRows
      .filter((item) => withinDates(item.sessao_plenaria?.data_inicio, termStart, termEnd))
      .map((item) => ({ id: item.id, session: item.sessao_plenaria?.__str__ ?? 'Ordem do dia', date: item.sessao_plenaria?.data_inicio, sourceUrl: apiOrPageUrl(item.sessao_plenaria?.link_detail_backend) || saplSessionUrl(item.sessao_plenaria) }))
    const fronts = frontRows.map((item) => ({ id: item.id, name: item.frente?.nome ?? item.frente?.__str__ ?? item.__str__ ?? 'Frente parlamentar', startDate: item.data_adesao ?? item.data_inicio ?? '', endDate: item.data_desligamento ?? item.data_fim ?? null, sourceUrl: apiOrPageUrl(item.frente?.link_detail_backend) || `${SAPL_ORIGIN}/parlamentar/${id}` }))
    const blocs = blocRows.map((item) => ({ id: item.id, name: item.bloco?.nome ?? item.bloco?.__str__ ?? item.__str__ ?? 'Bloco parlamentar', startDate: item.data_adesao ?? item.data_inicio ?? '', endDate: item.data_desligamento ?? item.data_fim ?? null, sourceUrl: apiOrPageUrl(item.bloco?.link_detail_backend) || `${SAPL_ORIGIN}/parlamentar/${id}` }))

    const biography = htmlToText(parliamentarian.biografia)

    const value = {
      status: 'available',
      source: 'SAPL · Câmara Municipal de Parauapebas',
      sourceUrl: `${SAPL_ORIGIN}/parlamentar/${id}`,
      sourceUpdatedAt: parliamentarian.data_ultima_atualizacao ?? null,
      parliamentarian: {
        id,
        name: parliamentarian.nome_parlamentar,
        fullName: parliamentarian.nome_completo,
        office: parliamentarian.numero_gab_parlamentar,
        profession: parliamentarian.profissao,
        email: parliamentarian.email,
        website: parliamentarian.endereco_web,
        biography,
        photoUrl: parliamentarian.fotografia ? `/api/representative-photo/${id}` : '',
      },
      mandate: selectedMandate ? {
        id: selectedMandate.id,
        startDate: selectedMandate.data_inicio_mandato,
        endDate: selectedMandate.data_fim_mandato,
        votesReceived: selectedMandate.votos_recebidos,
        titular: selectedMandate.titular,
        legislature: selectedMandate.legislatura?.numero ?? selectedMandate.legislatura,
      } : null,
      mandates: mandates.map((item) => ({ id: item.id, startDate: item.data_inicio_mandato, endDate: item.data_fim_mandato, votesReceived: item.votos_recebidos, titular: item.titular, legislature: item.legislatura?.numero ?? item.legislatura })),
      party: activeParty ? { name: activeParty.partido?.nome ?? activeParty.partido?.__str__ ?? '', acronym: activeParty.partido?.sigla ?? '', startDate: activeParty.data, endDate: activeParty.data_desfiliacao ?? null } : null,
      activities: {
        proposals: proposalActivity,
        coauthorships,
        tramitations: tramitationsActivity,
        committees: commissionActivity,
        rapporteurships,
        partyHistory,
        attendance,
        agendaPresence,
        absences,
        votes: votingActivity,
        speeches: speechActivity,
        board: boardActivity,
        norms: normsActivity,
        documents: documentsActivity,
        fronts,
        blocs,
      },
      sourceStatus: sources,
      refreshInProgress: profileBudgetExhausted,
      synchronizedAt: new Date().toISOString(),
    }
    const synchronizedAt = Date.now()
    const cacheTtl = profileBudgetExhausted ? 500 : Object.values(sources).some((status) => status !== 'available') ? 60 * 1000 : representativeProfileTtl
    representativeProfileCache.set(cacheKey, { time: synchronizedAt, ttl: cacheTtl, value })
    if (process.env.CLOUDFLARE_WORKER !== '1') {
      await fs.mkdir(representativeDataDirectory, { recursive: true })
      const tempPath = `${persistentProfilePath}.${process.pid}.tmp`
      await fs.writeFile(tempPath, JSON.stringify({ version: representativeProfileVersion, syncedAt: synchronizedAt, ttl: cacheTtl, value }), 'utf8')
      await fs.rename(tempPath, persistentProfilePath)
    }
    representativeProfileInFlight.delete(cacheKey)
    if (!res.headersSent) {
      res.setHeader('x-public-data-completeness', Object.values(sources).every((status) => status === 'available') ? 'complete' : 'partial')
      res.json(value)
    }
  } catch (error) {
    if (profileCacheKey) {
      representativeProfileInFlight.delete(profileCacheKey)
      if (staleProfile) representativeProfileCache.set(profileCacheKey, { time: Date.now(), value: { ...staleProfile, refreshFailed: true } })
    }
    if (!res.headersSent) next(error)
  }
})

app.get('/api/representative-photo/:id', async (req, res, next) => {
  try {
    const photoUrl = representativePhotos.get(String(req.params.id))
    if (!photoUrl) return res.sendStatus(404)
    const response = await fetch(photoUrl, { headers: { 'User-Agent': 'Portal-Transparencia-Parauapebas/1.0' }, signal: AbortSignal.timeout(12000) })
    if (!response.ok) return res.sendStatus(response.status)
    const contentType = response.headers.get('content-type') || 'image/jpeg'
    if (!contentType.startsWith('image/')) return res.sendStatus(415)
    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.send(Buffer.from(await response.arrayBuffer()))
  } catch (error) { next(error) }
})

app.get('/files/:collection/:year/:filename', async (req, res, next) => {
  try {
    const base = collections[req.params.collection]
    const year = integer(req.params.year, 0, 2015, 2026)
    if (!base || !year || !/^[\wÀ-ÿ.-]+\.csv$/u.test(req.params.filename)) return res.sendStatus(400)
    const file = path.join(base, String(year), req.params.filename)
    const resolved = path.resolve(file)
    if (!resolved.startsWith(path.resolve(base) + path.sep)) return res.sendStatus(400)
    const contents = await text(resolved)
    res.type('text/csv; charset=utf-8').attachment(path.basename(resolved)).send(contents)
  } catch (error) { next(error) }
})

const dist = path.join(root, 'dist')
if (process.env.CLOUDFLARE_WORKER !== '1') {
  app.use(express.static(dist, { index: false }))
  app.get(/.*/, async (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/files/')) return next()
    try { await fs.access(path.join(dist, 'index.html')); res.sendFile(path.join(dist, 'index.html')) } catch { next() }
  })
}

app.use((error, _req, res, _next) => {
  console.error(JSON.stringify({ event: 'api_request_failed', message: String(error?.message ?? error), stack: String(error?.stack ?? '').split('\n').slice(0, 4) }))
  res.status(500).json({ status: 'unavailable', error: 'Não foi possível consultar a fonte neste momento.' })
})

if (process.env.CLOUDFLARE_WORKER !== '1') app.listen(port, () => {
  console.log(`API disponível em http://localhost:${port}`)
  const syncQddExecution = () => fetchQddExecution(2026).catch((error) => {
    console.warn(`Não foi possível atualizar a execução da Câmara: ${error.message}`)
  })
  void syncQddExecution()
  const qddSyncTimer = setInterval(() => { void syncQddExecution() }, qddExecutionCacheTtlMs)
  qddSyncTimer.unref?.()
})
