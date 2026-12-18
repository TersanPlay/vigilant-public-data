import { useEffect, useMemo, useState } from 'react'
import { ptBR } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ArrowLeft, ArrowLeftRight, BookOpenText, Building2, CalendarDays, CheckCircle2, Database, ExternalLink, FileText, Info, Landmark, Mail, MessageSquareText, Newspaper, Scale, Search, UsersRound, X } from 'lucide-react'
import { LinkCard } from '@/components/ui/link-card'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { DateRange } from 'react-day-picker'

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

type LegislationItem = { id: number; title: string; number: string; year: string; typeId: string; type: string; summary: string; index: string; date: string; publishedAt: string; publishedAtEnd: string; textUrl: string; sourceUrl: string; linkMatter: number | null; origin: string; authors: { id: number; name: string }[]; subjects: string[]; status: string }
type LegislationResults = { status: string; count: number; page: number; pageSize: number; pages: number; rows: LegislationItem[]; featured: LegislationItem[]; types: { id: number; label: string }[]; authors: { id: number; name: string }[]; subjects: { id: number; label: string }[]; sourceUrl: string; source: string; queriedAt: string; sourceSnapshotAt?: string; administrativeActs: { status: string; message: string; alternativeSourceUrl: string } }
type LegislationDetailData = { status: string; sourceUrl: string; source: string; record: LegislationItem & { note: string; linkedMatter: { id: number; title: string; sourceUrl: string } | null; related: { id: number; title: string; summary: string; relation: string; sourceUrl: string }[]; attachments: { id: number; title: string; url: string; year: string }[]; citations: { id: number; label: string; summary: string; sourceUrl: string }[]; articulatedTexts: { id: number; title: string; summary: string; type: string; sourceUrl: string; fullText: { id: number; order: number; level: number; label: string; text: string; links: { label: string; url: string }[]; startDate: string; endDate: string; revoked: boolean; unconstitutional: boolean }[] }[]; publications: { id: number; date: string; issue: string; year: string; url: string }[] } }

const legislationCategories = [
  { title: 'Lei Orgânica Municipal', query: 'Lei Orgânica', detail: 'Texto municipal fundamental e emendas localizadas no SAPL.' },
  { title: 'Regimento Interno', query: 'Regimento Interno', detail: 'Normas que organizam o funcionamento da Câmara.' },
  { title: 'Leis Ordinárias', query: 'Lei Ordinária', detail: 'Leis municipais aprovadas pelo Legislativo.' },
  { title: 'Leis Complementares', query: 'Lei Complementar', detail: 'Leis complementares municipais.' },
  { title: 'Resoluções', query: 'Resolução', detail: 'Normas ligadas à organização e às atividades legislativas.' },
  { title: 'Decretos Legislativos', query: 'Decreto Legislativo', detail: 'Atos de competência do Poder Legislativo.' },
  { title: 'Portarias', query: 'Portaria', detail: 'Atos administrativos expedidos pela Câmara, quando publicados na fonte.' },
  { title: 'Regulamentos Internos', query: 'Regulamento Interno', detail: 'Normas e procedimentos institucionais.' },
  { title: 'Instruções Normativas', query: 'Instrução Normativa', detail: 'Orientações e procedimentos institucionais.' },
  { title: 'Atos da Mesa Diretora', query: 'Mesa Diretora', detail: 'Decisões e atos da Mesa registrados nas fontes consultadas.' },
  { title: 'Estatuto dos Servidores', query: 'Estatuto dos Servidores', detail: 'Regras do regime jurídico dos servidores.' },
  { title: 'Plano de Cargos e Carreiras', query: 'Plano de Cargos', detail: 'Legislação sobre estrutura funcional e remuneratória.' },
]

function classifyLegislation(item: Pick<LegislationItem, 'type' | 'origin'>) {
  if (/executivo|prefeitura/i.test(item.type)) return 'Ato do Poder Executivo'
  if (/lei|emenda/i.test(item.type) && item.origin === 'M') return 'Lei municipal · aprovada pelo Legislativo'
  if (/resolu[cç][aã]o|decreto legislativo|regimento|portaria|instru[cç][aã]o normativa/i.test(item.type)) return 'Norma expedida pelo Legislativo'
  return 'Norma jurídica · órgão não identificado'
}

function LegislationPage() {
  const [data, setData] = useState<LegislationResults | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryRequest, setRetryRequest] = useState(0)
  const [sourceProgress, setSourceProgress] = useState<{ loadedPages: number; totalPages: number | null } | null>(null)
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q')?.slice(0, 120) ?? '')
  const [debouncedQuery, setDebouncedQuery] = useState(query)
  const [type, setType] = useState(() => new URLSearchParams(window.location.search).get('type')?.slice(0, 40) ?? '')
  const [year, setYear] = useState(() => new URLSearchParams(window.location.search).get('year')?.slice(0, 4) ?? '')
  const [number, setNumber] = useState(() => new URLSearchParams(window.location.search).get('number')?.slice(0, 12) ?? '')
  const [author, setAuthor] = useState(() => new URLSearchParams(window.location.search).get('author')?.slice(0, 40) ?? '')
  const [subject, setSubject] = useState(() => new URLSearchParams(window.location.search).get('subject')?.slice(0, 40) ?? '')
  const [origin, setOrigin] = useState(() => new URLSearchParams(window.location.search).get('origin')?.slice(0, 1) ?? '')
  const [vigency, setVigency] = useState(() => new URLSearchParams(window.location.search).get('vigency')?.slice(0, 24) ?? '')
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const search = new URLSearchParams(window.location.search)
    const parseDate = (value: string | null) => {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
      const [y, m, d] = value.split('-').map(Number)
      const date = new Date(y, m - 1, d)
      return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : undefined
    }
    const from = parseDate(search.get('from'))
    const to = parseDate(search.get('to'))
    return from || to ? { from, to } : undefined
  })
  const [page, setPage] = useState(() => {
    const requested = Number(new URLSearchParams(window.location.search).get('page'))
    return Number.isInteger(requested) && requested > 0 ? Math.min(requested, 10000) : 1
  })
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedQuery(query), 300); return () => window.clearTimeout(timer) }, [query])
  useEffect(() => {
    const syncFromAddress = () => {
      const search = new URLSearchParams(window.location.search)
      setQuery(search.get('q')?.slice(0, 120) ?? '')
      setDebouncedQuery(search.get('q')?.slice(0, 120) ?? '')
      setType(search.get('type')?.slice(0, 40) ?? '')
      setYear(search.get('year')?.slice(0, 4) ?? '')
      setNumber(search.get('number')?.slice(0, 12) ?? '')
      setAuthor(search.get('author')?.slice(0, 40) ?? '')
      setSubject(search.get('subject')?.slice(0, 40) ?? '')
      setOrigin(search.get('origin')?.slice(0, 1) ?? '')
      setVigency(search.get('vigency')?.slice(0, 24) ?? '')
      const parseDate = (value: string | null) => {
        if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
        const [y, m, d] = value.split('-').map(Number)
        const date = new Date(y, m - 1, d)
        return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : undefined
      }
      const from = parseDate(search.get('from'))
      const to = parseDate(search.get('to'))
      setDateRange(from || to ? { from, to } : undefined)
      const requested = Number(search.get('page'))
      setPage(Number.isInteger(requested) && requested > 0 ? Math.min(requested, 10000) : 1)
    }
    window.addEventListener('popstate', syncFromAddress)
    return () => window.removeEventListener('popstate', syncFromAddress)
  }, [])
  useEffect(() => {
    const url = new URL(window.location.href)
    const filters: Record<string, string> = { q: query.trim(), type, year, number, author, subject, origin, vigency }
    for (const [key, value] of Object.entries(filters)) {
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    const toDate = (date?: Date) => date ? [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-') : ''
    const from = toDate(dateRange?.from)
    const to = toDate(dateRange?.to)
    if (from) url.searchParams.set('from', from); else url.searchParams.delete('from')
    if (to) url.searchParams.set('to', to); else url.searchParams.delete('to')
    if (page > 1) url.searchParams.set('page', String(page)); else url.searchParams.delete('page')
    window.history.replaceState(null, '', url)
  }, [query, type, year, number, author, subject, origin, vigency, dateRange, page])
  const params = useMemo(() => {
    const value = new URLSearchParams({ page: String(page), pageSize: '20' })
    const filters: Record<string, string> = { q: debouncedQuery, type, year, number, author, subject, origin, vigency }
    for (const [key, filter] of Object.entries(filters)) if (filter) value.set(key, filter)
    const toDate = (date?: Date) => date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : ''
    if (dateRange?.from) value.set('from', toDate(dateRange.from))
    if (dateRange?.to) value.set('to', toDate(dateRange.to))
    return value
  }, [page, debouncedQuery, type, year, number, author, subject, origin, vigency, dateRange])
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setSourceProgress(null)
    const loadResults = async () => {
      for (let attempt = 0; attempt < 20 && !controller.signal.aborted; attempt += 1) {
        const response = await fetch(`/api/legislation?${params}`, { signal: controller.signal })
        if (response.status === 503) {
          const result = await response.json().catch(() => null) as { retryable?: boolean; progress?: { loadedPages: number; totalPages: number | null } } | null
          if (result?.retryable && attempt < 19) {
            setSourceProgress(result.progress ?? null)
            const retryAfter = Number(response.headers.get('Retry-After'))
            const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(10, retryAfter) * 1000 : 2000
            await new Promise((resolve) => window.setTimeout(resolve, delay))
            continue
          }
        }
        if (!response.ok) throw new Error('Não foi possível consultar as normas no SAPL.')
        const result = await response.json() as LegislationResults
        if (!controller.signal.aborted) { setData(result); setSourceProgress(null) }
        return
      }
      if (!controller.signal.aborted) throw new Error('A consulta ao acervo está demorando. Tente novamente em instantes.')
    }
    loadResults().catch((cause: Error) => { if (cause.name !== 'AbortError' && !controller.signal.aborted) setError(cause.message || 'Não foi possível consultar as normas no SAPL. Tente novamente mais tarde.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [params, retryRequest])
  useEffect(() => {
    if (data && page > Math.max(1, data.pages)) setPage(Math.max(1, data.pages))
  }, [data, page])
  const setFilter = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1) }
  const clearFilters = () => { setQuery(''); setDebouncedQuery(''); setType(''); setYear(''); setNumber(''); setAuthor(''); setSubject(''); setOrigin(''); setVigency(''); setDateRange(undefined); setPage(1) }
  const dateLabel = (value: string) => value && /^\d{4}-\d{2}-\d{2}/.test(value) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`)) : 'Não informada na fonte'
  return <><div className="ambient" aria-hidden="true"/><BrandNav/><main id="conteudo" className="legislation-page">
    <a className="back-link" href="/">← Início</a>
    <section className="legislation-hero" aria-labelledby="legislation-title"><div><p className="eyebrow"><span/> CONSULTA LEGISLATIVA · CÂMARA MUNICIPAL</p><h1 id="legislation-title">Legislação e atos normativos</h1><p>Encontre leis municipais e normas da Câmara. Consulte os registros publicados no SAPL e abra os documentos na fonte oficial.</p><div className="legislation-hero-meta"><span><Database aria-hidden="true"/> Fonte oficial: SAPL</span><span><UsersRound aria-hidden="true"/> Consulta livre, sem cadastro</span></div><a className="legislation-search-cue" href="#legislation-results"><Search aria-hidden="true"/> Pesquisar no acervo</a></div><div className="legislation-hero-mark" aria-hidden="true"><BookOpenText/></div></section>
    <section className="legislation-featured" aria-labelledby="featured-title"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> DOCUMENTOS INSTITUCIONAIS</p><h2 id="featured-title">Comece pelos documentos principais</h2></div><p>Os destaques aparecem somente quando há registro correspondente na fonte oficial consultada.</p></div><div className="legislation-feature-grid">{(data?.featured ?? []).map((item) => <a className="legislation-feature-card" key={item.id} href={`/legislacao/${item.id}`}><span className="legislation-feature-icon"><FileText aria-hidden="true"/></span><span><small>{item.type}</small><strong>{item.title}</strong><span>{item.summary || 'Consulte os dados e o texto disponíveis na fonte oficial.'}</span><b>Ver norma <ArrowLeft aria-hidden="true"/></b></span></a>)}{loading && !data && <div className="legislation-feature-loading" role="status" aria-live="polite"><div className="legislation-feature-placeholder"><Skeleton aria-hidden="true"/><span><small>CONSULTANDO O SAPL</small><strong>Lei Orgânica Municipal</strong><em>Buscando o registro oficial…</em></span></div><div className="legislation-feature-placeholder"><Skeleton aria-hidden="true"/><span><small>CONSULTANDO O SAPL</small><strong>Regimento Interno</strong><em>Buscando o registro oficial…</em></span></div><p>{sourceProgress ? `Catálogo em preparação. ${sourceProgress.loadedPages} de ${sourceProgress.totalPages ?? 'várias'} páginas processadas. A consulta continua automaticamente.` : 'A fonte oficial pode levar alguns segundos. Enquanto os destaques são consultados, explore as categorias ou pesquise no acervo abaixo.'}</p></div>}{error && !data && <Alert className="legislation-feature-error"><Info aria-hidden="true"/><AlertTitle>Os documentos em destaque estão indisponíveis</AlertTitle><AlertDescription>Não foi possível consultar o SAPL agora. Você pode tentar novamente ou abrir a pesquisa oficial.</AlertDescription><div className="legislation-feature-error-actions"><Button type="button" variant="outline" size="sm" onClick={() => setRetryRequest((current) => current + 1)}>Tentar novamente</Button><a href="https://sapl.parauapebas.pa.leg.br/norma/pesquisar/" target="_blank" rel="noreferrer">Pesquisar no SAPL <ExternalLink aria-hidden="true"/></a></div></Alert>}{data && !data.featured.length && <p className="legislation-muted">Nenhum dos documentos destacados foi localizado nos registros disponíveis.</p>}</div></section>
    <section className="legislation-category-section" aria-labelledby="category-title"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> CATEGORIAS</p><h2 id="category-title">Explore por tipo de documento</h2></div><p>Selecione uma categoria para pesquisar o título e a ementa no acervo do SAPL.</p></div><div className="legislation-category-grid">{legislationCategories.map((item, index) => <button type="button" className="legislation-category" key={item.title} onClick={() => { clearFilters(); setQuery(item.query); setDebouncedQuery(item.query); document.getElementById('legislation-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}><span className="legislation-category-mark" aria-hidden="true">{index + 1 < 10 ? `0${index + 1}` : index + 1}</span><strong>{item.title}</strong><span>{item.detail}</span><b>Pesquisar categoria <span aria-hidden="true">→</span></b></button>)}</div></section>
    <Tabs defaultValue="laws" className="legislation-tabs"><TabsList className="legislation-tab-list" aria-label="Fontes de legislação e atos"><TabsTrigger value="laws">Leis e normas do SAPL</TabsTrigger><TabsTrigger value="administrative">Atos administrativos da Câmara</TabsTrigger></TabsList><TabsContent value="laws" className="legislation-tab-content">
      <section className="legislation-results core" id="legislation-results" aria-labelledby="results-title"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> PESQUISA NO ACERVO</p><h2 id="results-title">Consulte as normas jurídicas</h2></div><a className="legislation-official-link" href="https://sapl.parauapebas.pa.leg.br/norma/pesquisar/" target="_blank" rel="noreferrer">Abrir pesquisa do SAPL <ExternalLink aria-hidden="true"/></a></div>
        <div className="legislation-filter-grid"><label className="legislation-filter legislation-filter-search"><span>Palavras-chave</span><Input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Busque na ementa e no título" aria-label="Buscar normas por palavra-chave"/></label><label className="legislation-filter"><span>Número</span><Input value={number} onChange={(event) => setFilter(setNumber)(event.target.value)} placeholder="Ex.: 123" inputMode="numeric"/></label><label className="legislation-filter"><span>Ano</span><Input value={year} onChange={(event) => setFilter(setYear)(event.target.value)} placeholder="Ex.: 2025" inputMode="numeric"/></label><div className="legislation-filter"><span>Tipo de norma</span><Select value={type || '__all__'} onValueChange={(value) => setFilter(setType)(value === '__all__' ? '' : value)}><SelectTrigger aria-label="Tipo de norma"><SelectValue placeholder="Todos os tipos"/></SelectTrigger><SelectContent><SelectItem value="__all__">Todos os tipos</SelectItem>{(data?.types ?? []).map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.label}</SelectItem>)}</SelectContent></Select></div><div className="legislation-filter"><span>Autoria</span><Select value={author || '__all__'} onValueChange={(value) => setFilter(setAuthor)(value === '__all__' ? '' : value)}><SelectTrigger aria-label="Autoria"><SelectValue placeholder="Todas as autorias"/></SelectTrigger><SelectContent><SelectItem value="__all__">Todas as autorias</SelectItem>{(data?.authors ?? []).map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent></Select></div><div className="legislation-filter"><span>Assunto</span><Select value={subject || '__all__'} onValueChange={(value) => setFilter(setSubject)(value === '__all__' ? '' : value)}><SelectTrigger aria-label="Assunto"><SelectValue placeholder="Todos os assuntos"/></SelectTrigger><SelectContent><SelectItem value="__all__">Todos os assuntos</SelectItem>{(data?.subjects ?? []).map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.label}</SelectItem>)}</SelectContent></Select></div><div className="legislation-filter"><span>Origem federativa</span><Select value={origin || '__all__'} onValueChange={(value) => setFilter(setOrigin)(value === '__all__' ? '' : value)}><SelectTrigger aria-label="Origem federativa"><SelectValue placeholder="Todas as origens"/></SelectTrigger><SelectContent><SelectItem value="__all__">Todas as origens</SelectItem><SelectItem value="M">Municipal</SelectItem><SelectItem value="E">Estadual</SelectItem><SelectItem value="F">Federal</SelectItem></SelectContent></Select></div><div className="legislation-filter"><span>Data final de vigência</span><Select value={vigency || '__all__'} onValueChange={(value) => setFilter(setVigency)(value === '__all__' ? '' : value)}><SelectTrigger aria-label="Data final de vigência"><SelectValue placeholder="Sem filtro"/></SelectTrigger><SelectContent><SelectItem value="__all__">Sem filtro</SelectItem><SelectItem value="with-end-date">Data final registrada</SelectItem><SelectItem value="without-end-date">Sem data final informada</SelectItem></SelectContent></Select></div><div className="legislation-filter legislation-filter-dates"><span>Período de publicação</span><Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}><PopoverTrigger asChild><Button type="button" variant="outline" aria-label="Filtrar por período de publicação" className="ui-date-picker-trigger"><CalendarDays data-icon="inline-start" aria-hidden="true"/><span>{dateRange?.from ? `${new Intl.DateTimeFormat('pt-BR').format(dateRange.from)}${dateRange.to ? ` – ${new Intl.DateTimeFormat('pt-BR').format(dateRange.to)}` : ''}` : 'Escolher período'}</span></Button></PopoverTrigger><PopoverContent align="start" side="bottom" sideOffset={4} collisionPadding={12} className="ui-date-range-popover"><Calendar mode="range" selected={dateRange} onSelect={(range) => { setDateRange(range); setPage(1); if (range?.from && range.to) setDatePickerOpen(false) }} locale={ptBR} numberOfMonths={1} autoFocus/></PopoverContent></Popover></div><Button type="button" variant="outline" className="legislation-clear" onClick={clearFilters} disabled={!query && !number && !year && !type && !author && !subject && !origin && !vigency && !dateRange}>Limpar filtros</Button></div>
        <div className="legislation-results-meta"><span>{loading ? 'Consultando SAPL…' : `${data?.count ?? 0} normas encontradas`}</span><span>Leis municipais e normas do Legislativo aparecem identificadas separadamente.</span></div>
        {error && <Alert variant="destructive"><AlertTitle>Fonte oficial indisponível</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        {loading && <div className="legislation-loading legislation-results-loading" role="status" aria-live="polite"><span>{data ? 'Atualizando os resultados conforme os filtros selecionados…' : 'Consultando as normas publicadas no SAPL…'}</span><Skeleton className="h-10 w-full rounded-lg"/><Skeleton className="h-20 w-full rounded-lg"/><Skeleton className="h-20 w-full rounded-lg"/></div>}
        {data && !loading && <>{data.rows.length ? <div className="legislation-table-wrap"><p className="mobile-scroll-hint legislation-table-hint"><ArrowLeftRight aria-hidden="true"/> Deslize para consultar autoria, vigência e detalhes. Também é possível usar as setas do teclado.</p><Table scrollAreaLabel="Tabela de normas legislativas. Use as teclas de seta para percorrer as colunas."><TableHeader><TableRow><TableHead>Norma</TableHead><TableHead>Classificação</TableHead><TableHead>Autoria</TableHead><TableHead>Publicação</TableHead><TableHead>Data final da vigência</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader><TableBody>{data.rows.map((item) => { const classification = classifyLegislation(item); const badgeClass = classification.startsWith('Lei municipal') ? 'is-law' : classification.startsWith('Ato do Poder Executivo') ? 'is-executive' : classification.startsWith('Norma expedida') ? 'is-chamber' : 'is-neutral'; return <TableRow key={item.id}><TableCell wrap><a className="legislation-table-title" href={`/legislacao/${item.id}`}>{item.title}</a><span className="legislation-table-summary">{item.summary || 'Ementa não informada no cadastro.'}</span>{item.subjects.length > 0 && <small className="legislation-table-subject">{item.subjects.slice(0, 2).join(' · ')}</small>}</TableCell><TableCell wrap><span className={`legislation-kind ${badgeClass}`}>{classification}</span><small>{item.type}</small></TableCell><TableCell>{item.authors.length ? item.authors.map((person) => person.name).join(', ') : 'Não informada'}</TableCell><TableCell>{dateLabel(item.publishedAt)}</TableCell><TableCell>{item.publishedAtEnd ? dateLabel(item.publishedAtEnd) : 'Sem data final informada'}</TableCell><TableCell><a className="legislation-row-link" href={`/legislacao/${item.id}`} aria-label={`Consultar ${item.title}`}>Detalhes <span aria-hidden="true">→</span></a></TableCell></TableRow> })}</TableBody></Table></div> : <div className="legislation-empty"><FileText aria-hidden="true"/><strong>Nenhuma norma encontrada</strong><span>Altere os filtros ou consulte o acervo completo do SAPL.</span></div>}
          <Pagination className="legislation-pagination"><PaginationContent><PaginationItem><PaginationPrevious text="Anterior" href="#anterior" aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} className={page <= 1 ? 'pointer-events-none opacity-50' : ''} onClick={(event) => { event.preventDefault(); if (page > 1) setPage(page - 1) }}/></PaginationItem><li className="page-number">Página <strong>{page}</strong> de {data.pages}</li><PaginationItem><PaginationNext text="Próxima" href="#proxima" aria-disabled={page >= data.pages} tabIndex={page >= data.pages ? -1 : undefined} className={page >= data.pages ? 'pointer-events-none opacity-50' : ''} onClick={(event) => { event.preventDefault(); if (page < data.pages) setPage(page + 1) }}/></PaginationItem></PaginationContent></Pagination>
        </>}
        <aside className="legislation-source"><span><Database aria-hidden="true"/></span><div><strong>Fonte dos registros</strong><p>{data?.source ?? 'SAPL · Câmara Municipal de Parauapebas'} · Última cópia completa do catálogo{data?.sourceSnapshotAt ? ` consultada em ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(data.sourceSnapshotAt))}` : ''}. A consulta continua disponível enquanto uma atualização é processada.</p></div><a href="https://sapl.parauapebas.pa.leg.br/api/schema/swagger-ui/" target="_blank" rel="noreferrer">Documentação da API <ExternalLink aria-hidden="true"/></a></aside>
      </section>
    </TabsContent><TabsContent value="administrative" className="legislation-tab-content"><section className="legislation-admin-note core"><span className="legislation-admin-icon"><Building2 aria-hidden="true"/></span><div><p className="eyebrow"><span/> ATOS ADMINISTRATIVOS</p><h2>Documentos administrativos expedidos pela Câmara</h2><p>{data?.administrativeActs.message ?? 'A API pública do SAPL não liberou esses registros nesta consulta. Por isso, este portal não apresenta uma lista incompleta como se fosse o acervo integral.'}</p><p>Leis municipais aprovadas pela Câmara e normas legislativas, como resoluções, podem ser pesquisadas na aba anterior. O registro administrativo restrito fica identificado separadamente.</p><div className="legislation-admin-links"><a href={data?.administrativeActs.alternativeSourceUrl ?? 'https://mail.parauapebas.pa.leg.br/portal/competencias-organizacionais'} target="_blank" rel="noreferrer">Consultar informações institucionais oficiais <ExternalLink aria-hidden="true"/></a></div></div></section></TabsContent></Tabs>
    <footer className="legislation-page-source"><span>Portal de Transparência da Câmara Municipal de Parauapebas</span><span>Dados vinculados às fontes oficiais; ausência de data final não confirma vigência atual.</span></footer>
  </main><footer><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer></>
}

function LegislationDetail({ id }: { id: number }) {
  const [data, setData] = useState<LegislationDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => { const controller = new AbortController(); setLoading(true); fetch(`/api/legislation/${id}`, { signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error(response.status === 404 ? 'Esta norma não foi localizada no SAPL.' : 'Não foi possível consultar os dados no SAPL.') ; return response.json() as Promise<LegislationDetailData> }).then(setData).catch((cause: Error) => { if (cause.name !== 'AbortError') setError(cause.message) }).finally(() => setLoading(false)); return () => controller.abort() }, [id])
  const record = data?.record
  const dateLabel = (value: string) => value && /^\d{4}-\d{2}-\d{2}/.test(value) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`)) : 'Não informada na fonte'
  return <><div className="ambient" aria-hidden="true"/><BrandNav/><main id="conteudo" className="legislation-detail-page"><a className="back-link" href="/legislacao"><ArrowLeft aria-hidden="true"/> Voltar à legislação</a>{loading && <div className="legislation-loading"><Skeleton className="h-48 w-full rounded-xl"/><Skeleton className="h-64 w-full rounded-xl"/></div>}{error && <Alert variant="destructive"><AlertTitle>Norma indisponível</AlertTitle><AlertDescription>{error} <a href="https://sapl.parauapebas.pa.leg.br/norma/pesquisar/" target="_blank" rel="noreferrer">Pesquisar diretamente no SAPL</a>.</AlertDescription></Alert>}{record && <>
    <section className="legislation-detail-hero"><div><p className="eyebrow"><span/> {classifyLegislation(record)}</p><p className="legislation-detail-type">{record.type}</p><h1>{record.title}</h1><p className="legislation-detail-summary">{record.summary || 'Ementa não informada no cadastro do SAPL.'}</p><div className="legislation-detail-actions"><a className="profile-source-button" href={record.sourceUrl} target="_blank" rel="noreferrer">Registro oficial no SAPL <ExternalLink aria-hidden="true"/></a>{record.textUrl && <a className="profile-contact" href={record.textUrl} target="_blank" rel="noreferrer">Texto/PDF integral <ExternalLink aria-hidden="true"/></a>}</div></div><dl className="legislation-detail-meta"><div><dt>Autoria</dt><dd>{record.authors.length ? record.authors.map((person) => person.name).join(', ') : 'Não informada no registro'}</dd></div><div><dt>Publicação</dt><dd>{dateLabel(record.publishedAt)}</dd></div><div><dt>Data final de vigência</dt><dd>{record.publishedAtEnd ? dateLabel(record.publishedAtEnd) : 'Sem data final informada'}</dd></div><div><dt>Matéria de origem</dt><dd>{record.linkedMatter ? <a href={record.linkedMatter.sourceUrl} target="_blank" rel="noreferrer">{record.linkedMatter.title} <ExternalLink aria-hidden="true"/></a> : 'Não vinculada no cadastro'}</dd></div></dl><p className="legislation-vigency-note">{record.publishedAtEnd ? `O cadastro informa data final de vigência em ${dateLabel(record.publishedAtEnd)}.` : 'O SAPL não informa data final de vigência para esta norma.'} Essa informação, sozinha, não confirma a situação jurídica atual.</p></section>
    <Tabs defaultValue="text" className="legislation-detail-tabs" onValueChange={() => window.requestAnimationFrame(() => document.querySelector(".legislation-detail-tabs [role=tab][data-state=active]")?.scrollIntoView({ block: "nearest", inline: "nearest" }))}><TabsList className="legislation-tab-list" aria-label="Informações da norma"><TabsTrigger value="text">Texto integral</TabsTrigger><TabsTrigger value="history">Alterações e relações</TabsTrigger><TabsTrigger value="documents">Documentos e publicações</TabsTrigger></TabsList><p className="mobile-scroll-hint legislation-tabs-hint"><ArrowLeftRight aria-hidden="true"/> Deslize para acessar as três áreas desta norma.</p><TabsContent value="text" className="legislation-tab-content"><section className="legislation-text-panel core"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> TEXTO PUBLICADO NO SAPL</p><h2>Texto articulado</h2></div>{record.articulatedTexts[0]?.sourceUrl && <a className="legislation-official-link" href={record.articulatedTexts[0].sourceUrl} target="_blank" rel="noreferrer">Ver na fonte <ExternalLink aria-hidden="true"/></a>}</div>{record.articulatedTexts.length ? record.articulatedTexts.map((text) => <div className="legislation-articulated" key={text.id}><h3>{text.title}</h3>{text.summary && <p>{text.summary}</p>}{text.fullText.length ? <ol className="legislation-articles">{text.fullText.map((device) => <li className={`legislation-article level-${Math.min(device.level, 4)} ${device.revoked ? 'is-revoked' : ''}`} key={device.id}><div>{device.label && <strong>{device.label} </strong>}<span>{device.text}</span>{device.links.map((link) => <a className="legislation-device-link" key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label} <ExternalLink aria-hidden="true"/></a>)}</div>{(device.endDate || device.revoked || device.unconstitutional) && <small>{device.revoked ? 'Dispositivo de revogação registrado' : ''}{device.unconstitutional ? ' · Inconstitucionalidade registrada' : ''}{device.endDate ? ` · Fim informado: ${dateLabel(device.endDate)}` : ''}</small>}</li>)}</ol> : <p>O registro de texto articulado existe, mas o SAPL não retornou dispositivos para exibição. Consulte o conteúdo na fonte oficial.</p>}</div>) : <div className="legislation-empty"><FileText aria-hidden="true"/><strong>Texto articulado não disponível nesta consulta</strong><span>{record.textUrl ? 'A fonte disponibiliza um arquivo integral.' : 'Nenhum arquivo ou texto foi vinculado a este registro.'}</span>{record.textUrl && <a href={record.textUrl} target="_blank" rel="noreferrer">Abrir arquivo oficial <ExternalLink aria-hidden="true"/></a>}</div>}{record.note && <aside className="legislation-note"><strong>Observação do cadastro</strong><p>{record.note}</p></aside>}</section></TabsContent><TabsContent value="history" className="legislation-tab-content"><section className="legislation-history-panel core"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> HISTÓRICO DOCUMENTADO</p><h2>Alterações e normas relacionadas</h2></div><p>Relações conforme os vínculos cadastrados no SAPL; não se presume revogação quando ela não está registrada.</p></div>{record.related.length ? <ol className="legislation-related-list">{record.related.map((item) => <li key={item.id}><span className="legislation-related-mark"><Scale aria-hidden="true"/></span><div><strong>{item.relation || 'Relação legislativa registrada'}</strong><a href={`/legislacao/${item.id}`}>{item.title}</a>{item.summary && <p>{item.summary}</p>}</div><a className="legislation-related-source" href={item.sourceUrl || `https://sapl.parauapebas.pa.leg.br/norma/${item.id}`} target="_blank" rel="noreferrer" aria-label={`Consultar ${item.title} no SAPL`}><ExternalLink aria-hidden="true"/></a></li>)}</ol> : <p className="legislation-muted">Não foram retornados vínculos de alteração ou revogação para esta norma.</p>}{record.citations.length > 0 && <div className="legislation-citations"><h3>Matérias que citam esta norma</h3>{record.citations.map((item) => <div className="legislation-citation-item" key={item.id}><a href={item.sourceUrl || record.sourceUrl} target="_blank" rel="noreferrer">{item.label} <ExternalLink aria-hidden="true"/></a>{item.summary && <p>{item.summary}</p>}</div>)}</div>}</section></TabsContent><TabsContent value="documents" className="legislation-tab-content"><div className="legislation-document-grid"><section className="legislation-document-panel core"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> ANEXOS</p><h2>Documentos originais</h2></div></div>{record.attachments.length ? record.attachments.map((item) => <a className="legislation-document-link" key={item.id} href={item.url} target="_blank" rel="noreferrer"><FileText aria-hidden="true"/><span><strong>{item.title}</strong><small>{item.year ? `Ano ${item.year}` : 'Documento anexado no SAPL'}</small></span><ExternalLink aria-hidden="true"/></a>) : <p className="legislation-muted">Nenhum anexo foi retornado para esta norma.</p>}</section><section className="legislation-document-panel core"><div className="legislation-section-heading"><div><p className="eyebrow"><span/> PUBLICAÇÃO</p><h2>Diário oficial</h2></div></div>{record.publications.length ? record.publications.map((item) => <a className="legislation-document-link" key={item.id} href={item.url || record.sourceUrl} target="_blank" rel="noreferrer"><Newspaper aria-hidden="true"/><span><strong>{item.issue ? `Edição ${item.issue}` : 'Publicação oficial'}</strong><small>{dateLabel(item.date)}{item.year ? ` · ${item.year}` : ''}</small></span><ExternalLink aria-hidden="true"/></a>) : <p className="legislation-muted">Nenhuma publicação associada a texto articulado foi retornada.</p>}</section></div></TabsContent></Tabs>
    <aside className="legislation-source"><span><Database aria-hidden="true"/></span><div><strong>Fonte oficial do registro</strong><p>{data?.source} · Consulta individual da norma {record.number}/{record.year}.</p></div><a href={record.sourceUrl} target="_blank" rel="noreferrer">Abrir SAPL <ExternalLink aria-hidden="true"/></a></aside>
  </>}</main><footer><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer></>
}


export { LegislationPage, LegislationDetail }
