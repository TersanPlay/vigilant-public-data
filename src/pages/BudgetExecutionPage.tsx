import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, CircleHelp, Database, Download, FileSearch, Landmark, ReceiptText, RefreshCw, Search, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

const officialExpenses = 'https://www.governotransparente.com.br/transparencia/45079589/consulta/consolidada/empenho?clean=false'
const officialExpenseTotals = 'https://www.governotransparente.com.br/transparencia/45079589/consulta/consolidada?agrup=12&clean=false'
const officialExpenseTypes = 'https://www.governotransparente.com.br/acessoinfo/45079589/liquidacaoportipo'
const officialOpenData = 'http://www.governotransparente.com.br/dadosabertos/45079589?clean=false'

type ExpenseType = { code: string; name: string; records: number; committed: number; liquidated: number; paid: number }
type ExpenseMovement = { kind: string; date: string; document: string; supplier: string; amount: number; registrationStatus: string; id: number | null; idEmpenho: number | null; invoiceType: string; invoiceNumber: string; invoiceSeries: string; invoiceDate: string }
type ExecutionData = {
  year: number
  checkedAt: string
  latestTransactionDate: string
  records: number
  committed: number
  liquidated: number
  paid: number
  monthlyCommitments: [string, number][]
  paidNatureCount: number
  expenseTypes: ExpenseType[]
  expenseRecords: ExpenseRecord[]
  cancelledRecords?: number
  sourceEntityCode?: string
  sourceLabel?: string
  sourceUrl?: string
  detailEndpointAvailable?: boolean
  includesCancelledRecords?: boolean
  movementEndpoints?: { key: string; label: string; available: boolean; total: number | null; error?: string }[]
}
type ExpenseRecord = {
  id: number | null
  number: string
  date: string
  issueDate?: string
  supplier: string
  description: string
  nature: string
  natureCode: string
  committed: number
  liquidated: number
  paid: number
  function: string
  subfunction: string
  fundingSource: string
  registrationStatus?: string
  multiplier?: number
  cnpjCpf?: string
  modality?: string
  unit?: string
  type?: string
  program?: string
  activity?: string
  classification?: string
  sourceEntityCode?: string
  exerciseId?: number | null
  movements?: ExpenseMovement[]
}

const executionSnapshot: ExecutionData = {
  year: 2026,
  checkedAt: '2026-12-17T00:00:00-03:00',
  latestTransactionDate: '2026-12-10',
  records: 642,
  committed: 69871554.51,
  liquidated: 68525853.85,
  paid: 67734951.75,
  paidNatureCount: 17,
  monthlyCommitments: [
    ['Jan', 10066966.16], ['Fev', 5447540.99], ['Mar', 5704170.37], ['Abr', 6186773.71],
    ['Mai', 5712687.67], ['Jun', 5054942.05], ['Jul', 5377603.73], ['Ago', 6429437.67],
    ['Set', 4780241.74], ['Out', 4872499.29], ['Nov', 6535449.20], ['Dez', 3703241.93],
  ],
  expenseTypes: [
    { code: '3.1.90.11.00', name: 'Vencimentos e vantagens fixas', records: 188, committed: 37148941.35, liquidated: 37148941.35, paid: 37148941.35 },
    { code: '3.3.90.46.00', name: 'Auxílio-alimentação', records: 60, committed: 10378190.13, liquidated: 10378190.13, paid: 10378190.13 },
    { code: '3.3.90.39.00', name: 'Serviços de terceiros — pessoa jurídica', records: 109, committed: 9741110.58, liquidated: 8663428.23, paid: 8582542.99 },
    { code: '3.1.90.13.00', name: 'Obrigações patronais', records: 118, committed: 7976506.25, liquidated: 7976506.25, paid: 7317286.35 },
    { code: '3.3.90.30.00', name: 'Material de consumo', records: 33, committed: 1791499.30, liquidated: 1641142.71, paid: 1590345.75 },
    { code: '3.3.90.35.00', name: 'Serviços de consultoria', records: 1, committed: 588000, liquidated: 539000, paid: 539000 },
    { code: '3.3.90.33.00', name: 'Passagens e despesas com locomoção', records: 1, committed: 562500, liquidated: 494038.87, paid: 494038.87 },
  ],
  expenseRecords: [],
  sourceEntityCode: '45079589',
  sourceLabel: 'Portal ASPEC · exercício 2023–2026',
  sourceUrl: 'https://www.governotransparente.com.br/transparencia/45079589/consulta/consolidada/empenho?clean=false',
}

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function OfficialLink({ href, children }: { href: string; children: string }) {
  return <a className="budget-source-link" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight aria-hidden="true" /></a>
}

function compactMillions(value: number) {
  return `${(value / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`
}

function displayDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Data não informada'
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function BudgetExecutionPage() {
  const [executionData, setExecutionData] = useState<ExecutionData>(executionSnapshot)
  const [selectedYear, setSelectedYear] = useState(2026)
  const [availableYears, setAvailableYears] = useState<number[]>([2026])
  const [recordsAvailable, setRecordsAvailable] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(true)
  const [syncStatus, setSyncStatus] = useState<'live' | 'cached' | 'stale' | 'snapshot'>('snapshot')
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [monthFilter, setMonthFilter] = useState('all')
  const [natureFilter, setNatureFilter] = useState('all')
  const [recordPage, setRecordPage] = useState(1)
  const [selectedRecord, setSelectedRecord] = useState<ExpenseRecord | null>(null)
  const [recordDetailLoading, setRecordDetailLoading] = useState(false)
  const [recordDetailError, setRecordDetailError] = useState(false)
  const [recordDetailRevision, setRecordDetailRevision] = useState(0)
  const refreshInFlight = useRef(new Map<number, boolean>())
  const selectedYearRef = useRef(selectedYear)

  const refreshExecution = useCallback(async (year: number) => {
    if (refreshInFlight.current.get(year)) return
    refreshInFlight.current.set(year, true)
    if (selectedYearRef.current === year) setIsRefreshing(true)
    try {
      const response = await fetch(`/api/qdd-execution?year=${year}`, { cache: 'no-store' })
      if (!response.ok) throw new Error(`Falha HTTP ${response.status}`)
      const payload = await response.json()
      if (selectedYearRef.current === year) {
        setExecutionData({
          ...payload,
          monthlyCommitments: payload.monthlyCommitments.map((item: { month: string; value: number } | [string, number]) => Array.isArray(item) ? item : [item.month, item.value]),
          expenseRecords: Array.isArray(payload.expenseRecords) ? payload.expenseRecords : [],
        })
        setRecordsAvailable(Array.isArray(payload.expenseRecords))
        setRecordPage(1)
        setSyncStatus(payload.cacheStatus === 'stale' ? 'stale' : payload.cacheStatus === 'cached' ? 'cached' : 'live')
        setRefreshFailed(Boolean(payload.refreshFailed))
      }
    } catch {
      if (selectedYearRef.current === year) {
        setRefreshFailed(true)
        setSyncStatus((status) => status === 'snapshot' ? status : 'stale')
      }
    } finally {
      refreshInFlight.current.delete(year)
      if (selectedYearRef.current === year) setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void fetch('/api/qdd-execution-years', { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('Não foi possível consultar os exercícios disponíveis')
      return response.json()
    }).then((payload) => {
      if (!active || !Array.isArray(payload.years)) return
      const years = payload.years.map((item: { year: number }) => Number(item.year)).filter((year: number) => Number.isInteger(year))
      if (years.length) setAvailableYears(years)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    selectedYearRef.current = selectedYear
    void refreshExecution(selectedYear)
    const interval = window.setInterval(() => {
      if (!document.hidden) void refreshExecution(selectedYear)
    }, 5 * 60 * 1000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshExecution(selectedYear)
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
    }
  }, [refreshExecution, selectedYear])

  useEffect(() => {
    const id = selectedRecord?.id
    if (!selectedRecord || !id || !executionData.detailEndpointAvailable || selectedRecord.unit) return
    const controller = new AbortController()
    setRecordDetailLoading(true)
    setRecordDetailError(false)
    void fetch(`/api/qdd-execution/${executionData.year}/records/${id}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Falha ao consultar detalhes do empenho')
        return response.json()
      })
      .then((detail) => setSelectedRecord((current) => current?.id === id ? {
        ...current,
        ...Object.fromEntries(Object.entries(detail).filter(([, value]) => typeof value !== 'string' || value.trim())),
      } : current))
      .catch((error) => { if (error.name !== 'AbortError') setRecordDetailError(true) })
      .finally(() => { if (!controller.signal.aborted) setRecordDetailLoading(false) })
    return () => controller.abort()
  }, [selectedRecord?.id, executionData.year, executionData.detailEndpointAvailable, recordDetailRevision])

  const checkedAtText = syncStatus === 'snapshot'
    ? '17/12/2026'
    : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(executionData.checkedAt))
  const latestDate = executionData.latestTransactionDate ? executionData.latestTransactionDate.split('-').reverse().join('/') : 'não informada'
  const syncLabel = refreshFailed
    ? `Fonte indisponível. Última consulta ${checkedAtText}`
    : syncStatus === 'snapshot'
      ? `Dados da consulta de ${checkedAtText}`
      : `Fonte consultada ${syncStatus === 'cached' ? 'recentemente' : 'em'} ${checkedAtText}`

  const filteredRecords = executionData.expenseRecords
    .filter((record) => {
      const normalizedSearch = searchTerm.trim().toLocaleLowerCase('pt-BR')
      const searchMatch = !normalizedSearch || `${record.number} ${record.supplier} ${record.description} ${record.nature} ${record.natureCode}`.toLocaleLowerCase('pt-BR').includes(normalizedSearch)
      const monthMatch = monthFilter === 'all' || record.date.slice(5, 7) === monthFilter
      const natureMatch = natureFilter === 'all' || record.natureCode === natureFilter
      return searchMatch && monthMatch && natureMatch
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0))
  const recordPageSize = 10
  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / recordPageSize))
  const visibleRecords = filteredRecords.slice((recordPage - 1) * recordPageSize, recordPage * recordPageSize)
  const recordTotals = filteredRecords.reduce((totals, record) => ({
    committed: totals.committed + record.committed * (record.multiplier ?? 1),
    liquidated: totals.liquidated + record.liquidated,
    paid: totals.paid + record.paid,
  }), { committed: 0, liquidated: 0, paid: 0 })

  const exportFilteredRecords = () => {
    const columns: [keyof ExpenseRecord, string][] = [
      ['number', 'Número do empenho'], ['date', 'Data'], ['supplier', 'Fornecedor'], ['description', 'Objeto / histórico'],
      ['nature', 'Natureza da despesa'], ['natureCode', 'Código da natureza'], ['committed', 'Empenhado'],
      ['liquidated', 'Liquidado'], ['paid', 'Pago'], ['registrationStatus', 'Situação'], ['cnpjCpf', 'CPF / CNPJ'], ['modality', 'Modalidade'],
      ['unit', 'Unidade orçamentária'], ['function', 'Função'], ['subfunction', 'Subfunção'], ['program', 'Programa'], ['activity', 'Atividade'],
      ['classification', 'Classificação econômica'], ['fundingSource', 'Fonte de recurso'],
    ]
    const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [columns.map(([, label]) => cell(label)).join(';'), ...filteredRecords.map((record) => columns.map(([key]) => cell(record[key])).join(';'))].join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const download = document.createElement('a')
    download.href = url
    download.download = `empenhos-camara-${executionData.year}.csv`
    download.click()
    URL.revokeObjectURL(url)
  }

  return <>
    <header className="site-header"><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a></nav></header>
    <main id="conteudo" className="budget-guide qdd-guide qdd-execution-page page-shell">
      <a className="budget-back" href="/qdd-camara"><ArrowLeft aria-hidden="true"/>Voltar ao orçamento previsto</a>

      <section className="qdd-dashboard-hero" aria-labelledby="execution-title">
        <div>
          <p className="eyebrow"><span/> EXECUÇÃO ORÇAMENTÁRIA · {executionData.year}</p>
          <h1 id="execution-title">Acompanhe o orçamento da Câmara em execução.</h1>
          <p className="budget-lede">Veja os valores empenhados, liquidados e pagos, como eles evoluem durante o ano e quais naturezas concentram os lançamentos publicados.</p>
          <a className="qdd-execution-cta" href="#execucao-detalhada">Ver dados de execução <ArrowUpRight aria-hidden="true"/></a>
        </div>
        <article className="qdd-total-card qdd-execution-hero-card">
          <span className="budget-card-icon"><Landmark aria-hidden="true"/></span>
          <p>Registros publicados</p>
          <strong>{executionData.records.toLocaleString('pt-BR')}</strong>
          <small>Último lançamento identificado em {latestDate}</small>
        </article>
      </section>

      <section className="qdd-reading-note qdd-execution-reading-note" aria-label="Diferença entre os estágios da despesa">
        <strong>Como ler a execução.</strong>
        <span><b>Empenhado</b> é o valor reservado. <b>Liquidado</b> corresponde ao que foi verificado após a entrega ou serviço. <b>Pago</b> é o que teve pagamento registrado. Esses valores descrevem etapas diferentes da despesa.</span>
      </section>

      <section id="execucao-detalhada" className="qdd-execution-section" aria-labelledby="qdd-execution-title">
        <div className="budget-section-heading"><div><p className="eyebrow"><span/> EXECUÇÃO ORÇAMENTÁRIA · {executionData.year}</p><h2 id="qdd-execution-title">Valores registrados pela Câmara</h2></div><div className="qdd-year-picker"><label htmlFor="qdd-execution-year">Exercício</label><Select value={String(selectedYear)} onValueChange={(value) => { const year = Number(value); setSelectedYear(year); setSelectedRecord(null); setSearchTerm(''); setMonthFilter('all'); setNatureFilter('all'); setRecordPage(1); setRecordsAvailable(false); setIsRefreshing(true) }}><SelectTrigger id="qdd-execution-year" aria-label="Selecionar ano da execução"><SelectValue placeholder="Selecione o ano"/></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectGroup>{availableYears.map((year) => <SelectItem key={year} value={String(year)}>{year}{year === 2026 ? ' · dados atuais' : ''}</SelectItem>)}</SelectGroup></SelectContent></Select><p>Exercícios disponíveis: {availableYears[0] ?? 2011}–{availableYears[availableYears.length - 1] ?? 2026}</p></div></div>
        <div className="qdd-execution-meta"><span className={`qdd-live-dot${refreshFailed ? ' qdd-live-dot-error' : ''}`} aria-hidden="true"/><strong aria-live="polite">{isRefreshing ? `Consultando exercício ${selectedYear}…` : syncLabel}</strong><span>{executionData.records.toLocaleString('pt-BR')} lançamentos. O mais recente é de {latestDate}. A consulta automática ocorre a cada 5 minutos.{executionData.cancelledRecords ? ` Inclui ${executionData.cancelledRecords.toLocaleString('pt-BR')} registros anulados. O valor empenhado desses registros é abatido, enquanto liquidações e pagamentos já registrados permanecem nos seus estágios.` : executionData.includesCancelledRecords === false ? ' A fonte usada para este exercício não inclui empenhos anulados na lista.' : ''}</span><button className="qdd-refresh-button" type="button" onClick={() => void refreshExecution(selectedYear)} disabled={isRefreshing} aria-label="Atualizar valores da fonte oficial"><RefreshCw aria-hidden="true" className={isRefreshing ? 'qdd-spinning' : ''}/><span>{isRefreshing ? 'Atualizando' : 'Atualizar'}</span></button></div>
        <div className="qdd-execution-kpis">
          <article><span><ReceiptText aria-hidden="true"/> Empenhado</span><strong>{money.format(executionData.committed)}</strong><small>Valor reservado para despesas autorizadas.</small></article>
          <article><span><FileSearch aria-hidden="true"/> Liquidado</span><strong>{money.format(executionData.liquidated)}</strong><small>Despesa verificada após a entrega ou prestação.</small></article>
          <article><span><Wallet aria-hidden="true"/> Pago</span><strong>{money.format(executionData.paid)}</strong><small>Pagamentos registrados na consulta.</small></article>
        </div>

        <section className="qdd-monthly-panel" aria-labelledby="qdd-monthly-title">
          <div className="qdd-subheading"><div><h3 id="qdd-monthly-title">Empenhos registrados por mês</h3><p>Valor empenhado agrupado pela data do registro. Isso não indica em que mês ocorreu o pagamento.</p></div><span className="qdd-period-tag">{executionData.year} · último registro {latestDate}</span></div>
          <div className="qdd-monthly-chart" role="img" aria-label={`Gráfico de empenhos por mês de registro em ${executionData.year}. ${executionData.monthlyCommitments.map(([month, amount]) => `${month} ${money.format(amount)}`).join('; ')}.`}>
            {executionData.monthlyCommitments.map(([month, amount]) => <div className="qdd-month-column" key={month} title={`${month}: ${money.format(amount)}`}><span className="qdd-month-value">{compactMillions(amount)}</span><span className="qdd-month-track"><i style={{ height: `${Math.max(3, amount / Math.max(...executionData.monthlyCommitments.map((item) => item[1]), 1) * 100)}%` }}/></span><strong>{month}</strong></div>)}
          </div>
          <p className="qdd-chart-note">Os valores seguem a data de registro do empenho. O exercício em andamento é parcial e pode mudar quando a fonte oficial publicar novos lançamentos.</p>
        </section>

        <section className="qdd-expense-panel" aria-labelledby="qdd-expenses-title">
          <div className="qdd-subheading"><div><h3 id="qdd-expenses-title">Principais naturezas da despesa</h3><p>Valores totais por classificação orçamentária, não por gabinete.</p></div><span className="qdd-period-tag">7 de {executionData.paidNatureCount} naturezas com pagamentos</span></div>
          <div className="qdd-table-wrap"><table className="qdd-expense-table"><caption className="sr-only">Empenhado, liquidado e pago por natureza de despesa na consulta de {executionData.year}</caption><thead><tr><th scope="col">Natureza da despesa</th><th scope="col">Lançamentos</th><th scope="col">Empenhado</th><th scope="col">Liquidado</th><th scope="col">Pago</th></tr></thead><tbody>{executionData.expenseTypes.map((item) => <tr key={item.code}><th scope="row"><span>{item.name}</span><small>{item.code}</small></th><td>{item.records}</td><td>{money.format(item.committed)}</td><td>{money.format(item.liquidated)}</td><td>{money.format(item.paid)}</td></tr>)}</tbody></table></div>
          <p className="qdd-chart-note">A tabela mostra as sete naturezas com maior valor pago. Ela não representa todas as despesas do exercício.</p>
        </section>

        <section className="qdd-records-panel" aria-labelledby="qdd-records-title">
          <div className="qdd-subheading"><div><h3 id="qdd-records-title">Lançamentos de empenho</h3><p>Pesquise por número, fornecedor ou objeto. Os valores mostram as etapas registradas para cada empenho.</p></div><span className="qdd-period-tag">{recordsAvailable ? `${filteredRecords.length.toLocaleString('pt-BR')} resultados` : 'Detalhamento da fonte'}</span></div>
          <div className="qdd-record-filters" role="group" aria-label="Filtros dos lançamentos de empenho">
            <div className="qdd-record-search"><label htmlFor="qdd-record-search">Buscar empenho, fornecedor ou objeto</label><div><Search aria-hidden="true"/><Input id="qdd-record-search" type="search" placeholder="Ex.: fornecedor, número ou descrição" value={searchTerm} onChange={(event) => { setSearchTerm(event.target.value); setRecordPage(1) }}/></div></div>
            <div className="qdd-record-filter"><label htmlFor="qdd-record-month">Mês do empenho</label><Select value={monthFilter} onValueChange={(value) => { setMonthFilter(value); setRecordPage(1) }}><SelectTrigger id="qdd-record-month"><SelectValue/></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectGroup><SelectItem value="all">Todos os meses</SelectItem>{['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'].map((month, index) => <SelectItem key={month} value={String(index + 1).padStart(2, '0')}>{month}</SelectItem>)}</SelectGroup></SelectContent></Select></div>
            <div className="qdd-record-filter"><label htmlFor="qdd-record-nature">Natureza da despesa</label><Select value={natureFilter} onValueChange={(value) => { setNatureFilter(value); setRecordPage(1) }}><SelectTrigger id="qdd-record-nature"><SelectValue/></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectGroup><SelectItem value="all">Todas as naturezas</SelectItem>{[...new Map(executionData.expenseRecords.filter((record) => record.natureCode).map((record) => [record.natureCode, record.nature])).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([code, label]) => <SelectItem key={code} value={code}>{code} · {label.replace(/^\d+(?:\.\d+)*\s*-\s*/, '')}</SelectItem>)}</SelectGroup></SelectContent></Select></div>
            <div className="qdd-record-filter-actions"><Button type="button" variant="outline" onClick={exportFilteredRecords} disabled={!filteredRecords.length}><Download aria-hidden="true"/>Exportar CSV</Button><Button type="button" variant="ghost" onClick={() => { setSearchTerm(''); setMonthFilter('all'); setNatureFilter('all'); setRecordPage(1) }} disabled={!searchTerm && monthFilter === 'all' && natureFilter === 'all'}>Limpar filtros</Button></div>
          </div>
          <p className="qdd-record-filter-note">A lista e a exportação respeitam os filtros selecionados. Registros anulados são destacados e abatidos apenas do valor empenhado. Esta fonte não identifica gabinete ou centro de custo com segurança.</p>
          <div className="qdd-table-wrap qdd-records-table-wrap"><table className="qdd-expense-table qdd-records-table"><caption className="sr-only">Lançamentos de empenho da Câmara Municipal de Parauapebas em {executionData.year}. Selecione uma linha para ver o empenho completo.</caption><thead><tr><th scope="col">Empenho / data</th><th scope="col">Fornecedor</th><th scope="col">Objeto / histórico</th><th scope="col">Natureza</th></tr></thead><tbody>
            {visibleRecords.map((record, index) => {
              return <tr key={record.id ?? `${record.number}-${index}`} className="qdd-record-row" tabIndex={0} aria-label={`Abrir empenho ${record.number}, ${record.supplier || 'fornecedor não informado'}`} onClick={() => setSelectedRecord(record)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedRecord(record) } }}>
                <th scope="row"><span>{record.number || 'Número não informado'}</span><small>{displayDate(record.date)}</small>{record.multiplier === -1 && <span className="qdd-cancelled-badge">Anulado · abatido do empenhado</span>}</th>
                <td className="qdd-record-supplier">{record.supplier || 'Fornecedor não informado'}</td>
                <td className="qdd-record-description">{record.description || 'Histórico não informado'}</td>
                <td className="qdd-record-nature"><span>{record.nature || 'Natureza não informada'}</span><small>{record.natureCode || 'Código não informado'}</small></td>
              </tr>
            })}
          </tbody></table>
            {!recordsAvailable && <div className="qdd-records-empty" role="status">{isRefreshing ? 'Consultando os lançamentos detalhados na fonte oficial…' : 'Não foi possível consultar os lançamentos detalhados agora. Tente atualizar ou abra a fonte oficial.'}</div>}
            {recordsAvailable && !filteredRecords.length && <div className="qdd-records-empty" role="status">Nenhum empenho corresponde aos filtros selecionados.</div>}
          </div>
          {recordsAvailable && filteredRecords.length > 0 && <div className="qdd-records-footer"><div className="qdd-records-filtered-total"><strong>Total dos resultados filtrados</strong><span>Empenhado {money.format(recordTotals.committed)}</span><span>Liquidado {money.format(recordTotals.liquidated)}</span><span>Pago {money.format(recordTotals.paid)}</span></div><nav className="qdd-record-pagination" aria-label="Paginação dos empenhos"><Button type="button" variant="outline" size="sm" onClick={() => setRecordPage((page) => Math.max(1, page - 1))} disabled={recordPage <= 1}>Anterior</Button><span aria-live="polite">Página {recordPage} de {pageCount}</span><Button type="button" variant="outline" size="sm" onClick={() => setRecordPage((page) => Math.min(pageCount, page + 1))} disabled={recordPage >= pageCount}>Próxima</Button></nav></div>}
        </section>

        <Sheet open={selectedRecord !== null} onOpenChange={(open) => { if (!open) setSelectedRecord(null) }}>
          <SheetContent side="right" className="qdd-record-sheet" aria-describedby="qdd-record-sheet-description">
            {selectedRecord && (() => {
              const detailUrl = new URL(officialExpenses)
              detailUrl.searchParams.set('numempen', selectedRecord.number)
              return <>
                <SheetHeader className="qdd-record-sheet-header">
                  <p className="eyebrow"><span/> DETALHES DO EMPENHO · {executionData.year}</p>
                  <SheetTitle>Empenho {selectedRecord.number || 'sem número'}</SheetTitle>
                  <SheetDescription id="qdd-record-sheet-description">Informações publicadas pela consulta oficial de execução orçamentária.</SheetDescription>
                </SheetHeader>
                <div className="qdd-record-sheet-body">
                  <section className="qdd-record-sheet-section" aria-label="Identificação do empenho">
                    <h3>Identificação</h3>
                    <dl><div><dt>Data do registro</dt><dd>{displayDate(selectedRecord.date)}</dd></div>{selectedRecord.issueDate && selectedRecord.issueDate !== selectedRecord.date && <div><dt>Data original do empenho</dt><dd>{displayDate(selectedRecord.issueDate)}</dd></div>}<div><dt>Fornecedor</dt><dd>{selectedRecord.supplier || 'Não informado'}</dd></div>{selectedRecord.cnpjCpf && <div><dt>CPF / CNPJ</dt><dd>{selectedRecord.cnpjCpf}</dd></div>}{selectedRecord.type && <div><dt>Tipo de empenho</dt><dd>{selectedRecord.type}</dd></div>}<div><dt>Natureza da despesa</dt><dd>{selectedRecord.nature || 'Não informada'}{selectedRecord.natureCode && <small>{selectedRecord.natureCode}</small>}</dd></div>{selectedRecord.registrationStatus && <div><dt>Situação no registro</dt><dd>{selectedRecord.registrationStatus}{selectedRecord.multiplier === -1 && <small>Valor empenhado abatido. Liquidações e pagamentos já registrados são mantidos.</small>}</dd></div>}{selectedRecord.modality && <div><dt>Modalidade</dt><dd>{selectedRecord.modality}</dd></div>}</dl>
                  </section>
                  <section className="qdd-record-sheet-section" aria-label="Objeto e histórico">
                    <h3>Objeto / histórico</h3>{recordDetailLoading ? <p role="status">Carregando detalhes do empenho…</p> : recordDetailError ? <div className="qdd-detail-error" role="alert"><p>Não foi possível carregar os detalhes adicionais deste registro.</p><Button type="button" variant="outline" onClick={() => setRecordDetailRevision((revision) => revision + 1)}>Tentar novamente</Button></div> : <p>{selectedRecord.description || (executionData.detailEndpointAvailable ? 'Histórico não informado pela fonte.' : 'Detalhe adicional não disponível no endpoint consultado.')}</p>}
                  </section>
                  <section className="qdd-record-sheet-section" aria-label="Valores por etapa da despesa">
                    <h3>Valores registrados</h3>
                    <dl className="qdd-record-amounts"><div><dt>Empenhado</dt><dd>{money.format(selectedRecord.committed * (selectedRecord.multiplier ?? 1))}</dd></div><div><dt>Liquidado</dt><dd>{money.format(selectedRecord.liquidated)}</dd></div><div><dt>Pago</dt><dd>{money.format(selectedRecord.paid)}</dd></div></dl>
                  </section>
                  <section className="qdd-record-sheet-section qdd-movements-section" aria-label="Histórico de liquidações e pagamentos">
                    <h3>Liquidações e pagamentos relacionados</h3>
                    {selectedRecord.movements?.length ? <ol className="qdd-movement-list">{[...selectedRecord.movements].sort((a, b) => b.date.localeCompare(a.date)).map((movement, index) => {
                      const movementLabels: Record<string, string> = { liquidations: 'Liquidação', payments: 'Pagamento', restLiquidations: 'Liquidação de restos a pagar', restPayments: 'Pagamento de restos a pagar' }
                      return <li key={`${movement.kind}-${movement.id ?? index}`}><div className="qdd-movement-heading"><strong>{movementLabels[movement.kind] ?? movement.kind}</strong><span>{displayDate(movement.date)}</span></div><dl><div><dt>Documento</dt><dd>{movement.document || 'Não informado'}</dd></div><div><dt>Valor do movimento</dt><dd>{money.format(movement.amount)}</dd></div><div><dt>Situação</dt><dd>{movement.registrationStatus}</dd></div>{movement.invoiceNumber && <div><dt>Nota fiscal</dt><dd>{[movement.invoiceType, movement.invoiceNumber, movement.invoiceSeries && `série ${movement.invoiceSeries}`].filter(Boolean).join(' · ')}{movement.invoiceDate && <small>Emitida em {displayDate(movement.invoiceDate)}</small>}</dd></div>}</dl></li>
                    })}</ol> : <p>Nenhum movimento relacionado foi retornado para este empenho pelas APIs de liquidação e pagamento.</p>}
                    {executionData.movementEndpoints && <div className="qdd-movement-source-status" aria-label="Disponibilidade das fontes de movimentos">{executionData.movementEndpoints.map((endpoint) => <span key={endpoint.key} data-available={endpoint.available}>{endpoint.available ? `${endpoint.label}: ${endpoint.total?.toLocaleString('pt-BR') ?? 0} registros consultados` : `${endpoint.label}: indisponível nesta consulta`}</span>)}</div>}
                  </section>
                  {(selectedRecord.unit || selectedRecord.function || selectedRecord.subfunction || selectedRecord.program || selectedRecord.activity || selectedRecord.classification || selectedRecord.fundingSource) && <section className="qdd-record-sheet-section" aria-label="Classificação orçamentária"><h3>Classificação orçamentária</h3><dl>{selectedRecord.unit && <div><dt>Unidade orçamentária</dt><dd>{selectedRecord.unit}</dd></div>}{selectedRecord.function && <div><dt>Função</dt><dd>{selectedRecord.function}</dd></div>}{selectedRecord.subfunction && <div><dt>Subfunção</dt><dd>{selectedRecord.subfunction}</dd></div>}{selectedRecord.program && <div><dt>Programa</dt><dd>{selectedRecord.program}</dd></div>}{selectedRecord.activity && <div><dt>Atividade</dt><dd>{selectedRecord.activity}</dd></div>}{selectedRecord.classification && <div><dt>Classificação econômica</dt><dd>{selectedRecord.classification}</dd></div>}{selectedRecord.fundingSource && <div><dt>Fonte de recurso</dt><dd>{selectedRecord.fundingSource}</dd></div>}</dl></section>}
                  {executionData.detailEndpointAvailable && recordDetailError && <p className="qdd-detail-source-fallback">A fonte oficial ainda pode ser consultada diretamente.</p>}
                  <OfficialLink href={selectedRecord.sourceEntityCode ? `https://www.governotransparente.com.br/transparencia/${selectedRecord.sourceEntityCode}/consulta/consolidada/empenho?clean=false${selectedRecord.number ? `&numempen=${encodeURIComponent(selectedRecord.number)}` : ''}` : detailUrl.toString()}>Consultar este empenho na fonte oficial</OfficialLink>
                </div>
              </>
            })()}
          </SheetContent>
        </Sheet>

        <section className="qdd-granularity-note qdd-unit-note" aria-labelledby="qdd-unit-title">
          <span className="budget-explainer-icon"><CircleHelp aria-hidden="true"/></span>
          <div><p className="eyebrow">LIMITE DO DADO DISPONÍVEL</p><h2 id="qdd-unit-title">A fonte não identifica os gastos por gabinete</h2><p>Os registros retornados identificam o órgão como Câmara Municipal e trazem natureza, fornecedor, histórico e valores. Não há um campo confiável de gabinete ou centro de custo para atribuir pagamentos a um vereador, gabinete ou departamento com segurança. Para pedir esse recorte à Câmara, use o Serviço de Informação ao Cidadão.</p><OfficialLink href="https://sistemas.parauapebas.pa.leg.br/sic/">Solicitar informação pelo SIC</OfficialLink></div>
        </section>
      </section>

      <section className="qdd-source-panel qdd-execution-sources" aria-label="Consultas oficiais de execução"><span className="budget-sources-icon"><Database aria-hidden="true"/></span><div><h2>Explore os registros oficiais</h2><p>{executionData.sourceLabel ?? 'Portal ASPEC'} · exercício {executionData.year}. Os exercícios anteriores podem usar versões diferentes do portal e apresentar campos distintos. Totais e detalhamento seguem os dados disponíveis no conjunto oficial daquele ano.</p></div><div className="budget-source-actions"><OfficialLink href={executionData.sourceUrl ?? officialExpenses}>Abrir fonte do exercício selecionado</OfficialLink><OfficialLink href={officialExpenseTotals}>Despesas totais consolidadas</OfficialLink><OfficialLink href={officialExpenseTypes}>Liquidações por tipo</OfficialLink><OfficialLink href={officialOpenData}>Dados abertos</OfficialLink></div></section>
    </main>
    <footer className="budget-footer"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer>
  </>
}
