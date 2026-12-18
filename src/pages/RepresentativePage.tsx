import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ArrowLeft, ArrowLeftRight, ArrowRight, Banknote, BookOpenText, Building2, CalendarDays, CheckCircle2, Database, ExternalLink, FileText, Info, Landmark, Mail, Scale, UsersRound, Vote, History, ClipboardList, Search, X } from 'lucide-react'
import { MonthlyBarChart } from '@/components/ui/monthly-bar-chart'
import { LinkCard } from '@/components/ui/link-card'
import prdLogo from '@/assets/prd-logo.svg'
import pdtLogo from '@/assets/parties/pdt.svg'
import pvLogo from '@/assets/parties/pv.svg'
import psdbLogo from '@/assets/parties/psdb.svg'
import plLogo from '@/assets/parties/pl.svg'
import uniaoBrasilLogo from '@/assets/parties/uniao-brasil.svg'
import solidariedadeLogo from '@/assets/parties/solidariedade.svg'
import avanteLogo from '@/assets/parties/avante.svg'
import ptLogo from '@/assets/parties/pt.svg'

type ProfileBreakdown = { label: string; value: number | null }
type PoliticalRecord = { id: number; [key: string]: string | number | boolean | null | undefined }
type PoliticalProfile = {
  status: string
  refreshInProgress?: boolean
  refreshFailed?: boolean
  source: string
  sourceUrl: string
  sourceUpdatedAt: string | null
  parliamentarian: { id: number; name: string; fullName: string; office: string; profession: string; email: string; website: string; biography: string; photoUrl: string }
  mandate: { id: number; startDate: string; endDate: string; votesReceived: number | null; titular: boolean; legislature: number | null } | null
  mandates: { id: number; startDate: string; endDate: string; votesReceived: number | null; titular: boolean; legislature: number | null }[]
  party: { name: string; acronym: string; startDate: string; endDate: string | null } | null
  synchronizedAt?: string
  activities: Record<string, PoliticalRecord[]>
  sourceStatus: Record<string, 'available' | 'unavailable' | 'loading' | 'partial'>
}
type CabinetStaffPerson = { name: string; role: string; function: string; employmentType: string; admissionDate: string; dismissalDate: string }
type CabinetStaffSnapshot = { year: number; month: number; count: number | null; status: 'available' | 'no-roster' | 'empty-export'; staff: CabinetStaffPerson[] }
type CabinetStaffData = { status: 'available' | 'unavailable'; source: string; sourceUrl: string; cabinet: string; latestCompetence: { year: number; month: number }; latestEmptyCompetence?: { year: number; month: number } | null; currentCount: number | null; staff: CabinetStaffPerson[]; history: Omit<CabinetStaffSnapshot, 'status'>[]; monthlyHistory: CabinetStaffSnapshot[] }

const months = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
const quantityLabel = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`
const cabinetDateLabel = (value: string) => {
  const match = value.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : 'Data não informada'
}
const profileSectionValues = ['visao-geral','equipe-gabinete','producao','votacoes','presencas','comissoes','historico','normas','documentos']
const readProfileQuery = () => new URLSearchParams(window.location.search)
const readProfileReturnUrl = () => {
  const candidate = readProfileQuery().get('return')
  return candidate && candidate.length <= 500 && candidate.startsWith('/?') ? candidate : '/#representantes'
}
const readProfileSection = () => {
  const section = readProfileQuery().get('section')
  return section && profileSectionValues.includes(section) ? section : 'visao-geral'
}
const readProfileYear = () => {
  const year = readProfileQuery().get('year') ?? ''
  return /^20\d{2}$/.test(year) ? year : 'all'
}
const readProfileMonth = () => {
  const month = readProfileQuery().get('month') ?? ''
  return /^(0[1-9]|1[0-2])$/.test(month) ? month : 'all'
}
const readCabinetHistoryYear = () => {
  const year = readProfileQuery().get('cabinetYear') ?? ''
  return /^20\d{2}$/.test(year) ? Number(year) : null
}
const readCabinetHistoryMonth = () => {
  const month = readProfileQuery().get('cabinetMonth') ?? ''
  return /^(0?[1-9]|1[0-2])$/.test(month) ? Number(month) : null
}
const partyLogos: Record<string, { src: string; alt: string }> = {
  PDT: { src: pdtLogo, alt: 'Símbolo oficial do Partido Democrático Trabalhista, PDT' },
  PRD: { src: prdLogo, alt: 'Símbolo oficial do Partido Renovação Democrática, PRD' },
  PV: { src: pvLogo, alt: 'Símbolo oficial do Partido Verde, PV' },
  PSDB: { src: psdbLogo, alt: 'Símbolo oficial do Partido da Social Democracia Brasileira, PSDB' },
  PL: { src: plLogo, alt: 'Símbolo oficial do Partido Liberal, PL' },
  UNIAO: { src: uniaoBrasilLogo, alt: 'Símbolo oficial do União Brasil' },
  SD: { src: solidariedadeLogo, alt: 'Símbolo oficial do Solidariedade' },
  SOLIDARIEDADE: { src: solidariedadeLogo, alt: 'Símbolo oficial do Solidariedade' },
  AVANTE: { src: avanteLogo, alt: 'Símbolo oficial do Avante' },
  PT: { src: ptLogo, alt: 'Símbolo oficial do Partido dos Trabalhadores, PT' },
}
const normalizePartyKey = (acronym?: string) => (acronym || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()

function BrandNav() {
  return <header className="site-header"><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a></nav></header>
}


function formatPoliticalDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return 'Não informado'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)))
}

const biographyEmailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const biographyEmailPartsPattern = /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi

function BiographyText({ biography }: { biography: string }) {
  return <>{biography.split(/\n+/).map((rawParagraph, index) => {
    const paragraph = rawParagraph.trim()
    if (!paragraph) return null
    const labeledEmail = paragraph.match(/^e-?mail\s*:\s*(.+)$/i)?.[1]?.trim()
    if (labeledEmail && biographyEmailPattern.test(labeledEmail)) {
      return <a className="profile-biography-email" href={`mailto:${labeledEmail}`} key={`email-${index}`}><Mail aria-hidden="true"/><span><small>E-mail citado na trajetória</small><strong>{labeledEmail}</strong></span></a>
    }
    return <p key={`paragraph-${index}`}>{paragraph.split(biographyEmailPartsPattern).map((part, partIndex) => biographyEmailPattern.test(part)
      ? <a className="profile-biography-inline-email" href={`mailto:${part}`} key={`email-${index}-${partIndex}`}>{part}</a>
      : part)}</p>
  })}</>
}

function Kpi({ label, value, hint, icon, onSelect }: { label: string; value: string; hint: string; icon?: React.ReactNode; onSelect: () => void }) { return <button type="button" className="kpi profile-kpi core" onClick={onSelect} aria-label={`${label}: ${value}. ${hint} Ver detalhes.`}>{icon && <span className="kpi-icon" aria-hidden="true">{icon}</span>}<small>{label}</small><strong>{value}</strong><p>{hint}</p><span className="profile-kpi-action">Ver detalhes <ArrowRight aria-hidden="true"/></span></button> }

const preciseMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function ProfileBreakdown({ items, currency = false, nullable = false }: { items: ProfileBreakdown[]; currency?: boolean; nullable?: boolean }) { const data = items.filter((item)=>item.value!==null); const max=Math.max(1,...data.map(item=>item.value??0)); if(!items.length) return <p className="empty-chart">Sem informação disponível nesta competência.</p>; return <div className="breakdown">{items.map((item,index)=><div className="breakdown-row" key={item.label}><div className="breakdown-label"><span>{item.label}</span><strong>{item.value===null&&nullable?'Não disponível':currency?preciseMoney.format(item.value??0):item.value}</strong></div><div className="bar-track"><span style={{width:`${Math.max(2,((item.value??0)/max)*100)}%`,'--bar-index':index} as React.CSSProperties}/></div></div>)}</div> }

export { RepresentativePage }

function RepresentativePage({ id }: { id: number }) {
  const [profile, setProfile] = useState<PoliticalProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mandateId, setMandateId] = useState(() => new URLSearchParams(window.location.search).get('mandate') ?? '')
  const [activeSection, setActiveSection] = useState(readProfileSection)
  const [search, setSearch] = useState(() => (readProfileQuery().get('search') ?? '').slice(0, 120))
  const [yearFilter, setYearFilter] = useState(readProfileYear)
  const [monthFilter, setMonthFilter] = useState(readProfileMonth)
  const [chartMonth, setChartMonth] = useState<string | null>(() => {
    const value = readProfileQuery().get('chartMonth') ?? ''
    return /^20\d{2}-(0[1-9]|1[0-2])$/.test(value) ? value : null
  })
  const [matterType, setMatterType] = useState(() => readProfileQuery().get('type') ?? 'all')
  const [recordStatus, setRecordStatus] = useState(() => readProfileQuery().get('status') ?? 'all')
  const [authorshipFilter, setAuthorshipFilter] = useState(() => {
    const value = readProfileQuery().get('authorship')
    return value === 'principal' || value === 'coauthor' ? value : 'all'
  })
  const changeProfileSection = (section: string) => {
    if (section !== activeSection) {
      const url = new URL(window.location.href)
      if (section === 'visao-geral') url.searchParams.delete('section')
      else url.searchParams.set('section', section)
      window.history.pushState(null, '', url)
    }
    setActiveSection(section)
  }
  const openProfileSection = (section: string) => {
    changeProfileSection(section)
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>('.profile-tab-list')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }))
  }
  useEffect(() => {
    const syncFromAddress = () => {
      const params = readProfileQuery()
      const section = params.get('section')
      const chart = params.get('chartMonth') ?? ''
      const authorship = params.get('authorship')
      setMandateId(params.get('mandate') ?? '')
      setActiveSection(section && profileSectionValues.includes(section) ? section : 'visao-geral')
      setSearch((params.get('search') ?? '').slice(0, 120))
      const year = params.get('year') ?? ''
      setYearFilter(/^20\d{2}$/.test(year) ? year : 'all')
      const month = params.get('month') ?? ''
      setMonthFilter(/^(0[1-9]|1[0-2])$/.test(month) ? month : 'all')
      setChartMonth(/^20\d{2}-(0[1-9]|1[0-2])$/.test(chart) ? chart : null)
      setMatterType(params.get('type') ?? 'all')
      setRecordStatus(params.get('status') ?? 'all')
      setAuthorshipFilter(authorship === 'principal' || authorship === 'coauthor' ? authorship : 'all')
    }
    window.addEventListener('popstate', syncFromAddress)
    return () => window.removeEventListener('popstate', syncFromAddress)
  }, [])
  useEffect(() => {
    const tabList = document.querySelector<HTMLElement>('.profile-tab-list')
    const activeTab = tabList?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
    if (!tabList || !activeTab) return

    const listRect = tabList.getBoundingClientRect()
    const tabRect = activeTab.getBoundingClientRect()
    const tabStart = tabRect.left - listRect.left + tabList.scrollLeft
    const tabEnd = tabStart + tabRect.width
    const visibleStart = tabList.scrollLeft
    const visibleEnd = visibleStart + tabList.clientWidth
    const nextScrollLeft = tabStart < visibleStart ? tabStart : tabEnd > visibleEnd ? tabEnd - tabList.clientWidth : visibleStart

    if (nextScrollLeft !== visibleStart) {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      tabList.scrollTo({ left: nextScrollLeft, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    }
  }, [activeSection, profile])
  useEffect(() => {
    const url = new URL(window.location.href)
    const values: Record<string, string> = {
      mandate: mandateId,
      section: activeSection === 'visao-geral' ? '' : activeSection,
      search,
      year: yearFilter === 'all' ? '' : yearFilter,
      month: monthFilter === 'all' ? '' : monthFilter,
      chartMonth: chartMonth ?? '',
      type: matterType === 'all' ? '' : matterType,
      status: recordStatus === 'all' ? '' : recordStatus,
      authorship: authorshipFilter === 'all' ? '' : authorshipFilter,
    }
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    window.history.replaceState(null, '', url)
  }, [mandateId, activeSection, search, yearFilter, monthFilter, chartMonth, matterType, recordStatus, authorshipFilter])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setProfile(null)
    setError('')
    const query = mandateId ? `&mandate=${encodeURIComponent(mandateId)}` : ''
    fetch(`/api/representatives/${id}?summary=true${query}`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(response.status === 404 ? 'Este parlamentar não está listado como ativo no SAPL.' : 'Não foi possível consultar o perfil no SAPL.'); return response.json() })
      .then((summary: PoliticalProfile) => {
        if (controller.signal.aborted) return
        setProfile(summary)
        setLoading(false)
        if (!mandateId && summary.mandate?.id) setMandateId(String(summary.mandate.id))
        const selectedMandateId = mandateId || (summary.mandate?.id ? String(summary.mandate.id) : '')
        const profileQuery = selectedMandateId ? `?mandate=${encodeURIComponent(selectedMandateId)}` : ''
        const loadActivities = async () => {
          for (let attempt = 0; attempt < 80 && !controller.signal.aborted; attempt += 1) {
            const response = await fetch(`/api/representatives/${id}${profileQuery}`, { signal: controller.signal })
            if (response.status === 202) {
              await new Promise((resolve) => window.setTimeout(resolve, 1500))
              continue
            }
            if (!response.ok) throw new Error('Não foi possível carregar as atividades no SAPL.')
            const data = await response.json() as PoliticalProfile
            if (!controller.signal.aborted) setProfile(data)
            if (data.refreshInProgress && !data.refreshFailed) {
              await new Promise((resolve) => window.setTimeout(resolve, 1500))
              continue
            }
            return
          }
          if (!controller.signal.aborted) throw new Error('A sincronização com o SAPL está demorando. Atualize a página para tentar novamente.')
        }
        return loadActivities().catch((cause: Error) => {
          if (cause.name === 'AbortError' || controller.signal.aborted) return
          setProfile((current) => current ? { ...current, refreshInProgress: false, refreshFailed: true, sourceStatus: Object.fromEntries(Object.keys(current.sourceStatus).map((key) => [key, 'unavailable'])) } : current)
        })
      })
      .catch((cause: Error) => { if (cause.name !== 'AbortError') { setError(cause.message || 'A fonte oficial está indisponível neste momento.'); setLoading(false) } })
    return () => controller.abort()
  }, [id, mandateId])

  const member = profile?.parliamentarian
  const mandate = profile?.mandate
  const activities = profile?.activities
  const mandateLabel = mandate ? `${formatPoliticalDate(mandate.startDate)} a ${formatPoliticalDate(mandate.endDate)}` : 'Mandato não identificado na fonte'
  const allRecords = useMemo(() => Object.values(activities ?? {}).flat(), [activities])
  const yearOptions = useMemo(() => [...new Set(allRecords.map((item) => String(item.date ?? item.startDate ?? '').slice(0, 4)).filter((value) => /^\d{4}$/.test(value)))].sort((a, b) => Number(b) - Number(a)), [allRecords])
  const categoryOptions = useMemo(() => [...new Set(allRecords.map((item) => String(item.type ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [allRecords])
  const statusOptions = useMemo(() => [...new Set(allRecords.map((item) => String(item.status ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [allRecords])
  const filtered = (records: PoliticalRecord[] = [], matterRecords = false) => records.filter((record) => {
    const searchable = Object.entries(record).filter(([key]) => !/url/i.test(key)).map(([, value]) => String(value ?? '')).join(' ').toLocaleLowerCase('pt-BR')
    if (search && !searchable.includes(search.toLocaleLowerCase('pt-BR'))) return false
    const rawDate = String(record.date ?? record.startDate ?? '').slice(0, 10)
    if ((yearFilter !== 'all' || monthFilter !== 'all') && !/^\d{4}-\d{2}/.test(rawDate)) return false
    if (yearFilter !== 'all' && rawDate.slice(0, 4) !== yearFilter) return false
    if (monthFilter !== 'all' && rawDate.slice(5, 7) !== monthFilter) return false
    if (chartMonth && rawDate.slice(0, 7) !== chartMonth) return false
    if (matterRecords && matterType !== 'all' && String(record.type ?? '') !== matterType) return false
    if (matterRecords && recordStatus !== 'all' && String(record.status ?? '') !== recordStatus) return false
    if (matterRecords && authorshipFilter === 'principal' && record.firstAuthor !== true) return false
    if (matterRecords && authorshipFilter === 'coauthor' && record.firstAuthor !== false) return false
    return true
  })
  const sourceStatus = (key: string) => {
    const status = profile?.sourceStatus[key]
    return status === 'partial' ? 'loading' : status as 'available' | 'unavailable' | 'loading' | undefined
  }
  const metricValue = (key: string, count: number) => sourceStatus(key) === 'loading' ? '…' : sourceStatus(key) === 'unavailable' ? '—' : String(count)
  const empty = (key: string, matterRecords = false) => filtered(activities?.[key] ?? [], matterRecords)
  const proposals = empty('proposals', true)
  const approvedResults = proposals.filter((item) => /\baprovad[oa]s?\b/i.test(String(item.result ?? '')))
  const publishedResultsCount = proposals.filter((item) => String(item.result ?? '').trim()).length
  const monthlyCounts = (records: PoliticalRecord[]) => {
    const counts = new Map<string, number>()
    for (const record of records) {
      const key = String(record.date ?? '').slice(0, 7)
      if (/^\d{4}-\d{2}$/.test(key)) counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }
  const monthLabel = (key: string) => new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${key}-01T00:00:00Z`))
  const productionByMonth = [...monthlyCounts(proposals)].sort(([a], [b]) => a.localeCompare(b)).slice(-12)
  const typeProfileBreakdown: ProfileBreakdown[] = Object.entries(proposals.reduce<Record<string, number>>((counts, item) => { const label = String(item.type ?? 'Tipo não informado'); counts[label] = (counts[label] ?? 0) + 1; return counts }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  const statusProfileBreakdown: ProfileBreakdown[] = Object.entries(proposals.reduce<Record<string, number>>((counts, item) => { const label = String(item.status ?? 'Situação não informada'); counts[label] = (counts[label] ?? 0) + 1; return counts }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  const presenceByMonth = monthlyCounts(empty('attendance'))
  const absenceByMonth = monthlyCounts(empty('absences'))
  const sessionMonths = [...new Set([...presenceByMonth.keys(), ...absenceByMonth.keys()])].sort().slice(-12)
  const maxMonthlyPresence = Math.max(1, ...sessionMonths.flatMap((key) => [presenceByMonth.get(key) ?? 0, absenceByMonth.get(key) ?? 0]))
  const totalPresenceRecords = [...presenceByMonth.values()].reduce((total, count) => total + count, 0)
  const totalJustificationRecords = [...absenceByMonth.values()].reduce((total, count) => total + count, 0)
  const totalSessionRecords = totalPresenceRecords + totalJustificationRecords
  const presenceRecordShare = totalSessionRecords ? totalPresenceRecords / totalSessionRecords * 100 : 0
  const timeline = [
    ...empty('proposals', true).map((item) => ({ id: `materia-${item.id}`, type: 'Matéria apresentada', label: String(item.title ?? 'Matéria legislativa'), date: String(item.date ?? ''), url: String(item.sourceUrl ?? '') })),
    ...empty('tramitations').map((item) => ({ id: `tramitacao-${item.id}`, type: 'Tramitação', label: String(item.matter ?? item.status ?? 'Tramitação registrada'), date: String(item.date ?? ''), url: String(item.sourceUrl ?? '') })),
    ...empty('votes').map((item) => ({ id: `voto-${item.id}`, type: `Votação · ${item.choice ?? 'voto registrado'}`, label: String(item.matter ?? 'Votação nominal'), date: String(item.date ?? ''), url: String(item.sourceUrl ?? '') })),
    ...empty('rapporteurships').map((item) => ({ id: `relatoria-${item.id}`, type: 'Relatoria', label: String(item.matter ?? 'Matéria designada'), date: String(item.startDate ?? ''), url: String(item.sourceUrl ?? '') })),
  ].filter((item) => item.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
  return <><div className="ambient" aria-hidden="true"/><BrandNav/><main id="conteudo" className="representative-profile">
    <a className="back-link" href={readProfileReturnUrl()}><ArrowLeft aria-hidden="true"/> Voltar para vereadores</a>
    {loading && <div className="profile-loading" role="status" aria-label="Carregando perfil"><Skeleton className="h-48 w-full rounded-xl"/><Skeleton className="h-28 w-full rounded-xl"/><Skeleton className="h-64 w-full rounded-xl"/></div>}
    {error && <Alert variant="destructive" className="profile-error"><AlertTitle>Perfil indisponível</AlertTitle><AlertDescription>{error} <a href="https://sapl.parauapebas.pa.leg.br/api/schema/swagger-ui/" target="_blank" rel="noreferrer">Consultar API oficial do SAPL</a>.</AlertDescription></Alert>}
    {profile && member && <>
      <section className="profile-hero" aria-labelledby="profile-title">
        <div className="profile-hero-copy"><p className="eyebrow"><span/> CÂMARA MUNICIPAL · PODER LEGISLATIVO</p><h1 id="profile-title">{member.name}</h1><p className="profile-full-name">{member.fullName}</p>
          <div className="profile-meta"><span><CalendarDays aria-hidden="true"/> Mandato: {mandateLabel}</span>{mandate?.legislature && <span>{mandate.legislature}ª Legislatura</span>}{profile.party?.acronym && <span>{profile.party.acronym}</span>}{member.office && <span>Gabinete {member.office}</span>}{member.profession && <span>{member.profession}</span>}</div>
          <div className="profile-actions"><a className="profile-source-button" href={profile.sourceUrl} target="_blank" rel="noreferrer">Ver perfil no SAPL <ExternalLink aria-hidden="true"/></a>{member.email && <a className="profile-contact" href={`mailto:${member.email}`}><Mail aria-hidden="true"/> Contato institucional</a>}{member.website && <a className="profile-contact" href={member.website} target="_blank" rel="noreferrer">Site ou rede pública <ExternalLink aria-hidden="true"/></a>}</div>
        </div>
        <ProfilePortrait src={member.photoUrl} name={member.name}/>
      </section>
      {activeSection === 'equipe-gabinete' ? <section className="profile-dashboard-heading" aria-labelledby="profile-dashboard-title"><div><p className="eyebrow"><span/> DADOS DO GABINETE</p><h2 id="profile-dashboard-title">Estrutura e histórico</h2><p>Composição por competência conforme as exportações oficiais de servidores da Câmara.</p></div></section> : <>
        <section className="profile-dashboard-heading" aria-labelledby="profile-dashboard-title"><div><p className="eyebrow"><span/> ATUAÇÃO PARLAMENTAR</p><h2 id="profile-dashboard-title">Dashboard do mandato</h2><p>{mandateLabel}. Indicadores e gráficos refletem os filtros selecionados e os registros disponíveis no SAPL.</p></div><div className="profile-control profile-mandate-select"><label htmlFor="profile-mandate">Legislatura e mandato</label><Select value={mandateId || String(mandate?.id ?? '')} onValueChange={setMandateId}><SelectTrigger id="profile-mandate"><SelectValue placeholder="Selecione o mandato"/></SelectTrigger><SelectContent><SelectGroup>{profile.mandates.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.legislature ? `${item.legislature}ª Legislatura` : 'Legislatura'} · {formatPoliticalDate(item.startDate)} – {formatPoliticalDate(item.endDate)}</SelectItem>)}</SelectGroup></SelectContent></Select></div></section>
        <section className="profile-controls" aria-label="Filtros da atuação parlamentar"><div className="profile-control profile-search"><label htmlFor="profile-search">Buscar nos registros</label><Input id="profile-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, matéria, comissão…"/></div><div className="profile-control"><label htmlFor="profile-year">Ano</label><Select value={yearFilter} onValueChange={(value) => { setChartMonth(null); setYearFilter(value) }}><SelectTrigger id="profile-year"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os anos</SelectItem>{yearOptions.map((year) => <SelectItem key={year} value={year}>{year}</SelectItem>)}</SelectContent></Select></div><div className="profile-control"><label htmlFor="profile-month">Mês</label><Select value={monthFilter} onValueChange={(value) => { setChartMonth(null); setMonthFilter(value) }}><SelectTrigger id="profile-month"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os meses</SelectItem>{months.map((month, index) => <SelectItem key={month} value={String(index + 1).padStart(2, '0')}>{month}</SelectItem>)}</SelectContent></Select></div><div className="profile-control"><label htmlFor="profile-type">Tipo de matéria</label><Select value={matterType} onValueChange={setMatterType}><SelectTrigger id="profile-type"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os tipos</SelectItem>{categoryOptions.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div><div className="profile-control"><label htmlFor="profile-status">Situação registrada</label><Select value={recordStatus} onValueChange={setRecordStatus}><SelectTrigger id="profile-status"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todas as situações</SelectItem>{statusOptions.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div><div className="profile-control"><label htmlFor="profile-authorship">Autoria</label><Select value={authorshipFilter} onValueChange={setAuthorshipFilter}><SelectTrigger id="profile-authorship"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Autoria e coautoria</SelectItem><SelectItem value="principal">Primeiro autor</SelectItem><SelectItem value="coauthor">Coautoria</SelectItem></SelectContent></Select></div><Button type="button" variant="outline" className="profile-clear-filters" onClick={() => { setSearch(''); setChartMonth(null); setYearFilter('all'); setMonthFilter('all'); setMatterType('all'); setRecordStatus('all'); setAuthorshipFilter('all') }} disabled={!search && !chartMonth && yearFilter === 'all' && monthFilter === 'all' && matterType === 'all' && recordStatus === 'all' && authorshipFilter === 'all'}>Limpar filtros</Button></section>
        <div className="profile-period-note"><span className="status-dot"/><span><strong>Período do mandato:</strong> {mandateLabel}. Filtros aplicados às atividades abaixo. Um registro ausente não comprova ausência em sessão; dados não fornecidos pelo SAPL permanecem identificados como indisponíveis.</span></div>
        <section className="profile-mandate" aria-label="Indicadores do mandato"><Kpi onSelect={() => openProfileSection('producao')} icon={<FileText/>} label="Matérias apresentadas" value={metricValue('proposicoes', proposals.length)} hint="Matérias relacionadas à autoria no SAPL"/><Kpi onSelect={() => openProfileSection('producao')} icon={<CheckCircle2/>} label="Matérias com resultado aprovado" value={sourceStatus('proposicoes') === 'loading' ? '…' : sourceStatus('proposicoes') === 'unavailable' || publishedResultsCount === 0 ? '—' : String(approvedResults.length)} hint={publishedResultsCount === 0 ? 'Resultado não informado pelo SAPL' : `${publishedResultsCount} matérias com resultado informado; sem inferir aprovação pela tramitação`}/><Kpi onSelect={() => openProfileSection('votacoes')} icon={<Vote/>} label="Votos nominais" value={metricValue('votacoes', filtered(activities?.votes ?? []).length)} hint="Registros individuais de voto"/><Kpi onSelect={() => openProfileSection('presencas')} icon={<CalendarDays/>} label="Presenças registradas" value={metricValue('presencas', filtered(activities?.attendance ?? []).length)} hint="Sem cálculo de percentual sem denominador oficial"/><Kpi onSelect={() => openProfileSection('comissoes')} icon={<UsersRound/>} label="Participações em comissões" value={metricValue('comissoes', filtered(activities?.committees ?? []).length)} hint="Designações localizadas no mandato"/><Kpi onSelect={() => openProfileSection('normas')} icon={<Scale/>} label="Normas de autoria" value={metricValue('normas', filtered(activities?.norms ?? []).length)} hint="Normas vinculadas pelo autor e período"/></section>
      </>}
      <Tabs value={activeSection} onValueChange={changeProfileSection} className="profile-tabs"><TabsList className="profile-tab-list" aria-label="Seções do perfil parlamentar"><TabsTrigger value="visao-geral"><Landmark aria-hidden="true"/>Visão geral</TabsTrigger><TabsTrigger value="equipe-gabinete"><Building2 aria-hidden="true"/>Equipe do gabinete</TabsTrigger><TabsTrigger value="producao"><FileText aria-hidden="true"/>Produção legislativa</TabsTrigger><TabsTrigger value="votacoes"><Vote aria-hidden="true"/>Votações</TabsTrigger><TabsTrigger value="presencas"><CalendarDays aria-hidden="true"/>Presenças e ausências</TabsTrigger><TabsTrigger value="comissoes"><UsersRound aria-hidden="true"/>Comissões e relatorias</TabsTrigger><TabsTrigger value="historico"><History aria-hidden="true"/>Histórico político</TabsTrigger><TabsTrigger value="normas"><Scale aria-hidden="true"/>Normas jurídicas</TabsTrigger><TabsTrigger value="documentos"><ClipboardList aria-hidden="true"/>Documentos</TabsTrigger></TabsList>
        <TabsContent value="visao-geral" className="profile-tab-content"><section className="profile-overview core"><div className="section-heading"><div><p className="eyebrow"><span/> PAINEL PÚBLICO · SAPL</p><h2>Visão geral do mandato</h2></div><p>Filtros aplicados aos indicadores e às séries abaixo. Os gráficos contam registros publicados pela Câmara.</p></div>
          <div className="profile-dashboard-charts">
            <section className="profile-chart-panel profile-production-chart core" role="region" aria-labelledby="profile-production-chart-title"><div className="panel-heading"><div><h3 id="profile-production-chart-title">Produção legislativa por mês</h3><p>{chartMonth ? `Mês selecionado: ${monthLabel(chartMonth)}. Os indicadores e registros abaixo estão filtrados por este mês.` : 'Matérias de autoria por mês e ano, respeitando o período e os filtros selecionados.'}</p></div>{chartMonth && <Button type="button" variant="outline" className="profile-chart-reset" onClick={() => setChartMonth(null)}>Ver todos os meses</Button>}</div>{sourceStatus('proposicoes') !== 'available' ? <ProfileChartNotice status={sourceStatus('proposicoes')} emptyText="Nenhuma matéria foi retornada para os filtros atuais."/> : productionByMonth.length ? <><p className="mobile-scroll-hint profile-chart-scroll-hint"><ArrowLeftRight aria-hidden="true"/>Deslize para ver outros meses. Toque em uma barra para filtrar.</p><div className="profile-month-plot-viewport" role="region" aria-label="Gráfico de produção legislativa mensal. Use as setas esquerda e direita para ver todos os meses." tabIndex={0} onKeyDown={(event) => { if (event.target !== event.currentTarget || !["ArrowLeft", "ArrowRight"].includes(event.key)) return; event.preventDefault(); event.currentTarget.scrollBy({ left: event.key === "ArrowRight" ? 180 : -180, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }) }}><MonthlyBarChart className="profile-month-plot" itemClassName="profile-month-column" ariaLabel="Matérias apresentadas por mês" items={productionByMonth.map(([key, count]) => ({ id: key, label: monthLabel(key), value: count, description: `${count} ${count === 1 ? 'matéria apresentada' : 'matérias apresentadas'}. ${chartMonth === key ? 'Selecionado. Clique para remover este filtro.' : 'Clique para filtrar a página por este mês.'}` }))} formatValue={(count) => String(count)} selectedId={chartMonth} onSelect={(item) => setChartMonth((current) => current === item.id ? null : item.id)}/></div></> : <ProfileChartNotice status="available" emptyText="Nenhuma matéria foi retornada para os filtros atuais."/>}</section>
            <section className="profile-chart-panel core"><div className="panel-heading"><div><h3>Tipos de matéria</h3><p>Quantidade de matérias por tipo no SAPL.</p></div></div>{sourceStatus('proposicoes') !== 'available' ? <ProfileChartNotice status={sourceStatus('proposicoes')} emptyText="Nenhum tipo informado para esta seleção."/> : typeProfileBreakdown.length ? <ProfileBreakdown items={typeProfileBreakdown}/> : <ProfileChartNotice status="available" emptyText="Nenhuma matéria foi retornada para os filtros atuais."/>}</section>
            <section className="profile-chart-panel core"><div className="panel-heading"><div><h3>Situação no cadastro</h3><p>“Fora de tramitação” não significa, por si só, que a matéria foi aprovada.</p></div></div>{sourceStatus('proposicoes') !== 'available' ? <ProfileChartNotice status={sourceStatus('proposicoes')} emptyText="Nenhuma situação informada para esta seleção."/> : statusProfileBreakdown.length ? <ProfileBreakdown items={statusProfileBreakdown}/> : <ProfileChartNotice status="available" emptyText="Nenhuma matéria foi retornada para os filtros atuais."/>}</section>
            <section className="profile-chart-panel profile-session-panel core"><div className="panel-heading"><div><h3>Frequência dos registros em sessões</h3><p>Volumes mensais e composição dos registros que constam nos endpoints do SAPL.</p></div></div>{sourceStatus('presencas') !== 'available' || sourceStatus('justificativas') !== 'available' ? <ProfileChartNotice status={sourceStatus('presencas') === 'unavailable' || sourceStatus('justificativas') === 'unavailable' ? 'unavailable' : 'loading'} emptyText="Os registros de sessão não estão disponíveis."/> : sessionMonths.length ? <SessionActivityChart presenceByMonth={presenceByMonth} absenceByMonth={absenceByMonth} months={sessionMonths} maxMonthlyPresence={maxMonthlyPresence} totalPresence={totalPresenceRecords} totalJustifications={totalJustificationRecords} totalRecords={totalSessionRecords} presenceShare={presenceRecordShare} monthLabel={monthLabel}/> : <ProfileChartNotice status="available" emptyText="Não há registros de presença ou justificativa com data para os filtros atuais."/>}</section>
          </div>
          <div className="profile-overview-grid"><section className="profile-party-card" aria-label="Filiação partidária no período"><div className="profile-party-art" aria-hidden="true"/>{partyLogos[normalizePartyKey(profile.party?.acronym)] ? <img className="profile-party-logo" src={partyLogos[normalizePartyKey(profile.party?.acronym)].src} alt={partyLogos[normalizePartyKey(profile.party?.acronym)].alt} loading="lazy" decoding="async"/> : <div className="profile-party-logo-fallback" aria-label={profile.party?.acronym ? `Símbolo oficial indisponível para ${profile.party.acronym}` : 'Símbolo do partido não informado'}>{profile.party?.acronym || 'Símbolo não informado'}</div>}<div className="profile-party-details"><small>PARTIDO NO PERÍODO</small><h3>{profile.party?.name || 'Filiação partidária não informada'}</h3>{profile.party ? <p><time dateTime={profile.party.startDate}>{formatPoliticalDate(profile.party.startDate)}</time>{profile.party.endDate && <> <span aria-hidden="true">·</span> <time dateTime={profile.party.endDate}>{formatPoliticalDate(profile.party.endDate)}</time></>}</p> : <p>O SAPL não disponibilizou vínculo partidário para o período consultado.</p>}</div></section><div className="profile-timeline"><h3>Linha do tempo recente</h3>{timeline.length ? <ol>{timeline.map((item) => <li key={item.id}><time>{formatPoliticalDate(item.date)}</time><div><strong>{item.type}</strong><span>{item.label}</span></div><a href={item.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${item.label} no SAPL`}><ExternalLink aria-hidden="true"/></a></li>)}</ol> : <p className="profile-activity-empty">Nenhum registro com data está disponível para a seleção atual.</p>}</div></div></section></TabsContent>
        <TabsContent value="producao" className="profile-tab-content"><div className="profile-activity-grid"><ActivitySection id="materias" title="Matérias de autoria" description="Proposições atribuídas ao parlamentar no SAPL." items={filtered(activities?.proposals ?? [], true)} sourceUrl="https://sapl.parauapebas.pa.leg.br/materia/pesquisar-materia" sourceStatus={sourceStatus('proposicoes')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.title}</strong><span>{item.type}</span></div><p>{item.summary || 'Ementa não preenchida na fonte.'}</p><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><span>{item.status}{item.result ? ` · ${item.result}` : ''}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Abrir no SAPL <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="coautorias" title="Autoria e coautoria" description="Vínculos de autoria associados ao ID do parlamentar no SAPL." items={filtered(activities?.coauthorships ?? [], true)} sourceUrl="https://sapl.parauapebas.pa.leg.br/materia/pesquisar-materia" sourceStatus={sourceStatus('autorias')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.matter}</strong><span>{item.firstAuthor ? 'Primeiro autor' : 'Coautoria registrada'}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Ver autoria <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="tramitacoes" title="Tramitações" description="Movimentações das matérias de autoria dentro do período do mandato." items={filtered(activities?.tramitations ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/materia/pesquisar-materia" sourceStatus={sourceStatus('tramitacoes')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.matter}</strong><span>{item.status}</span></div><p>{item.description || `${item.origin || 'Origem não informada'} → ${item.destination || 'Destino não informado'}`}</p><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar movimentação <ExternalLink aria-hidden="true"/></a></div></>} /></div></TabsContent>
        <TabsContent value="votacoes" className="profile-tab-content"><ActivitySection id="votos" title="Votações nominais" description="Votos individuais associados às sessões e matérias no SAPL." items={filtered(activities?.votes ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/sessao/pesquisar-sessao" sourceStatus={sourceStatus('votacoes')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.matter}</strong><span>Voto: {item.choice}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Abrir registro oficial <ExternalLink aria-hidden="true"/></a></div></>} /></TabsContent>
        <TabsContent value="presencas" className="profile-tab-content"><div className="profile-activity-grid"><ActivitySection id="presenca-sessao" title="Presenças em sessões" description="Sessões para as quais existe registro de presença do parlamentar." items={filtered(activities?.attendance ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/sessao/pesquisar-sessao" sourceStatus={sourceStatus('presencas')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.session}</strong></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Ver sessão no SAPL <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="presenca-ordem" title="Presenças na ordem do dia" description="Registros ligados à ordem do dia, exibidos separadamente dos registros de presença em sessão." items={filtered(activities?.agendaPresence ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/sessao/pesquisar-sessao" sourceStatus={sourceStatus('presencasOrdem')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.session}</strong></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar presença <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="justificativas" title="Justificativas de ausência" description="Justificativas publicadas no sistema. A ausência de registros não significa que não houve ausências." items={filtered(activities?.absences ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/sessao/pesquisar-sessao" sourceStatus={sourceStatus('justificativas')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.session}</strong><span>{item.reason || 'Motivo não informado'}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Ver justificativa <ExternalLink aria-hidden="true"/></a></div></>} /></div></TabsContent>
        <TabsContent value="comissoes" className="profile-tab-content"><div className="profile-activity-grid"><ActivitySection id="comissoes" title="Comissões" description="Participações, funções e períodos informados no SAPL." items={filtered(activities?.committees ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/comissao/" sourceStatus={sourceStatus('comissoes')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.name}{item.acronym ? ` (${item.acronym})` : ''}</strong><span>{item.role}</span></div><p>{item.titular ? 'Titular' : 'Suplente'} · {formatPoliticalDate(String(item.startDate ?? ''))}{item.endDate ? ` a ${formatPoliticalDate(String(item.endDate))}` : ' · sem data de desligamento registrada'}</p><div className="activity-item-meta"><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar participação <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="relatorias" title="Relatorias e pareceres" description="Designações de relatoria associadas ao parlamentar e à matéria." items={filtered(activities?.rapporteurships ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/materia/pesquisar-materia" sourceStatus={sourceStatus('relatorias')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.matter}</strong><span>{item.commission}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.startDate ?? ''))}{item.endDate ? ` a ${formatPoliticalDate(String(item.endDate))}` : ''}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Ver relatoria <ExternalLink aria-hidden="true"/></a></div></>} /></div></TabsContent>
        <TabsContent value="historico" className="profile-tab-content">{member.biography && <section className="profile-biography core"><div className="profile-biography-copy"><p className="eyebrow"><span/> SOBRE</p><h2>Trajetória informada ao SAPL</h2><BiographyText biography={member.biography}/>{member.email && !member.biography.toLowerCase().includes(member.email.toLowerCase()) && <a className="profile-biography-email" href={`mailto:${member.email}`}><Mail aria-hidden="true"/><span><small>Contato institucional</small><strong>{member.email}</strong></span></a>}</div><div className="profile-biography-portrait"><ProfilePortrait src={member.photoUrl} name={member.name}/></div></section>}<div className="profile-history-grid"><ActivitySection id="filiacoes" title="Histórico partidário" description="Filiações vinculadas ao parlamentar, com datas fornecidas pela fonte." items={filtered(activities?.partyHistory ?? [])} sourceUrl={`https://sapl.parauapebas.pa.leg.br/parlamentar/${member.id}`} sourceStatus={sourceStatus('filiacoes')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.party}</strong></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.startDate ?? ''))}{item.endDate ? ` a ${formatPoliticalDate(String(item.endDate))}` : ' · sem desligamento informado'}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar filiação <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="mesa-diretora" title="Mesa diretora" description="Composições e cargos registrados durante o mandato." items={filtered(activities?.board ?? [])} sourceUrl={`https://sapl.parauapebas.pa.leg.br/parlamentar/${member.id}`} sourceStatus={sourceStatus('mesaDiretora')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.board}</strong><span>{item.role || 'Cargo não informado'}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.startDate ?? ''))}{item.endDate ? ` a ${formatPoliticalDate(String(item.endDate))}` : ''}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar composição <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="frentes" title="Frentes parlamentares" description="Vínculos que constam no cadastro oficial do SAPL." items={filtered(activities?.fronts ?? [])} sourceUrl={`https://sapl.parauapebas.pa.leg.br/parlamentar/${member.id}`} sourceStatus={sourceStatus('frentes')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.name}</strong></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.startDate ?? ''))}{item.endDate ? ` a ${formatPoliticalDate(String(item.endDate))}` : ''}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar vínculo <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="blocos" title="Blocos parlamentares" description="Participação em blocos conforme registros encontrados no SAPL." items={filtered(activities?.blocs ?? [])} sourceUrl={`https://sapl.parauapebas.pa.leg.br/parlamentar/${member.id}`} sourceStatus={sourceStatus('blocos')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.name}</strong></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.startDate ?? ''))}{item.endDate ? ` a ${formatPoliticalDate(String(item.endDate))}` : ''}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar vínculo <ExternalLink aria-hidden="true"/></a></div></>} /><ActivitySection id="mandatos" title="Mandatos registrados" description="Períodos e dados eleitorais retornados pelo cadastro de mandatos do SAPL." items={profile.mandates.map((item) => ({ id: item.id, startDate: item.startDate, endDate: item.endDate, legislature: item.legislature ?? '', votesReceived: item.votesReceived ?? '', sourceUrl: `https://sapl.parauapebas.pa.leg.br/parlamentar/${member.id}` }))} sourceUrl={`https://sapl.parauapebas.pa.leg.br/parlamentar/${member.id}`} sourceStatus="available" renderItem={(item) => <><div className="activity-item-heading"><strong>{item.legislature ? `${item.legislature}ª Legislatura` : 'Legislatura não informada'}</strong><span>{item.votesReceived ? `${item.votesReceived} votos registrados` : ''}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.startDate))} a {formatPoliticalDate(String(item.endDate))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Consultar mandato <ExternalLink aria-hidden="true"/></a></div></>} /></div></TabsContent>
        <TabsContent value="normas" className="profile-tab-content"><ActivitySection id="normas-juridicas" title="Normas jurídicas" description="Normas associadas ao parlamentar como autor, conforme os registros retornados pela API." items={filtered(activities?.norms ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/norma/pesquisar" sourceStatus={sourceStatus('normas')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.title}</strong></div><p>{item.summary}</p><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Abrir norma no SAPL <ExternalLink aria-hidden="true"/></a></div></>} /></TabsContent>
        <TabsContent value="documentos" className="profile-tab-content"><div className="profile-activity-grid"><ActivitySection id="documentos-publicos" title="Documentos públicos" description="Arquivos anexados às matérias do parlamentar com URL de arquivo disponibilizada pelo SAPL." items={filtered(activities?.documents ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/materia/pesquisar-materia" sourceStatus={sourceStatus('documentos')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.title}</strong></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.url)} target="_blank" rel="noreferrer">Abrir documento <ExternalLink aria-hidden="true"/></a><a href={String(item.sourceUrl)} target="_blank" rel="noreferrer">Registro SAPL</a></div></>} /><ActivitySection id="pronunciamentos" title="Pronunciamentos" description="Registros de fala e links de documentos associados ao parlamentar." items={filtered(activities?.speeches ?? [])} sourceUrl="https://sapl.parauapebas.pa.leg.br/sessao/pesquisar-sessao" sourceStatus={sourceStatus('pronunciamentos')} renderItem={(item) => <><div className="activity-item-heading"><strong>{item.session}</strong><span>{item.position ? `${item.position}º orador` : 'Pronunciamento'}</span></div><div className="activity-item-meta"><span>{formatPoliticalDate(String(item.date ?? ''))}</span><a href={String(item.documentUrl || item.sourceUrl)} target="_blank" rel="noreferrer">{item.documentUrl ? 'Abrir discurso' : 'Consultar registro'} <ExternalLink aria-hidden="true"/></a></div></>} /></div></TabsContent>
        <TabsContent value="equipe-gabinete" className="profile-tab-content"><CabinetStaffTab representativeId={member.id} fullName={member.fullName} displayName={member.name}/></TabsContent>
      </Tabs>
      <aside className="profile-source-note"><Database aria-hidden="true"/><div><strong>Dados oficiais do SAPL</strong><p>Fonte: Câmara Municipal de Parauapebas · Mandato consultado: {mandateLabel}. Última atualização do cadastro: {formatPoliticalDate(profile.sourceUpdatedAt)}. {profile.synchronizedAt ? `Consulta ao SAPL realizada em ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(profile.synchronizedAt))}.` : 'Atividades são consultadas e armazenadas localmente por até 15 minutos.'} {profile.refreshInProgress ? 'Estamos atualizando os dados em segundo plano. O perfil continua disponível com a última consulta enquanto o SAPL responde.' : profile.refreshFailed ? 'A atualização não foi concluída. Os dados exibidos são da última consulta disponível.' : ''} As relações entre pessoas, matérias e normas usam os identificadores oficiais do SAPL. Uma consulta indisponível aparece separada de uma consulta sem resultados.</p></div><a href="https://sapl.parauapebas.pa.leg.br/api/schema/swagger-ui/" target="_blank" rel="noreferrer">Documentação da API <ExternalLink aria-hidden="true"/></a></aside>
      <section className="profile-discovery" aria-labelledby="profile-discovery-title"><div className="profile-discovery-heading"><div><p className="eyebrow"><span/> OUTROS DADOS PÚBLICOS</p><h2 id="profile-discovery-title">Continue a consulta</h2></div><p>Explore outros dados da Câmara relacionados à atuação parlamentar.</p></div><div className="profile-discovery-grid"><LinkCard href="/folha-pagamento" title="Folha de pagamento" description="Consulte remunerações e despesas com pessoal por competência." icon={<Banknote aria-hidden="true"/>}/><LinkCard href="/quem-trabalha" title="Equipe da Câmara" description="Veja servidores, cargos, funções e setores do quadro funcional." icon={<UsersRound aria-hidden="true"/>}/><LinkCard href="/legislacao" title="Leis e projetos" description="Pesquise normas, matérias legislativas e tramitações." icon={<BookOpenText aria-hidden="true"/>}/></div></section>
    </>}
  </main><footer><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer></>
}

function CabinetMonthlyHistory({ year, items, selectedMonth, maxCount, onSelect }: { year: number; items: CabinetStaffSnapshot[]; selectedMonth: number | null; maxCount: number; onSelect: (year: number, month: number) => void }) {
  return <div className="cabinet-month-history"><div className="cabinet-month-heading"><h4>Competências de {year}</h4><p>Selecione um mês para consultar a composição do gabinete.</p></div><p className="mobile-scroll-hint cabinet-chart-scroll-hint"><ArrowLeftRight aria-hidden="true"/> Deslize o gráfico para consultar todos os meses.</p><div className="cabinet-month-bars" role="group" aria-label={'Histórico mensal de ' + year}>{items.map((item) => {
    const selected = selectedMonth === item.month
    const missing = item.status !== 'available'
    const description = item.status === 'empty-export'
      ? months[item.month - 1] + ' de ' + item.year + ', arquivo sem registros. Selecionar competência'
      : item.status === 'no-roster'
        ? months[item.month - 1] + ' de ' + item.year + ', lotação do gabinete não identificada. Selecionar competência'
        : months[item.month - 1] + ' de ' + item.year + ', ' + item.count + ' ' + (item.count === 1 ? 'servidor' : 'servidores') + '. Selecionar competência'
    const className = 'cabinet-history-bar cabinet-month-bar' + (selected ? ' is-selected' : '') + (missing ? ' is-no-data' : '')
    return <button type="button" key={String(item.year) + '-' + String(item.month)} className={className} onClick={() => onSelect(item.year, item.month)} aria-pressed={selected} aria-label={description}><span>{item.count ?? '—'}</span><i className={missing ? 'is-no-data' : undefined} style={{ height: (item.count === null ? 2 : Math.max(8, item.count / maxCount * 100)) + '%' }}/><small>{months[item.month - 1].slice(0, 3)}</small></button>
  })}</div></div>
}

function CabinetStaffTab({ representativeId, fullName, displayName }: { representativeId: number; fullName: string; displayName: string }) {
  const [data, setData] = useState<CabinetStaffData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedYear, setSelectedYear] = useState<number | null>(readCabinetHistoryYear)
  const [selectedMonth, setSelectedMonth] = useState<number | null>(readCabinetHistoryMonth)
  const [rosterSearch, setRosterSearch] = useState('')
  const [rosterDateFilter, setRosterDateFilter] = useState('all')
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ name: fullName, displayName })
    setLoading(true)
    setError('')
    fetch(`/api/representatives/${representativeId}/cabinet-staff?${params}`, { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error('Não foi possível consultar as exportações de servidores do gabinete.') ; return response.json() as Promise<CabinetStaffData> })
      .then(setData)
      .catch((cause: Error) => { if (cause.name !== 'AbortError') setError(cause.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [representativeId, fullName, displayName])
  useEffect(() => {
    const syncCabinetYear = () => {
      setSelectedYear(readCabinetHistoryYear())
      setSelectedMonth(readCabinetHistoryMonth())
    }
    window.addEventListener('popstate', syncCabinetYear)
    return () => window.removeEventListener('popstate', syncCabinetYear)
  }, [])
  const history = data?.history ?? []
  const activeHistory = history.find((item) => item.year === selectedYear) ?? history.at(-1)
  const monthlyHistory = data?.monthlyHistory ?? []
  const yearMonths = monthlyHistory.filter((item) => item.year === activeHistory?.year)
  const activeMonth = yearMonths.find((item) => item.month === selectedMonth) ?? yearMonths.find((item) => item.month === activeHistory?.month) ?? yearMonths.at(-1)
  const displayedCount = activeMonth?.count ?? null
  const displayedCompetence = activeMonth ? competenceLabel(activeMonth.year, activeMonth.month) : data ? competenceLabel(data.latestCompetence.year, data.latestCompetence.month) : ''
  const maxHistoryCount = Math.max(1, ...history.map((item) => item.count ?? 0))
  const normalizedRosterSearch = rosterSearch.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
  const hasRosterFilters = Boolean(normalizedRosterSearch || rosterDateFilter !== 'all')
  const filteredRoster = useMemo(() => {
    const staff = activeMonth?.staff ?? []
    return staff.filter((person) => {
      const matchesSearch = !normalizedRosterSearch || [person.name, person.role, person.function, person.employmentType, cabinetDateLabel(person.admissionDate), cabinetDateLabel(person.dismissalDate)]
        .some((value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').includes(normalizedRosterSearch))
      const date = rosterDateFilter === 'admission' ? person.admissionDate : person.dismissalDate
      const matchesDate = rosterDateFilter === 'all' || (rosterDateFilter !== 'inactivation' && /^\d{4}-\d{2}-\d{2}$/.test(date))
      return matchesSearch && matchesDate
    })
  }, [activeMonth, normalizedRosterSearch, rosterDateFilter])
  useEffect(() => {
    setRosterSearch('')
    setRosterDateFilter('all')
  }, [activeMonth?.year, activeMonth?.month])
  useEffect(() => {
    if (!data || selectedYear === null || history.some((item) => item.year === selectedYear)) return
    setSelectedYear(null)
    setSelectedMonth(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('cabinetYear')
    url.searchParams.delete('cabinetMonth')
    window.history.replaceState(null, '', url)
  }, [data, history, selectedYear])
  useEffect(() => {
    if (!data || !activeHistory) return
    const search = new URLSearchParams(window.location.search)
    if (!search.has('cabinetMonth')) return
    const requestedMonth = readCabinetHistoryMonth()
    if (requestedMonth !== null && monthlyHistory.some((item) => item.year === activeHistory.year && item.month === requestedMonth)) return
    if (selectedMonth !== null) setSelectedMonth(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('cabinetMonth')
    window.history.replaceState(null, '', url)
  }, [data, monthlyHistory, activeHistory, selectedMonth])
  function competenceLabel(year: number, month: number) { return `${months[month - 1]} de ${year}` }
  const latestEmptyIsNewer = Boolean(data?.latestEmptyCompetence && data.latestEmptyCompetence.year * 12 + data.latestEmptyCompetence.month > data.latestCompetence.year * 12 + data.latestCompetence.month)
  const showingLatestCompetence = Boolean(activeMonth && activeMonth.year === data?.latestCompetence.year && activeMonth.month === data.latestCompetence.month)
  const selectHistoryYear = (year: number) => {
    setSelectedYear(year)
    const yearSnapshot = history.find((item) => item.year === year)
    const month = yearSnapshot?.month ?? null
    setSelectedMonth(month)
    const url = new URL(window.location.href)
    url.searchParams.set('cabinetYear', String(year))
    if (month) url.searchParams.set('cabinetMonth', String(month))
    else url.searchParams.delete('cabinetMonth')
    window.history.pushState(null, '', url)
  }
  const selectHistoryMonth = (year: number, month: number) => {
    setSelectedYear(year)
    setSelectedMonth(month)
    const url = new URL(window.location.href)
    url.searchParams.set('cabinetYear', String(year))
    url.searchParams.set('cabinetMonth', String(month))
    window.history.pushState(null, '', url)
  }
  if (loading) return <section className="cabinet-staff-loading" role="status"><Skeleton className="h-28 w-full rounded-xl"/><Skeleton className="h-64 w-full rounded-xl"/><span>Consultando os CSVs oficiais de servidores…</span></section>
  if (error || !data) return <section className="cabinet-staff-error" role="alert"><Building2 aria-hidden="true"/><div><h2>Equipe do gabinete indisponível</h2><p>{error || 'Não há dados disponíveis para esta consulta.'}</p><p>A fonte é o conjunto local de exportações oficiais por competência.</p></div></section>
  return <div className="cabinet-staff-dashboard">
    <section className="cabinet-staff-heading"><div className="cabinet-staff-heading-main"><p className="eyebrow"><span/> COMPOSIÇÃO DO GABINETE</p><h2>Equipe do gabinete</h2></div><a href={data.sourceUrl} target="_blank" rel="noreferrer" className="cabinet-source-link">Fonte oficial <ExternalLink aria-hidden="true"/></a><div className="cabinet-staff-summary"><article className="cabinet-staff-kpi"><span><UsersRound aria-hidden="true"/> SERVIDORES LOTADOS</span><div className="cabinet-staff-summary-value"><strong>{displayedCount ?? '—'}</strong><p>{displayedCount === null ? activeMonth?.status === 'empty-export' ? 'A exportação deste mês não contém registros para contar.' : 'A lotação deste gabinete não foi identificada nesta competência.' : 'Matrículas únicas atribuídas a este gabinete no CSV'}</p></div></article><article className="cabinet-staff-period"><span><CalendarDays aria-hidden="true"/> COMPETÊNCIA SELECIONADA</span><div className="cabinet-staff-summary-value"><strong>{displayedCompetence}</strong><p>Escolha um ano e um mês no histórico para consultar outra composição.</p></div></article></div></section>
     {latestEmptyIsNewer && showingLatestCompetence && data.latestEmptyCompetence && <aside className="cabinet-data-gap" role="note"><Info aria-hidden="true"/><p><strong>{competenceLabel(data.latestEmptyCompetence.year, data.latestEmptyCompetence.month)} sem registros na exportação consultada.</strong> A quantidade e a lista acima representam {competenceLabel(data.latestCompetence.year, data.latestCompetence.month)}, última competência com dados disponíveis.</p></aside>}
    <section className="cabinet-history-panel core" aria-labelledby="cabinet-history-title"><div className="panel-heading"><div><h3 id="cabinet-history-title">Histórico da equipe</h3><p>Quantidade de servidores em cada ano, usando a última competência disponível daquele ano.</p></div>{activeHistory && <div className="cabinet-history-selected" aria-live="polite" aria-atomic="true"><small>ÚLTIMA COMPETÊNCIA DO ANO</small><strong>{activeHistory.count === null ? '—' : activeHistory.count}</strong><span>{activeHistory.count === null ? 'Lotação não identificada' : `${activeHistory.count === 1 ? 'servidor' : 'servidores'}`} · {competenceLabel(activeHistory.year, activeHistory.month)}</span></div>}</div><p className="mobile-scroll-hint cabinet-chart-scroll-hint"><ArrowLeftRight aria-hidden="true"/> Deslize o gráfico para consultar todos os anos.</p><div className="cabinet-history-bars" role="group" aria-label="Histórico anual de servidores lotados neste gabinete">{history.map((item) => <button type="button" key={item.year} className={`cabinet-history-bar${activeHistory?.year === item.year ? ' is-selected' : ''}`} onClick={() => selectHistoryYear(item.year)} aria-pressed={activeHistory?.year === item.year} aria-label={item.count === null ? `${item.year}, nenhuma lotação deste gabinete identificada na exportação de ${competenceLabel(item.year, item.month)}. Selecionar ano` : `${item.year}, ${item.count} ${item.count === 1 ? 'servidor' : 'servidores'}, competência ${competenceLabel(item.year, item.month)}. Selecionar ano`}><span>{item.count ?? "—"}</span><i className={item.count === null ? "is-no-data" : undefined} style={{ height: `${item.count === null ? 2 : Math.max(item.count ? 8 : 0, item.count / maxHistoryCount * 100)}%` }}/><small>{item.year}</small></button>)}</div><p className="cabinet-history-note">Selecione um ano para consultar a equipe registrada naquela competência. “—” indica que a lotação não foi localizada na exportação, sem afirmar que havia zero servidores. A contagem considera matrículas únicas atribuídas ao gabinete no CSV da competência. As datas de admissão e demissão são exibidas conforme a fonte.</p></section>
    <CabinetMonthlyHistory year={activeHistory?.year ?? data.latestCompetence.year} items={yearMonths} selectedMonth={activeMonth?.month ?? null} maxCount={maxHistoryCount} onSelect={selectHistoryMonth}/>
    <section className="cabinet-roster-panel core"><div className="panel-heading"><div><h3>Servidores na competência selecionada</h3><p>{activeMonth ? competenceLabel(activeMonth.year, activeMonth.month) : competenceLabel(data.latestCompetence.year, data.latestCompetence.month)} · sem exibir CPF ou matrícula</p></div><div className="cabinet-roster-tools"><span className="activity-count" aria-live="polite" aria-atomic="true">{activeMonth?.status === 'empty-export' ? 'Arquivo vazio' : activeMonth?.count === null ? 'Lotação não identificada' : hasRosterFilters ? `${filteredRoster.length} de ${activeMonth?.staff.length ?? 0} servidores` : (activeMonth?.count ?? '—') + ' ' + (activeMonth?.count === 1 ? 'servidor' : 'servidores')}</span></div></div>
      <div className="cabinet-roster-date-filters" role="group" aria-label="Busca e filtro da equipe"><div className="cabinet-roster-search"><label htmlFor={`cabinet-roster-search-${representativeId}`}>Buscar na equipe</label><div className="cabinet-roster-search-field"><Search aria-hidden="true"/><Input id={`cabinet-roster-search-${representativeId}`} type="search" className="cabinet-roster-search-input" placeholder={activeMonth?.staff.length ? 'Nome, cargo ou função' : 'Busca indisponível nesta competência'} value={rosterSearch} maxLength={120} disabled={!activeMonth?.staff.length} onChange={(event) => setRosterSearch(event.target.value)} aria-controls={activeMonth?.staff.length ? `cabinet-roster-list-${representativeId}` : undefined}/><Button type="button" variant="ghost" size="icon-sm" className="cabinet-roster-search-clear" aria-label="Limpar busca na equipe" title="Limpar busca" onClick={() => setRosterSearch('')} hidden={!rosterSearch}><X aria-hidden="true"/></Button></div></div><div className="cabinet-roster-date-filter"><label htmlFor={`cabinet-date-filter-${representativeId}`}>Mostrar servidores por</label><Select value={rosterDateFilter} onValueChange={setRosterDateFilter}><SelectTrigger id={`cabinet-date-filter-${representativeId}`} className="cabinet-roster-date-trigger" disabled={!activeMonth?.staff.length}><SelectValue placeholder="Todos os servidores"/></SelectTrigger><SelectContent><SelectItem value="all">Todos os servidores</SelectItem><SelectItem value="admission">Admissão</SelectItem><SelectItem value="inactivation">Inativação</SelectItem><SelectItem value="dismissal">Demissão</SelectItem></SelectContent></Select></div><p className="cabinet-roster-filter-note">Os filtros usam as colunas “Data de Admissão” e “Data de Demissão” do CSV. O arquivo não possui coluna separada para inativação. A busca pode ser usada junto.</p></div>      {activeMonth?.status === 'empty-export' ? <p className="cabinet-roster-empty">O arquivo desta competência não trouxe registros, então não é possível determinar o quadro do gabinete.</p> : activeMonth?.count === null ? <p className="cabinet-roster-empty">A fonte consultada não apresentou correspondência identificável para este gabinete nesta competência.</p> : activeMonth?.staff.length ? filteredRoster.length ? <ul id={`cabinet-roster-list-${representativeId}`} className="cabinet-roster-list">{filteredRoster.map((person, index) => <li key={`${person.name}-${index}`}><span className="cabinet-roster-avatar" aria-hidden="true">{person.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('pt-BR')}</span><span className="cabinet-roster-person"><strong>{person.name}</strong><small>{person.role}{person.function && person.function !== person.role ? ` · ${person.function}` : ''}</small><span className="cabinet-roster-dates">{/^\d{4}-\d{2}-\d{2}$/.test(person.admissionDate) ? <span className="cabinet-date-badge is-admission"><CalendarDays aria-hidden="true"/><span>Admissão <time dateTime={person.admissionDate}>{cabinetDateLabel(person.admissionDate)}</time></span></span> : <span className="cabinet-date-badge is-date-missing"><CalendarDays aria-hidden="true"/><span>Admissão sem data informada</span></span>}{/^\d{4}-\d{2}-\d{2}$/.test(person.dismissalDate) ? <span className="cabinet-date-badge is-dismissal"><CalendarDays aria-hidden="true"/><span>Demissão/inativação <time dateTime={person.dismissalDate}>{cabinetDateLabel(person.dismissalDate)}</time></span></span> : <span className="cabinet-date-badge is-date-missing"><CalendarDays aria-hidden="true"/><span>Demissão não informada</span></span>}</span></span><span className="cabinet-roster-type">{person.employmentType}</span></li>)}</ul> : <div className="cabinet-roster-empty" role="status"><p>{rosterDateFilter === 'inactivation' ? 'O CSV consultado não possui um campo específico para identificar inativações.' : hasRosterFilters ? 'Nenhum servidor corresponde à busca e ao filtro selecionado nesta competência.' : 'Nenhum servidor foi listado para esta competência na exportação consultada.'}</p>{hasRosterFilters && <Button type="button" variant="outline" size="sm" onClick={() => { setRosterSearch(''); setRosterDateFilter('all') }}>Limpar filtros</Button>}</div> : <p className="cabinet-roster-empty">Nenhum servidor foi listado para esta competência na exportação consultada.</p>}</section>
    <aside className="cabinet-source-note"><Database aria-hidden="true"/><div><strong>{data.source}</strong><p>Origem: exportações locais da Câmara Municipal de Parauapebas, organizadas por ano e mês. A série considera matrículas únicas por competência e não inclui o vereador na contagem.</p></div><a href={data.sourceUrl} target="_blank" rel="noreferrer">Consultar origem <ExternalLink aria-hidden="true"/></a></aside>
  </div>
}
function ProfilePortrait({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  if (!src || failed) {
    const nameParts = name.trim().split(/\s+/).filter(Boolean)
    const initials = nameParts.length > 1 ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}` : nameParts[0]?.slice(0, 2) ?? '?'
    return <div className="profile-photo profile-photo-fallback" role="img" aria-label={`Foto de ${name} indisponível na fonte oficial`}><UsersRound aria-hidden="true"/><strong>{initials.toLocaleUpperCase('pt-BR')}</strong><span>Foto não disponível</span></div>
  }
  return <img className="profile-photo" src={src} alt={`Foto de ${name}, conforme cadastro do SAPL`} loading="eager" decoding="async" onError={() => setFailed(true)}/>
}

function SessionActivityChart({ presenceByMonth, absenceByMonth, months: sessionMonths, maxMonthlyPresence, totalPresence, totalJustifications, totalRecords, presenceShare, monthLabel }: { presenceByMonth: Map<string, number>; absenceByMonth: Map<string, number>; months: string[]; maxMonthlyPresence: number; totalPresence: number; totalJustifications: number; totalRecords: number; presenceShare: number; monthLabel: (key: string) => string }) {
  const percentage = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
  const justificationShare = totalRecords ? totalJustifications / totalRecords * 100 : 0
  return <><div className="profile-session-content"><div className="profile-session-summary"><div className="profile-session-summary-heading"><div><span>COMPOSIÇÃO DOS REGISTROS</span><strong>{quantityLabel(totalRecords, 'registro', 'registros')} no período</strong></div></div><div className="profile-session-donut" role="img" aria-label={`Composição dos ${quantityLabel(totalRecords, 'registro', 'registros')} retornados pelo SAPL: ${totalPresence} presenças (${percentage(presenceShare)}) e ${totalJustifications} justificativas (${percentage(justificationShare)}). Não representa percentual de presença nas sessões.`} style={{ background: `conic-gradient(var(--primary) 0 ${presenceShare}%, var(--gold) ${presenceShare}% 100%)` }}><div><strong>{percentage(presenceShare)}</strong><span>das linhas são registros de presença</span></div></div><div className="profile-session-stats"><div className="profile-session-stat"><i className="is-presence"/><div><strong>{totalPresence}</strong><span>Presenças registradas <b>{percentage(presenceShare)} do total</b></span></div></div><div className="profile-session-stat"><i className="is-absence"/><div><strong>{totalJustifications}</strong><span>Justificativas registradas <b>{percentage(justificationShare)} do total</b></span></div></div></div></div><div className="profile-session-monthly" role="region" tabIndex={0} aria-label="Série mensal de frequência. Use as teclas de seta para percorrer os meses" aria-keyshortcuts="ArrowLeft ArrowRight Home End" onKeyDown={(event)=>{const {currentTarget,key}=event;if(!["ArrowLeft","ArrowRight","Home","End"].includes(key))return;event.preventDefault();const amount=Math.max(160,Math.floor(currentTarget.clientWidth*.75));const left=key==="Home"?0:key==="End"?currentTarget.scrollWidth:currentTarget.scrollLeft+(key==="ArrowRight"?amount:-amount);currentTarget.scrollTo({left,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})}}><div className="profile-session-monthly-heading"><div><span>SÉRIE MENSAL</span><h4>Frequência registrada por mês</h4></div><p>Contagem por competência</p></div><div className="profile-chart-legend"><span><i className="is-presence"/> Presenças</span><span><i className="is-absence"/> Justificativas</span></div><div className="profile-session-bars" role="group" aria-label="Frequência mensal de presenças e justificativas">{sessionMonths.map((key) => { const presences = presenceByMonth.get(key) ?? 0; const justifications = absenceByMonth.get(key) ?? 0; return <div className="profile-session-column" key={key} role="img" aria-label={`${monthLabel(key)}: ${presences} ${presences === 1 ? 'presença' : 'presenças'} e ${justifications === 1 ? 'justificativa' : 'justificativas'}`}><span><b>{presences}</b><i>/</i>{justifications}</span><div className="profile-session-pair"><i className="is-presence" style={{ height: `${Math.max(presences ? 4 : 0, presences / maxMonthlyPresence * 100)}%` }}/><i className="is-absence" style={{ height: `${Math.max(justifications ? 4 : 0, justifications / maxMonthlyPresence * 100)}%` }}/></div><small>{monthLabel(key)}</small></div> })}</div></div></div><p className="chart-disclaimer"><Info aria-hidden="true"/><span>Percentuais mostram somente a composição das linhas retornadas pelos endpoints do SAPL. Não indicam taxa de comparecimento: a fonte não informa o total de sessões possíveis.</span></p></>
}

function ActivitySection<T extends { id: number }>({ id, title, description, items, sourceUrl, sourceStatus, renderItem }: { id: string; title: string; description: string; items: T[]; sourceUrl: string; sourceStatus?: 'available' | 'unavailable' | 'loading'; renderItem: (item: T) => React.ReactNode }) {
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [items])
  const pageSize = 10
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const visibleItems = items.slice((page - 1) * pageSize, page * pageSize)
  return <section className="profile-activity core" id={id} aria-labelledby={`${id}-title`}><div className="profile-activity-heading"><div><p className="eyebrow"><span/> ATUAÇÃO NO MANDATO</p><h2 id={`${id}-title`}>{title}</h2><p>{description}</p></div><span className="activity-count">{sourceStatus === 'loading' ? 'Consultando SAPL…' : sourceStatus === 'unavailable' ? 'Fonte indisponível' : quantityLabel(items.length, 'registro', 'registros')}</span></div>
    {sourceStatus === 'loading' ? <div className="activity-loading" role="status"><span>Carregando registros oficiais…</span><Skeleton className="h-16 w-full rounded-lg"/><Skeleton className="h-16 w-full rounded-lg"/></div> : sourceStatus === 'unavailable' ? <Alert variant="destructive" className="activity-source-error"><AlertTitle>Não foi possível consultar esta fonte</AlertTitle><AlertDescription>A API do SAPL não respondeu para esta seção. Tente novamente mais tarde.</AlertDescription></Alert> : items.length ? <><ol className="political-activity-list">{visibleItems.map((item) => <li className="political-activity-item" key={item.id}>{renderItem(item)}</li>)}</ol>{items.length > pageSize && <div className="activity-pager"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>← Anterior</button><span>Página {page} de {pageCount}</span><button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Próxima →</button></div>}</> : <p className="profile-activity-empty">O SAPL não retornou registros desta categoria para o período do mandato consultado.</p>}
    <a className="profile-activity-source" href={sourceUrl} target="_blank" rel="noreferrer">Ver fonte desta seção no SAPL <ExternalLink aria-hidden="true"/></a>
  </section>
}

function ProfileChartNotice({ status, emptyText }: { status?: 'available' | 'unavailable' | 'loading'; emptyText: string }) {
  if (status === 'loading') return <div className="profile-chart-notice" role="status"><Skeleton className="h-10 w-full rounded-lg"/><span>Consultando a fonte oficial…</span></div>
  if (status === 'unavailable') return <Alert variant="destructive" className="profile-chart-error"><AlertTitle>Fonte indisponível</AlertTitle><AlertDescription>O SAPL não respondeu para esta categoria. O painel não estima valores ausentes.</AlertDescription></Alert>
  return <p className="empty-chart">{emptyText}</p>
}

