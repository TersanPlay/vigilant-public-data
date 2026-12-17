import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ArrowDown, ArrowDownRight, ArrowLeft, ArrowUpRight, Banknote, BookOpenText, Building2, CalendarDays, CheckCircle2, Database, ExternalLink, FileText, Info, Landmark, Mail, MessageSquareText, Minus, Newspaper, ReceiptText, Scale, UsersRound, UserRound, Vote, History, ClipboardList, Search, X } from 'lucide-react'
import { LinkCard } from '@/components/ui/link-card'
import { PublicLeaderCard } from '@/components/ui/public-leader-card'
import { DateRangePicker } from '@/components/ui/date-picker'
import { MonthlyBarChart, type MonthlyBarChartItem } from '@/components/ui/monthly-bar-chart'
import type { DateRange } from 'react-day-picker'
import heroImage from '@/assets/hero-transparencia-parauapebas.jpg'
const RepresentativePage = lazy(() => import('@/pages/RepresentativePage').then((module) => ({ default: module.RepresentativePage })))
const Dashboard = lazy(() => import('@/pages/Dashboard').then((module) => ({ default: module.Dashboard })))
const LegislationPage = lazy(() => import('@/pages/LegislationPages').then((module) => ({ default: module.LegislationPage })))
const LegislationDetail = lazy(() => import('@/pages/LegislationPages').then((module) => ({ default: module.LegislationDetail })))
const BudgetGuidePage = lazy(() => import('@/pages/BudgetGuidePage').then((module) => ({ default: module.BudgetGuidePage })))
const QddGuidePage = lazy(() => import('@/pages/QddGuidePage').then((module) => ({ default: module.QddGuidePage })))
const BudgetExecutionPage = lazy(() => import('@/pages/BudgetExecutionPage').then((module) => ({ default: module.BudgetExecutionPage })))
import mayorImage from '@/assets/prefeito-aurelio-goiano.jpg'
import prdLogo from '@/assets/prd-logo.svg'
import pdtLogo from '@/assets/parties/pdt.svg'
import pvLogo from '@/assets/parties/pv.svg'
import psdbLogo from '@/assets/parties/psdb.svg'
import plLogo from '@/assets/parties/pl.svg'
import uniaoBrasilLogo from '@/assets/parties/uniao-brasil.svg'
import solidariedadeLogo from '@/assets/parties/solidariedade.svg'
import avanteLogo from '@/assets/parties/avante.svg'
import ptLogo from '@/assets/parties/pt.svg'

type Dataset = 'payroll' | 'servers'
type Row = Record<string, string | number | null | undefined>
type Breakdown = { label: string; value: number | null }
type Totals = { bruto: number; descontos: number; liquido: number; servidores: number; mediaBruta: number; vencimentos: number; gratificacoes: number; auxilios: number; ferias: number; redutor: number; byLotacao: Breakdown[]; byCargo: Breakdown[]; byVinculo: Breakdown[]; ativos: number; custoBruto: number; admissions: number; departures: number; history: { year: number; month: number; active: number; gross: number; admissions?: number; departures?: number; available?: boolean }[]; mediaPorCargo: Breakdown[] }
type QueryResult = { status: string; rows: Row[]; total: number; pages: number; page: number; totals: Totals; options: { cargos: string[]; lotacoes: string[]; vinculos?: string[] }; downloadUrl: string }
type Representative = { id: number; nome: string; nomeCompleto: string; gabinete: string; profissao: string; partido?: string; legislatura?: number | null; inicioMandato?: string; fimMandato?: string; fotografia: string; presidente: boolean }
type HomePayrollPoint = { year: number; month: number; active: number; gross: number; available: boolean; thirteenthGross?: number; thirteenthAvailable?: boolean }

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const preciseMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const compactMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 })
const months = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
const emptyTotals: Totals = { bruto: 0, descontos: 0, liquido: 0, servidores: 0, mediaBruta: 0, vencimentos: 0, gratificacoes: 0, auxilios: 0, ferias: 0, redutor: 0, byLotacao: [], byCargo: [], byVinculo: [], ativos: 0, custoBruto: 0, admissions: 0, departures: 0, history: [], mediaPorCargo: [] }

function App() {
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/folha-pagamento') return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando o painel de folha…</div>}><Dashboard dataset="payroll" /></Suspense>
  if (path === '/quem-trabalha') return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando o painel de servidores…</div>}><Dashboard dataset="servers" /></Suspense>
  if (path === '/legislacao') return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando a consulta legislativa…</div>}><LegislationPage /></Suspense>
  if (path === '/orcamento-publico') return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando o guia de orçamento público…</div>}><BudgetGuidePage /></Suspense>
  if (path === '/qdd-camara') return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando o guia da LOA e do QDD…</div>}><QddGuidePage /></Suspense>
  if (path === '/execucao-orcamentaria-camara') return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando a execução do orçamento…</div>}><BudgetExecutionPage /></Suspense>
  const legislationPath = path.match(/^\/legislacao\/(\d+)$/)
  if (legislationPath) return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando o documento legislativo…</div>}><LegislationDetail id={Number(legislationPath[1])} /></Suspense>
  const representativePath = path.match(/^\/vereadores\/(\d+)(?:-[^/]+)?$/)
  if (representativePath) return <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Carregando o painel parlamentar…</div>}><RepresentativePage id={Number(representativePath[1])} /></Suspense>
  return <Home />
}

function BrandNav() {
  return <header className="site-header"><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a></nav></header>
}

function slugify(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function formatPoliticalDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return 'Não informado'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)))
}

function Home() {
  const [representatives, setRepresentatives] = useState<Representative[]>([])
  const [representativesLoading, setRepresentativesLoading] = useState(true)
  const [representativesUnavailable, setRepresentativesUnavailable] = useState(false)
  const [representativeQuery, setRepresentativeQuery] = useState(() => (new URLSearchParams(window.location.search).get('representative') ?? '').slice(0, 120))
  const [representativeParty, setRepresentativeParty] = useState(() => new URLSearchParams(window.location.search).get('party') || 'all')
  const [showAllRepresentatives, setShowAllRepresentatives] = useState(false)
  const [payrollYear, setPayrollYear] = useState(2026)
  const [payrollMonth, setPayrollMonth] = useState<number | null>(null)
  const [payrollHistory, setPayrollHistory] = useState<HomePayrollPoint[]>([])
  const [payrollLoading, setPayrollLoading] = useState(true)
  const [payrollUnavailable, setPayrollUnavailable] = useState(false)
  useEffect(() => { fetch('/api/representatives').then((r) => r.json()).then((data) => setRepresentatives(data.rows ?? [])).catch(() => { setRepresentatives([]); setRepresentativesUnavailable(true) }).finally(() => setRepresentativesLoading(false)) }, [])
  useEffect(() => {
    const syncDirectoryFilters = () => {
      const params = new URLSearchParams(window.location.search)
      setRepresentativeQuery((params.get('representative') ?? '').slice(0, 120))
      setRepresentativeParty(params.get('party') || 'all')
    }
    window.addEventListener('popstate', syncDirectoryFilters)
    return () => window.removeEventListener('popstate', syncDirectoryFilters)
  }, [])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (representativeQuery) url.searchParams.set('representative', representativeQuery)
    else url.searchParams.delete('representative')
    if (representativeParty !== 'all') url.searchParams.set('party', representativeParty)
    else url.searchParams.delete('party')
    window.history.replaceState(null, '', url)
  }, [representativeQuery, representativeParty])
  useEffect(() => {
    const controller = new AbortController()
    setPayrollLoading(true)
    setPayrollUnavailable(false)
    fetch(`/api/payroll?year=${payrollYear}&month=11&page=1&pageSize=10&history=true`, { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error('A série da folha está temporariamente indisponível.') ; return response.json() as Promise<{ totals?: { history?: HomePayrollPoint[] } }> })
      .then((data) => {
        const history = data.totals?.history ?? []
        const latest = history.filter((point) => point.available).at(-1)
        setPayrollHistory(history)
        setPayrollMonth(latest?.month ?? null)
        setPayrollUnavailable(!latest)
      })
      .catch((cause: Error) => { if (cause.name !== 'AbortError') setPayrollUnavailable(true) })
      .finally(() => { if (!controller.signal.aborted) setPayrollLoading(false) })
    return () => controller.abort()
  }, [payrollYear])
  const representativePartyOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const person of representatives) {
      const label = person.partido?.trim()
      if (!label) continue
      const key = label.toLocaleUpperCase('pt-BR')
      const option = counts.get(key)
      counts.set(key, { label: option?.label ?? label, count: (option?.count ?? 0) + 1 })
    }
    return [...counts.entries()].map(([key, option]) => ({ key, ...option })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  }, [representatives])
  const hasRepresentativeFilters = Boolean(representativeQuery.trim()) || representativeParty !== 'all'
  const visibleRepresentatives = useMemo(() => {
    const normalizedQuery = representativeQuery.trim().toLocaleLowerCase('pt-BR')
    return representatives.filter((person) => {
      if (representativeParty !== 'all' && person.partido?.trim().toLocaleUpperCase('pt-BR') !== representativeParty) return false
      if (!normalizedQuery) return true
      return [person.nome, person.nomeCompleto, person.partido, person.gabinete].some((value) => value?.toLocaleLowerCase('pt-BR').includes(normalizedQuery))
    })
  }, [representatives, representativeQuery, representativeParty])
  const displayedRepresentatives = !hasRepresentativeFilters && !showAllRepresentatives ? visibleRepresentatives.slice(0, 8) : visibleRepresentatives
  const directoryReturnParams = new URLSearchParams()
  if (representativeQuery) directoryReturnParams.set('representative', representativeQuery)
  if (representativeParty !== 'all') directoryReturnParams.set('party', representativeParty)
  const directoryReturnUrl = `/${directoryReturnParams.size ? `?${directoryReturnParams}` : ''}#representantes`
  const yearPayroll = payrollHistory.filter((point) => point.year === payrollYear)
  const availableYearPayroll = yearPayroll.filter((point) => point.available)
  const annualPayrollTotal = availableYearPayroll.reduce((total, point) => total + point.gross, 0)
  const annualPayrollPeopleMonths = availableYearPayroll.reduce((total, point) => total + point.active, 0)
  const annualPayrollAverage = availableYearPayroll.length ? annualPayrollTotal / availableYearPayroll.length : 0
  const thirteenthPayroll = yearPayroll.find((point) => point.thirteenthAvailable)
  const thirteenthPayrollAmount = thirteenthPayroll?.thirteenthGross ?? 0
  const estimatedThirteenth = thirteenthPayroll ? thirteenthPayrollAmount : annualPayrollAverage
  const annualPayrollEstimate = annualPayrollAverage * 12 + estimatedThirteenth
  const missingPayrollMonths = 12 - availableYearPayroll.length
  const selectedPayroll = yearPayroll.find((point) => point.month === payrollMonth && point.available) ?? yearPayroll.filter((point) => point.available).at(-1)
  const previousPayroll = selectedPayroll ? payrollHistory.filter((point) => point.available && (point.year < selectedPayroll.year || (point.year === selectedPayroll.year && point.month < selectedPayroll.month))).sort((a, b) => a.year - b.year || a.month - b.month).at(-1) : undefined
  const payrollChange = selectedPayroll && previousPayroll ? selectedPayroll.gross - previousPayroll.gross : null
  const payrollChangePercent = payrollChange !== null && previousPayroll?.gross ? payrollChange / previousPayroll.gross * 100 : null
  const peopleChange = selectedPayroll && previousPayroll ? selectedPayroll.active - previousPayroll.active : null
  const homePayrollChartItems: MonthlyBarChartItem[] = yearPayroll.map((point) => ({
    id: `${point.year}-${point.month}`,
    label: months[point.month - 1].slice(0, 3),
    value: point.available ? point.gross : null,
    description: point.available ? `${months[point.month - 1]} de ${point.year}, ${preciseMoney.format(point.gross)}, ${point.active} pessoas na folha` : `${months[point.month - 1]} de ${point.year}, sem dados disponíveis`,
  }))
  const selectedPayrollId = selectedPayroll ? `${selectedPayroll.year}-${selectedPayroll.month}` : null
  return <><div className="ambient" aria-hidden="true"/><BrandNav/><main id="conteudo"><section className="hero home-hero"><div className="hero-copy"><p className="eyebrow"><span/> DADOS PÚBLICOS · CÂMARA MUNICIPAL</p><h1>O dinheiro público,<br/><em>à vista de todos.</em></h1><p className="lede">Consulte despesas com pessoal e conheça quem trabalha na Câmara. Dados oficiais, explicados com clareza e sem cadastro.</p><dl className="trust-row"><div><dt>Dados de pessoal</dt><dd>2015 — 2026</dd></div><div><dt>Órgão</dt><dd>Câmara Municipal</dd></div><div><dt>Acesso</dt><dd>Livre e sem cadastro</dd></div></dl></div><figure className="home-hero-visual"><img src={heroImage} alt="Cidadã consulta informações em um computador portátil em casa." fetchPriority="high"/></figure><a className="home-scroll-cue" href="#home-payroll-title">Explore os dados da folha <ArrowDown aria-hidden="true"/></a></section>
    <section className="home-payroll-explorer" aria-labelledby="home-payroll-title">
      <div className="home-payroll-heading"><div><p className="eyebrow"><span/> FOLHA DA CÂMARA · DADOS OFICIAIS</p><h2 id="home-payroll-title">Acompanhe a folha mês a mês.</h2><p>Explore os valores informados e veja quantas pessoas aparecem na folha de cada competência.</p></div><div className="home-payroll-year"><label htmlFor="home-payroll-year">Ano de referência</label><Select value={String(payrollYear)} onValueChange={(value) => { setPayrollYear(Number(value)); setPayrollMonth(null) }}><SelectTrigger id="home-payroll-year" className="ui-select-trigger"><SelectValue/></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectGroup>{Array.from({length:12},(_,index)=>2026-index).map((year)=><SelectItem key={year} value={String(year)}>{year}</SelectItem>)}</SelectGroup></SelectContent></Select></div></div>
      {payrollLoading ? <div className="home-payroll-loading" role="status" aria-live="polite"><div className="public-data-loading-message"><span className="public-data-loading-indicator" aria-hidden="true"/><span><strong>Consultando a folha oficial</strong><small>Buscando as competências disponíveis para {payrollYear}.</small></span></div><Skeleton className="h-24 w-full rounded-xl" aria-hidden="true"/><Skeleton className="h-36 w-full rounded-xl" aria-hidden="true"/></div> : payrollUnavailable || !yearPayroll.some((point)=>point.available) ? <div className="home-payroll-empty" role="status"><Info aria-hidden="true"/><p>{payrollUnavailable ? `Não foi possível consultar a série da folha de ${payrollYear} agora.` : `A consulta foi concluída, mas não há competências com dados disponíveis para ${payrollYear}. Isso não significa remuneração igual a zero.`} Consulte o painel para verificar outros períodos.</p><a href={`/folha-pagamento?year=${payrollYear}`}>Abrir folha de pagamento <ArrowLeft aria-hidden="true"/></a></div> : <>
        <div className="home-payroll-content"><div className="home-payroll-summary" aria-live="polite"><span className="home-payroll-summary-icon"><Banknote aria-hidden="true"/></span><p className="eyebrow">{selectedPayroll ? `${months[selectedPayroll.month-1]} DE ${selectedPayroll.year}` : 'COMPETÊNCIA'}</p><h3>{selectedPayroll ? preciseMoney.format(selectedPayroll.gross) : 'Selecione um mês'}</h3><p>Remuneração bruta informada</p><div className="home-payroll-people"><UsersRound aria-hidden="true"/><strong>{selectedPayroll ? selectedPayroll.active : '—'}</strong><span>pessoas na folha</span></div>{selectedPayroll && previousPayroll ? <div className="home-payroll-change" aria-label={`Variação em relação a ${months[previousPayroll.month-1]} de ${previousPayroll.year}`}><span className="home-payroll-change-icon" aria-hidden="true">{payrollChange === 0 ? <Minus/> : payrollChange !== null && payrollChange > 0 ? <ArrowUpRight/> : <ArrowDownRight/>}</span><div className="home-payroll-change-copy"><small>Variação desde {months[previousPayroll.month-1]} de {previousPayroll.year}</small><strong>{payrollChange === 0 ? 'Sem variação' : `${payrollChange !== null && payrollChange > 0 ? 'Aumento' : 'Redução'} de ${preciseMoney.format(Math.abs(payrollChange ?? 0))}${payrollChangePercent === null ? '' : ` (${Math.abs(payrollChangePercent).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)`}`}</strong><span>{peopleChange === null || peopleChange === 0 ? 'Sem mudança no número de pessoas' : `${peopleChange > 0 ? '+' : '−'}${Math.abs(peopleChange)} ${Math.abs(peopleChange) === 1 ? 'pessoa' : 'pessoas'} na folha`}</span></div></div> : <p className="home-payroll-change-empty">Sem competência anterior disponível para comparação.</p>}<a className="home-payroll-link" href={selectedPayroll ? `/folha-pagamento?year=${selectedPayroll.year}&month=${selectedPayroll.month}` : `/folha-pagamento?year=${payrollYear}`}>Explorar esta competência <ExternalLink aria-hidden="true"/></a></div>
          <div className="home-payroll-chart-panel"><div className="home-payroll-chart-heading"><div><h3>Remuneração bruta por mês</h3><p aria-live="polite" aria-atomic="true">{selectedPayroll ? `${months[selectedPayroll.month-1]} de ${selectedPayroll.year} está selecionado. Escolha outra coluna para comparar as competências.` : 'Selecione uma coluna para consultar os detalhes.'}</p></div><span>{payrollYear}</span></div><div className="home-payroll-annual" aria-live="polite"><div className="home-payroll-annual-total"><span>Estimativa anual incluindo o 13º · {payrollYear}</span><strong>{preciseMoney.format(annualPayrollEstimate)}</strong></div><div className="home-payroll-annual-details"><span><strong>{availableYearPayroll.length} de 12</strong> meses regulares com arquivo</span><span><strong>{preciseMoney.format(annualPayrollTotal)}</strong> bruto regular já registrado</span><span><strong>{thirteenthPayroll ? preciseMoney.format(thirteenthPayrollAmount) : `${preciseMoney.format(estimatedThirteenth)} (estimado)`}</strong> 13º salário</span></div><p>{missingPayrollMonths ? `Projeção dos meses regulares pela média das competências disponíveis. ${missingPayrollMonths} ${missingPayrollMonths === 1 ? 'mês está' : 'meses estão'} sem arquivo.` : 'Soma das 12 competências regulares publicadas.'} {thirteenthPayroll ? '13º incluído conforme o arquivo oficial.' : 'Como o arquivo oficial do 13º ainda não está disponível, ele foi estimado pela média mensal.'}</p></div><MonthlyBarChart className="home-payroll-chart" ariaLabel={`Folha de pagamento por competência em ${payrollYear}`} items={homePayrollChartItems} formatValue={(value) => compactMoney.format(value)} selectedId={selectedPayrollId} onSelect={(item) => setPayrollMonth(Number(item.id.split('-')[1]))}/><div className="home-payroll-chart-note"><Info aria-hidden="true"/><span>Meses sem arquivo são identificados como indisponíveis. O valor bruto soma as rubricas positivas; descontos e redutor aparecem separadamente no painel. O 13º é incluído no resumo anual, com valor identificado ou estimado.</span></div></div></div>
      </>}
      <div className="home-payroll-source"><Database aria-hidden="true"/><span>Fonte oficial: CSV da folha de pagamento da Câmara Municipal</span><a href="https://transparencia.parauapebas.pa.leg.br/rh/folha-de-pagamento/" target="_blank" rel="noreferrer">Consultar fonte <ExternalLink aria-hidden="true"/></a></div>
    </section>
    <section className="quick-services" aria-labelledby="quick-services-title"><div className="section-heading"><div><p className="eyebrow"><span/> SERVIÇOS AO CIDADÃO</p><h2 id="quick-services-title">Acesse os principais serviços.</h2></div><p>Atalhos para consultar dados da Câmara e acessar canais oficiais do Município.</p></div><div className="service-grid">
      <LinkCard href="/folha-pagamento" title="Folha de pagamento" description="Consulte remunerações, despesas com pessoal e pagamentos dos servidores." icon={<Banknote aria-hidden="true"/>} external={false}/>
      <LinkCard href="/quem-trabalha" title="Quem trabalha na Câmara?" description="Conheça servidores, cargos, funções, vínculos e departamentos da Câmara Municipal." icon={<UsersRound aria-hidden="true"/>} external={false}/>
      <LinkCard href="/legislacao" title="Leis e projetos" description="Pesquise leis municipais, normas da Câmara e documentos legislativos no SAPL." icon={<BookOpenText aria-hidden="true"/>} external={false}/>
      <LinkCard href="/orcamento-publico" title="Planejamento e orçamento" description="Entenda LOA, QDD e os documentos que mostram o planejamento dos gastos públicos." icon={<Scale aria-hidden="true"/>} external={false}/>
      <LinkCard href="/qdd-camara" title="Orçamento da Câmara por ação" description="Consulte a LOA, empenhos, liquidações e pagamentos, com acesso às fontes oficiais." icon={<FileText aria-hidden="true"/>} external={false}/>
      <LinkCard href="/execucao-orcamentaria-camara" title="Execução do orçamento da Câmara" description="Acompanhe valores empenhados, liquidados e pagos e sua evolução mensal." icon={<ReceiptText aria-hidden="true"/>} external={false}/>
      <LinkCard href="https://apps.ioepa.com.br/Parauapebas/Busca" title="Diário Oficial" description="Consulte atos administrativos e publicações oficiais do Município." icon={<Newspaper aria-hidden="true"/>} external/>
      <LinkCard href="https://sistemas.parauapebas.pa.leg.br/sic/" title="Acesso à informação (SIC)" description="Solicite informações públicas e acompanhe suas solicitações." icon={<MessageSquareText aria-hidden="true"/>} external/>
    </div></section>
    <section className="executive-section" aria-labelledby="executive-title"><div className="section-heading"><div><p className="eyebrow"><span/> PODER EXECUTIVO</p><h2 id="executive-title">Acompanhe a gestão municipal.</h2><p>Consulte informações e serviços nos canais oficiais da Prefeitura de Parauapebas.</p></div><div className="executive-leadership" aria-label="Prefeito e vice-prefeito de Parauapebas"><PublicLeaderCard name="Aurélio Goiano" legalName="Aurélio Ramos de Oliveira Neto" role="PREFEITO MUNICIPAL" href="https://parauapebas.pa.gov.br/galeria-dos-prefeitos/" sourceLabel="Ver cadastro oficial da Prefeitura" image={{src:mayorImage}}/><PublicLeaderCard name="Chico das Cortinas" legalName="Francisco Alves de Souza" role="VICE-PREFEITO" href="https://parauapebas.pa.gov.br/wp-content/uploads/2026/12/2026.12.01-extra.pdf#page=1" sourceLabel="Diário Oficial · 1º de dezembro de 2026" icon={<UserRound aria-hidden="true"/>}/></div></div><div className="executive-grid">
      <LinkCard href="https://transparencia.parauapebas.pa.gov.br/" title="Portal da Transparência Municipal" description="Acesse receitas, despesas, contratos, obras e dados de servidores da Prefeitura." icon={<Landmark aria-hidden="true"/>} external/>
      <LinkCard href="https://parauapebas.pa.gov.br/agenda-do-prefeito/" title="Prefeito e agenda" description="Consulte a agenda e as informações públicas do Gabinete do Prefeito." icon={<Building2 aria-hidden="true"/>} external/>
      <LinkCard href="https://parauapebas.pa.gov.br/lista-secretarias/" title="Secretarias municipais" description="Encontre as secretarias e os canais de atendimento da administração municipal." icon={<UsersRound aria-hidden="true"/>} external/>
    </div></section>
    <section className="representatives home-representatives" id="representantes"><div className="section-heading"><div><p className="eyebrow"><span/> PODER LEGISLATIVO</p><h2>Quem representa você.</h2></div><p>Parlamentares ativos retornados pela fonte oficial do SAPL.</p></div><div className="representative-directory-tools"><label className="representative-search" htmlFor="representative-search"><Search aria-hidden="true"/><Input id="representative-search" type="search" maxLength={120} value={representativeQuery} onChange={(event) => setRepresentativeQuery(event.target.value)} placeholder="Buscar por nome, partido ou gabinete" aria-label="Buscar vereador por nome, partido ou gabinete" aria-controls="representative-directory"/></label>{hasRepresentativeFilters && <button className="representative-clear" type="button" onClick={() => { setRepresentativeQuery(''); setRepresentativeParty('all') }}><X aria-hidden="true"/> Limpar filtros</button>}<p className="representative-result-count" aria-live="polite">{representativesLoading ? 'Carregando representantes…' : hasRepresentativeFilters ? `${visibleRepresentatives.length} de ${representatives.length} parlamentares` : `${representatives.length} parlamentares`}</p></div>{representativePartyOptions.length > 0 && <div className="representative-party-filter" role="group" aria-label="Filtrar vereadores por partido"><span className="representative-party-filter-label">PARTIDO</span><button type="button" className={`representative-party-chip${representativeParty === 'all' ? ' is-selected' : ''}`} aria-pressed={representativeParty === 'all'} onClick={() => setRepresentativeParty('all')}><span>Todos</span><small>{representatives.length}</small></button>{representativePartyOptions.map((party) => <button type="button" key={party.key} className={`representative-party-chip${representativeParty === party.key ? ' is-selected' : ''}`} aria-pressed={representativeParty === party.key} onClick={() => setRepresentativeParty(party.key)}><span>{party.label}</span><small>{party.count}</small></button>)}</div>}<div className="people-grid" id="representative-directory" aria-busy={representativesLoading}>{representativesLoading && <div className="public-data-loading-message" role="status" aria-live="polite"><span className="public-data-loading-indicator" aria-hidden="true"/><span><strong>Consultando a lista oficial</strong><small>Buscando os parlamentares cadastrados no SAPL.</small></span></div>}{representativesLoading ? Array.from({ length: 4 }, (_, index) => <article className="person person-loading" key={index} aria-hidden="true"><div className="person-photo"><Skeleton className="person-loading-photo"/></div><div><Skeleton className="person-loading-line"/><Skeleton className="person-loading-line"/><Skeleton className="person-loading-line"/></div></article>) : displayedRepresentatives.map((person) => <a className="person person-link" key={person.id} href={`/vereadores/${person.id}-${slugify(person.nome)}?return=${encodeURIComponent(directoryReturnUrl)}`} aria-label={`Ver perfil de ${person.nome}`}><div className="person-photo">{person.fotografia ? <img src={person.fotografia} alt="" loading="lazy"/> : <span>{person.nome.slice(0,2)}</span>}</div><div><small>Gabinete {person.gabinete || 'não informado'}</small><h3>{person.nome}</h3><p>{person.nomeCompleto}</p><div className="person-term-meta">{person.partido && <span>{person.partido}</span>}{person.legislatura && <span>{person.legislatura}ª Legislatura</span>}{person.inicioMandato && <span>{formatPoliticalDate(person.inicioMandato)} – {formatPoliticalDate(person.fimMandato)}</span>}</div><span className="person-profile-hint">Ver atuação no mandato <ExternalLink aria-hidden="true"/></span></div></a>)}</div>{!representativesLoading && !hasRepresentativeFilters && representatives.length > 8 && <button type="button" className="representative-expand" aria-expanded={showAllRepresentatives} aria-controls="representative-directory" onClick={() => setShowAllRepresentatives((value) => !value)}>{showAllRepresentatives ? 'Mostrar menos' : `Ver todos os ${representatives.length} parlamentares`}<ArrowDown aria-hidden="true"/></button>}{!representativesLoading && !representativesUnavailable && visibleRepresentatives.length === 0 && <div className="representative-empty" role="status"><Search aria-hidden="true"/><strong>Nenhum parlamentar encontrado</strong><span>Ajuste a busca ou o partido selecionado para ampliar os resultados.</span><button type="button" onClick={() => { setRepresentativeQuery(''); setRepresentativeParty('all') }}>Mostrar todos</button></div>}{representativesUnavailable && <p className="representative-unavailable" role="status">Não foi possível consultar a lista do SAPL agora. <a href="https://sapl.parauapebas.pa.leg.br/parlamentar/" target="_blank" rel="noreferrer">Abrir a fonte oficial <ExternalLink aria-hidden="true"/></a></p>}<a className="source-button" href="https://sapl.parauapebas.pa.leg.br/parlamentar/" target="_blank" rel="noreferrer">Ver fonte oficial no SAPL →</a></section>
    </main><footer><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Câmara Municipal de Parauapebas<br/>Av. Sônia Cortês, Qd. 33, Lote Especial · Beira Rio II</p></footer></>
}

export default App
