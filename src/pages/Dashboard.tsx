import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, ArrowLeftRight, Banknote, BookOpenText, Building2, CalendarDays, CheckCircle2, Database, ExternalLink, FileText, Info, Landmark, Mail, MessageSquareText, Newspaper, Scale, UsersRound, Vote, History, ClipboardList, Search, X, RotateCcw, Download, FileSpreadsheet, Printer, ChevronDown, SlidersHorizontal, BriefcaseBusiness } from 'lucide-react';
import { LinkCard } from '@/components/ui/link-card';
import { DateRangePicker } from '@/components/ui/date-picker';
import { MonthlyBarChart, type MonthlyBarChartItem } from '@/components/ui/monthly-bar-chart';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { DateRange } from 'react-day-picker';
type Dataset = 'payroll' | 'servers';
type PeopleTrendMetric = 'active' | 'admissions' | 'departures' | 'gross';
type Row = Record<string, string | number | null | undefined>;
type Breakdown = {
    label: string;
    value: number | null;
};
type Totals = {
    bruto: number;
    descontos: number;
    liquido: number;
    servidores: number;
    mediaBruta: number;
    vencimentos: number;
    gratificacoes: number;
    auxilios: number;
    ferias: number;
    redutor: number;
    byLotacao: Breakdown[];
    byCargo: Breakdown[];
    byVinculo: Breakdown[];
    byVinculoAtivos: Breakdown[];
    ativos: number;
    custoBruto: number;
    admissions: number;
    departures: number;
    history: {
        year: number;
        month: number;
        active: number;
        gross: number;
        admissions?: number;
        departures?: number;
        available?: boolean;
    }[];
    mediaPorCargo: Breakdown[];
};
type QueryResult = {
    status: string;
    rows: Row[];
    total: number;
    pages: number;
    page: number;
    totals: Totals;
    options: {
        cargos: string[];
        lotacoes: string[];
        vinculos?: string[];
    };
    downloadUrl: string;
    lotacaoReference?: {
        year: number;
        latestMonth: number;
        matched: number;
        unmatched: number;
    } | null;
};
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const preciseMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const compactMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const emptyTotals: Totals = { bruto: 0, descontos: 0, liquido: 0, servidores: 0, mediaBruta: 0, vencimentos: 0, gratificacoes: 0, auxilios: 0, ferias: 0, redutor: 0, byLotacao: [], byCargo: [], byVinculo: [], byVinculoAtivos: [], ativos: 0, custoBruto: 0, admissions: 0, departures: 0, history: [], mediaPorCargo: [] };
function BrandNav({ payroll = false }: { payroll?: boolean }) {
    return <header className={`site-header${payroll ? ' payroll-site-header' : ''}`}><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a>{payroll && <div className="payroll-primary-links" aria-label="Atalhos do portal"><a href="/">Início</a><a href="/quem-trabalha">Quem trabalha na Câmara?</a><a className="is-current" href="/folha-pagamento" aria-current="page">Folha de pagamento</a><a href="/orcamento-publico">Orçamento público</a><a href="/execucao-orcamentaria-camara">Despesas</a></div>}</nav></header>;
}
const peopleChartColors = ['#087f8c', '#79c9c9', '#d6a45e', '#315e70', '#a8d9d6'];
function PeopleHeroComposition({ items, total, periodLabel, vinculo, onVinculoChange }: { items: Breakdown[]; total: number; periodLabel: string; vinculo: string; onVinculoChange: (value: string) => void }) {
    let cursor = 0;
    const stops = items.map((item, index) => { const share = total ? (item.value ?? 0) / total * 100 : 0; const start = cursor; cursor += share; return { ...item, share, color: peopleChartColors[index % peopleChartColors.length], start, end: cursor }; });
    const background = stops.length ? `conic-gradient(${stops.map((item) => `${item.color} ${item.start}% ${item.end}%`).join(', ')})` : 'conic-gradient(#d9e5e3 0% 100%)';
    return <section className="people-hero-composition" aria-label={`Composição de ${total} pessoas ativas por tipo de vínculo`}>
        <div className="people-donut-wrap"><div className="people-donut" role="img" aria-label={`${total} pessoas ativas na referência ${periodLabel}`} style={{ background }}><div className="people-donut-center"><strong>{total.toLocaleString('pt-BR')}</strong><span>pessoas ativas</span></div></div></div>
        <div className="people-composition-details">
            <div className="people-composition-legend"><h2>Composição por tipo de vínculo</h2>{stops.length ? stops.map((item) => <button key={item.label} type="button" className={`people-legend-item${vinculo === item.label ? ' is-selected' : ''}`} aria-pressed={vinculo === item.label} onClick={() => onVinculoChange(item.label)}><i style={{ backgroundColor: item.color }} aria-hidden="true"/><span>{item.label}: <strong>{item.value ?? 0}</strong> <small>({item.share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</small></span></button>) : <p>Composição indisponível para esta competência.</p>}</div>
            <div className="people-civic-visual"><img className="people-civic-illustration" src="/assets/camara-line-art.png" alt="" aria-hidden="true"/></div>
        </div>
    </section>;
}
function PeopleTrendChart({ items, metric, onPeriodSelect }: { items: Totals['history']; metric: PeopleTrendMetric; onPeriodSelect: (item: Totals['history'][number]) => void }) {
    const series = items;
    const valueOf = (item: Totals['history'][number]) => metric === 'active' ? item.active : metric === 'admissions' ? item.admissions ?? 0 : metric === 'departures' ? item.departures ?? 0 : item.gross;
    const metricName = metric === 'active' ? 'pessoas ativas' : metric === 'admissions' ? 'admissões' : metric === 'departures' ? 'desligamentos' : 'remuneração bruta';
    const formatValue = (value: number) => metric === 'gross' ? compactMoney.format(value) : Math.round(value).toLocaleString('pt-BR');
    const valid = series.filter((item) => item.available !== false);
    const values = valid.map(valueOf);
    const minimum = values.length ? Math.min(...values) : 0;
    const maximum = values.length ? Math.max(...values) : 1;
    const range = Math.max(1, maximum - minimum);
    const coordinates = series.map((item, index) => ({ item, index, value: valueOf(item), x: series.length === 1 ? 500 : 40 + index * (920 / Math.max(1, series.length - 1)), y: 206 - ((valueOf(item) - minimum) / range) * 142 }));
    const segments: string[][] = [];
    let currentSegment: string[] = [];
    coordinates.forEach(({ item, x, y }) => {
        if (item.available === false) {
            if (currentSegment.length > 1) segments.push(currentSegment);
            currentSegment = [];
            return;
        }
        currentSegment.push(`${x},${y}`);
    });
    if (currentSegment.length > 1) segments.push(currentSegment);
    const completeSeries = series.every((item) => item.available !== false);
    const areaPoints = completeSeries ? coordinates.map(({ x, y }) => `${x},${y}`).join(' ') : '';
    const area = areaPoints ? `${areaPoints} 960,218 40,218` : '';
    const [selected, setSelected] = useState<string | null>(null);
    const selectedItem = series.find((item) => `${item.year}-${item.month}` === selected);
    const rangeDescription = series.length ? `${months[series[0].month - 1]} de ${series[0].year} a ${months[series[series.length - 1].month - 1]} de ${series[series.length - 1].year}` : 'período sem competências';
    const selectCompetence = (item: Totals['history'][number]) => { const key = `${item.year}-${item.month}`; setSelected(key); onPeriodSelect(item); };
    return <div className="people-line-chart">
        <svg viewBox="0 0 1000 250" role="img" aria-label={`Variação de ${metricName} entre ${rangeDescription}, ${series.length} competências`} preserveAspectRatio="none">
            {[0,1,2,3,4].map((line) => { const y = 28 + line * 47; const value = maximum - (line / 4) * range; return <g key={line}><line x1="24" x2="976" y1={y} y2={y} className="people-chart-gridline"/><text x="4" y={y + 4} className="people-chart-y-label">{formatValue(value)}</text></g>; })}
            {area && <polygon points={area} className="people-chart-area"/>}
            {segments.map((segment, index) => <polyline key={index} points={segment.join(' ')} className="people-chart-line"/>)}
            {coordinates.map(({ item, index, value, x, y }) => item.available === false ? null : <g key={`${item.year}-${item.month}`}><circle cx={x} cy={y} r={selected === `${item.year}-${item.month}` ? 6 : 3.5} className="people-chart-point"/>{series.length <= 12 || index % 2 === 0 || index === series.length - 1 ? <text x={x} y={y - 12} textAnchor="middle" className="people-chart-value">{formatValue(value)}</text> : null}</g>)}
        </svg>
        {series.length ? <div className="people-line-months" role="group" aria-label={`Selecione uma competência para consultar ${metricName}`} style={{ gridTemplateColumns: `24px repeat(${series.length}, minmax(0, 1fr))` }}><span aria-hidden="true"/>{coordinates.map(({ item, value }) => { const key = `${item.year}-${item.month}`; return <button key={key} type="button" className={selected === key ? 'is-selected' : ''} aria-pressed={selected === key} disabled={item.available === false} aria-label={item.available === false ? `${months[item.month - 1]} de ${item.year}, dados indisponíveis.` : `${months[item.month - 1]} de ${item.year}, ${formatValue(value)} ${metricName}. Selecionar competência.`} onClick={() => selectCompetence(item)}>{months[item.month - 1].slice(0,3)}<small>{item.year}</small></button>; })}</div> : <p className="empty-chart">Não há série histórica disponível para {series[0]?.year ?? 'este ano'}.</p>}
        <div className="people-line-detail" aria-live="polite">{selectedItem ? <><strong>{months[selectedItem.month - 1]} de {selectedItem.year}</strong><span>{formatValue(valueOf(selectedItem))} {metricName}</span></> : <span>Selecione uma competência para consultar o período.</span>}</div>
    </div>;
}
function PeopleTrendControls({ year, metric, onYearChange, onMetricChange }: { year: number; metric: PeopleTrendMetric; onYearChange: (year: number) => void; onMetricChange: (metric: PeopleTrendMetric) => void }) {
    return <div className="people-chart-controls">
        <label className="people-chart-control"><span>Ano de referência</span><Select value={String(year)} onValueChange={(value) => onYearChange(Number(value))}><SelectTrigger className="ui-select-trigger"><SelectValue/></SelectTrigger><SelectContent position="popper" className="ui-select-content">{Array.from({ length: 12 }, (_, index) => 2026 - index).map((item) => <SelectItem key={item} value={String(item)}>{item}</SelectItem>)}</SelectContent></Select></label>
        <label className="people-chart-control"><span>Métrica</span><Select value={metric} onValueChange={(value) => onMetricChange(value as PeopleTrendMetric)}><SelectTrigger className="ui-select-trigger"><SelectValue/></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectItem value="active">Pessoas ativas</SelectItem><SelectItem value="admissions">Admissões</SelectItem><SelectItem value="departures">Desligamentos</SelectItem><SelectItem value="gross">Remuneração bruta</SelectItem></SelectContent></Select></label>
    </div>;
}
function PeopleDetailsDashboard({ lotacoes, cargos, salarios }: { lotacoes: Breakdown[]; cargos: Breakdown[]; salarios: Breakdown[] }) {
    type DetailListKey = 'lotacoes' | 'cargos' | 'salarios';
    const [activeList, setActiveList] = useState<DetailListKey | null>(null);
    const allocationTotal = lotacoes.reduce((sum, item) => sum + (item.value ?? 0), 0);
    const salaryItems = salarios.filter((item) => item.value !== null);
    const salaryMax = Math.max(1, ...salaryItems.map((item) => item.value ?? 0));
    const visible = (items: Breakdown[]) => items.slice(0, 5);
    const renderToggle = (key: DetailListKey, items: Breakdown[]) => items.length > 5 ? <button type="button" className="people-detail-toggle" aria-haspopup="dialog" onClick={() => setActiveList(key)}>Ver lista completa · {items.length}</button> : null;
    const roleMax = Math.max(1, ...cargos.map((item) => item.value ?? 0));
    const activeItems = activeList === 'lotacoes' ? lotacoes : activeList === 'cargos' ? cargos : activeList === 'salarios' ? salarios : [];
    const activeTitle = activeList === 'lotacoes' ? 'Alocação por setor e gabinete' : activeList === 'cargos' ? 'Cargos e funções' : 'Remuneração bruta média por cargo';
    const activeDescription = activeList === 'lotacoes' ? 'Distribuição completa das lotações registradas nesta competência.' : activeList === 'cargos' ? 'Todos os cargos e a quantidade de pessoas registrada nesta competência.' : 'Média das rubricas positivas por matrícula, conforme os dados disponíveis.';
    return <section className="people-details-dashboard core" aria-labelledby="people-details-title">
        <div className="people-details-heading"><span className="people-details-heading-icon"><UsersRound aria-hidden="true"/></span><div><h2 id="people-details-title">Distribuição do quadro e remuneração</h2></div></div>
        <section className="people-detail-row" aria-labelledby="people-lotacao-title">
            <div className="people-detail-intro"><span className="people-detail-icon"><Building2 aria-hidden="true"/></span><div><h3 id="people-lotacao-title">Alocação por setor/gabinete</h3><p>Lotação conforme descrita no CSV.</p></div></div>
            <div className="people-detail-content" id="people-detail-lotacoes">
                {lotacoes.length ? <div className="people-allocation-table-wrap"><table className="people-allocation-table"><thead><tr><th scope="col">#</th><th scope="col">Setor/gabinete</th><th scope="col">Pessoas</th><th scope="col">Participação</th></tr></thead><tbody>{visible(lotacoes).map((item, index) => { const share = allocationTotal > 0 ? ((item.value ?? 0) / allocationTotal) * 100 : 0; return <tr key={item.label}><td>{index + 1}</td><th scope="row">{item.label}</th><td className="people-count-cell">{item.value ?? '—'}</td><td><span className="people-share-value">{share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span><span className="people-share-track" aria-hidden="true"><i style={{ width: `${share}%` }}/></span></td></tr>; })}</tbody></table></div> : <p className="empty-chart">Sem informação de lotação nesta competência.</p>}
                {renderToggle('lotacoes', lotacoes)}
            </div>
        </section>
        <section className="people-detail-row" aria-labelledby="people-cargos-title">
            <div className="people-detail-intro"><span className="people-detail-icon"><BriefcaseBusiness aria-hidden="true"/></span><div><h3 id="people-cargos-title">Cargos e funções</h3><p>Quantidade de pessoas registrada por cargo.</p></div></div>
            <div className="people-detail-content" id="people-detail-cargos">
                {cargos.length ? <div className="people-role-mosaic">{visible(cargos).map((item, index) => <div className={`people-role-tile people-role-tile-${index % 5}`} key={item.label} style={{ gridColumn: `span ${Math.max(3, Math.min(6, Math.round(Math.sqrt((item.value ?? 0) / roleMax) * 6)))}` }}><span>{item.label}</span><strong>{item.value ?? '—'}</strong></div>)}</div> : <p className="empty-chart">Sem informação de cargos nesta competência.</p>}
                {renderToggle('cargos', cargos)}
            </div>
        </section>
        <section className="people-detail-row" aria-labelledby="people-salarios-title">
            <div className="people-detail-intro"><span className="people-detail-icon"><Banknote aria-hidden="true"/></span><div><h3 id="people-salarios-title">Remuneração bruta média por cargo</h3><p>Média das rubricas positivas por matrícula.</p></div></div>
            <div className="people-detail-content" id="people-detail-salarios">
                {salarios.length ? <ol className="people-salary-list">{visible(salarios).map((item) => <li key={item.label}><span className="people-salary-role">{item.label}</span>{item.value === null ? <span className="people-salary-unavailable">Sem valor disponível</span> : <><span className="people-salary-track" role="img" aria-label={`${preciseMoney.format(item.value)} em relação à maior média listada`}><i style={{ width: `${Math.max(2, (item.value / salaryMax) * 100)}%` }}/></span><strong>{preciseMoney.format(item.value)}</strong></>}</li>)}</ol> : <p className="empty-chart">Sem médias disponíveis nesta competência.</p>}
                {renderToggle('salarios', salarios)}
            </div>
        </section>
        <p className="people-details-note"><Info aria-hidden="true"/>A lotação e os cargos reproduzem as classificações publicadas nos CSVs. A participação é calculada sobre a soma das lotações informadas na competência.</p>
        <Sheet open={activeList !== null} onOpenChange={(open) => { if (!open) setActiveList(null); }}>
            <SheetContent side="right" className="people-list-sheet">
                <SheetHeader className="people-list-sheet-header"><SheetTitle>{activeTitle}</SheetTitle><SheetDescription>{activeDescription}</SheetDescription></SheetHeader>
                <div className="people-list-sheet-body">
                    {activeList === 'lotacoes' && <div className="people-list-table-wrap"><table className="people-list-table"><thead><tr><th>Setor ou gabinete</th><th>Pessoas</th><th>Participação</th></tr></thead><tbody>{activeItems.map((item) => { const share = allocationTotal > 0 ? ((item.value ?? 0) / allocationTotal) * 100 : 0; return <tr key={item.label}><th scope="row">{item.label}</th><td>{item.value ?? '—'}</td><td>{share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</td></tr>; })}</tbody></table></div>}
                    {activeList === 'cargos' && <div className="people-list-table-wrap"><table className="people-list-table"><thead><tr><th>Cargo ou função</th><th>Pessoas</th></tr></thead><tbody>{activeItems.map((item) => <tr key={item.label}><th scope="row">{item.label}</th><td>{item.value ?? '—'}</td></tr>)}</tbody></table></div>}
                    {activeList === 'salarios' && <div className="people-list-table-wrap"><table className="people-list-table"><thead><tr><th>Cargo ou função</th><th>Média bruta</th></tr></thead><tbody>{activeItems.map((item) => <tr key={item.label}><th scope="row">{item.label}</th><td>{item.value === null ? 'Sem valor disponível' : preciseMoney.format(item.value)}</td></tr>)}</tbody></table></div>}
                </div>
            </SheetContent>
        </Sheet>
    </section>;
}
function Dashboard({ dataset }: {
    dataset: Dataset;
}) {
    const requestedDashboardParams = new URLSearchParams(window.location.search);
    const requestedYear = Number(requestedDashboardParams.get('year'));
    const requestedMonth = Number(requestedDashboardParams.get('month'));
    const [year, setYear] = useState(Number.isInteger(requestedYear) && requestedYear >= 2015 && requestedYear <= 2026 ? requestedYear : 2026);
    const [month, setMonth] = useState(Number.isInteger(requestedMonth) && requestedMonth >= 1 && requestedMonth <= (dataset === 'payroll' ? 13 : 12) ? requestedMonth : 11);
    const [q, setQ] = useState(() => (requestedDashboardParams.get('q') ?? '').slice(0, 120));
    const [cargo, setCargo] = useState(() => (requestedDashboardParams.get('cargo') ?? '').slice(0, 120));
    const [lotacao, setLotacao] = useState(() => (requestedDashboardParams.get('lotacao') ?? '').slice(0, 120));
    const [vinculo, setVinculo] = useState(() => (requestedDashboardParams.get('vinculo') ?? '').slice(0, 120));
    const [movement, setMovement] = useState(() => ['admissions', 'departures'].includes(requestedDashboardParams.get('movement') ?? '') ? requestedDashboardParams.get('movement')! : '');
    const requestedPage = Number(requestedDashboardParams.get('page'));
    const [page, setPage] = useState(Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1);
    const [result, setResult] = useState<QueryResult | null>(null);
    const [peopleTrendMetric, setPeopleTrendMetric] = useState<PeopleTrendMetric>('active');
    const [peopleTrendFocus, setPeopleTrendFocus] = useState<Totals['history'][number] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    useEffect(() => {
        const syncFromAddress = () => {
            const params = new URLSearchParams(window.location.search);
            const nextYear = Number(params.get('year'));
            const nextMonth = Number(params.get('month'));
            const nextPage = Number(params.get('page'));
            setYear(Number.isInteger(nextYear) && nextYear >= 2015 && nextYear <= 2026 ? nextYear : 2026);
            setMonth(Number.isInteger(nextMonth) && nextMonth >= 1 && nextMonth <= (dataset === 'payroll' ? 13 : 12) ? nextMonth : 11);
            setQ((params.get('q') ?? '').slice(0, 120));
            setCargo((params.get('cargo') ?? '').slice(0, 120));
            setLotacao((params.get('lotacao') ?? '').slice(0, 120));
            setVinculo((params.get('vinculo') ?? '').slice(0, 120));
            const nextMovement = params.get('movement');
            setMovement(nextMovement === 'admissions' || nextMovement === 'departures' ? nextMovement : '');
            setPage(Number.isSafeInteger(nextPage) && nextPage > 0 && nextPage <= 100000 ? nextPage : 1);
        };
        window.addEventListener('popstate', syncFromAddress);
        return () => window.removeEventListener('popstate', syncFromAddress);
    }, [dataset]);
    useEffect(() => {
        const url = new URL(window.location.href);
        const values: Record<string, string> = {
            year: year === 2026 ? '' : String(year),
            month: month === 11 ? '' : String(month),
            q,
            cargo,
            lotacao,
            vinculo: dataset === 'servers' ? vinculo : '',
            movement: dataset === 'servers' ? movement : '',
            page: page === 1 ? '' : String(page),
        };
        for (const [key, value] of Object.entries(values)) {
            if (value)
                url.searchParams.set(key, value);
            else
                url.searchParams.delete(key);
        }
        window.history.replaceState(null, '', url);
    }, [dataset, year, month, q, cargo, lotacao, vinculo, movement, page]);
    const params = useMemo(() => new URLSearchParams({ year: String(year), month: String(month), q, cargo, lotacao, vinculo, movement: dataset === 'servers' ? movement : '', page: String(page), pageSize: '20', history: 'true' }), [year, month, q, cargo, lotacao, vinculo, movement, page, dataset]);
    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError('');
        fetch(`/api/${dataset}?${params}`, { signal: controller.signal }).then(async (response) => { if (!response.ok)
            throw new Error(); return response.json(); }).then((data) => setResult(data)).catch((reason) => { if (reason.name !== 'AbortError')
            setError('A consulta está temporariamente indisponível.'); }).finally(() => setLoading(false));
        return () => controller.abort();
    }, [dataset, params]);
    useEffect(() => {
        if (result && page > Math.max(1, result.pages))
            setPage(Math.max(1, result.pages));
    }, [result, page]);
    const totals = result?.totals ?? emptyTotals;
    const topPayrollLotacoes = totals.byLotacao.slice(0, 7);
    const unidentifiedLotacao = totals.byLotacao.find((item) => item.label === 'Lotação não identificada');
    const payrollLotacoes = month === 13 && unidentifiedLotacao && !topPayrollLotacoes.some((item) => item.label === unidentifiedLotacao.label)
        ? [...topPayrollLotacoes, unidentifiedLotacao]
        : topPayrollLotacoes;
    const payrollComposition: Breakdown[] = month === 13
        ? [
            { label: '13º salário (soma das rubricas positivas)', value: totals.bruto },
            { label: 'Redutor constitucional informado', value: totals.redutor },
            { label: 'Descontos legais', value: totals.descontos },
        ]
        : [
            { label: 'Vencimento de referência', value: totals.vencimentos },
            { label: 'Gratificações e pessoais', value: totals.gratificacoes },
            { label: 'Auxílios', value: totals.auxilios },
            { label: 'Férias', value: totals.ferias },
            { label: 'Redutor constitucional informado', value: totals.redutor },
            { label: 'Descontos legais', value: totals.descontos },
        ];
    const title = dataset === 'payroll' ? 'Folha de pagamento' : 'Quem trabalha na Câmara?';
    const activeVinculos = totals.byVinculoAtivos ?? [];
    const compositionTotal = activeVinculos.reduce((sum, item) => sum + (item.value ?? 0), 0);
    const periodLabel = month === 13 ? `13º salário de ${year}` : `${months[month - 1]} de ${year}`;
    const exportParams = new URLSearchParams(params);
    exportParams.delete('page');
    exportParams.delete('pageSize');
    exportParams.delete('history');
    exportParams.set('format', 'csv');
    const setFilter = (fn: (value: string) => void) => (event: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => { fn(event.target.value); setPage(1); };
    const setSelectFilter = (fn: (value: string) => void) => (value: string) => { fn(value === '__all__' ? '' : value); setPage(1); };
    const exportPdf = () => window.print();
    const hasActiveFilters = year !== 2026 || month !== 11 || page !== 1 || Boolean(q || cargo || lotacao || (dataset === 'servers' && (vinculo || movement)));
    const noMatchingRows = result?.status === 'available' && result.total === 0;
    const clearFilters = () => { setYear(2026); setMonth(11); setQ(''); setCargo(''); setLotacao(''); setVinculo(''); setMovement(''); setPage(1); };
    const filterControls = <section id="consulta-filtros" className="filters dashboard-filters" aria-label="Filtros da consulta"><FilterSelect id="reference-year" label="Ano de referência" value={String(year)} onValueChange={setSelectFilter((value) => setYear(Number(value)))} options={Array.from({ length: 12 }, (_, i) => 2026 - i).map((item) => ({ value: String(item), label: String(item) }))}/><FilterSelect id="reference-month" label="Competência" value={String(month)} onValueChange={setSelectFilter((value) => setMonth(Number(value)))} options={[...months.map((name, i) => ({ value: String(i + 1), label: name })), ...(dataset === 'payroll' ? [{ value: '13', label: '13º salário' }] : [])]}/><label className="search-field" htmlFor="staff-search"><span>Nome ou matrícula</span><Input id="staff-search" className="ui-filter-input" maxLength={120} value={q} onChange={setFilter(setQ)} placeholder="Digite para buscar"/></label><FilterSelect id="reference-role" label="Cargo" value={cargo || '__all__'} onValueChange={setSelectFilter(setCargo)} options={[{ value: '__all__', label: 'Todos os cargos' }, ...(result?.options.cargos ?? []).map((item) => ({ value: item, label: item }))]}/><FilterSelect id="reference-department" label="Setor onde trabalha" value={lotacao || '__all__'} onValueChange={setSelectFilter(setLotacao)} options={[{ value: '__all__', label: 'Todos os setores' }, ...(result?.options.lotacoes ?? []).map((item) => ({ value: item, label: item }))]}/>{dataset === 'servers' && <><FilterSelect id="reference-link" label="Tipo de vínculo" value={vinculo || '__all__'} onValueChange={setSelectFilter(setVinculo)} options={[{ value: '__all__', label: 'Todos os vínculos' }, ...(result?.options.vinculos ?? []).map((item) => ({ value: item, label: item }))]}/><FilterSelect id="reference-movement" label="Movimentação" value={movement} placeholder="Todas as pessoas" onValueChange={setSelectFilter(setMovement)} options={[{ value: 'admissions', label: 'Admissões' }, { value: 'departures', label: 'Desligamentos' }]}/></>} {hasActiveFilters && <div className="dashboard-filter-actions"><Button type="button" variant="outline" onClick={clearFilters} aria-label="Limpar filtros da consulta"><RotateCcw aria-hidden="true"/>Limpar filtros</Button></div>}</section>;
    const peopleTrendHistory = totals.history.filter((item) => item.year === year);
    const peopleTrendAvailableHistory = peopleTrendHistory.filter((item) => item.available !== false);
    const peopleTrendMetricLabel = peopleTrendMetric === 'active' ? 'pessoas ativas' : peopleTrendMetric === 'admissions' ? 'admissões' : peopleTrendMetric === 'departures' ? 'desligamentos' : 'remuneração bruta';
    const peopleTrendValue = (item: Totals['history'][number]) => peopleTrendMetric === 'active' ? item.active : peopleTrendMetric === 'admissions' ? item.admissions ?? 0 : peopleTrendMetric === 'departures' ? item.departures ?? 0 : item.gross;
    const peopleTrendFocusKey = peopleTrendFocus ? `${peopleTrendFocus.year}-${peopleTrendFocus.month}` : '';
    const focusedTrendItem = peopleTrendAvailableHistory.find((item) => `${item.year}-${item.month}` === peopleTrendFocusKey) ?? peopleTrendAvailableHistory.find((item) => item.year === year && item.month === month) ?? peopleTrendAvailableHistory[peopleTrendAvailableHistory.length - 1];
    const focusedTrendIndex = focusedTrendItem ? peopleTrendAvailableHistory.findIndex((item) => `${item.year}-${item.month}` === `${focusedTrendItem.year}-${focusedTrendItem.month}`) : -1;
    const previousTrendItem = focusedTrendIndex > 0 ? peopleTrendHistory[focusedTrendIndex - 1] : undefined;
    const trendDelta = focusedTrendItem && previousTrendItem ? peopleTrendValue(focusedTrendItem) - peopleTrendValue(previousTrendItem) : undefined;
    const formattedTrendValue = (value: number) => peopleTrendMetric === 'gross' ? preciseMoney.format(value) : Math.round(value).toLocaleString('pt-BR');
    return <div className={dataset === 'payroll' ? 'payroll-page-shell' : 'dashboard-page-shell'}><div className="ambient" aria-hidden="true"/><BrandNav payroll={dataset === 'payroll'} /><main id="conteudo" className={`dashboard ${dataset === 'payroll' ? 'payroll-dashboard' : 'people-dashboard'}`}><div className="dashboard-heading"><div><a className="back-link" href="/">← Início</a><p className="eyebrow"><span /> {dataset === 'payroll' ? 'DESPESAS COM PESSOAL' : 'PESSOAS E EQUIPE'}</p><h1>{title}</h1><p>{dataset === 'payroll' ? 'Acompanhe quanto foi pago, como a remuneração se distribui e como os valores mudam ao longo do tempo.' : 'Conheça a equipe que faz a Câmara funcionar. Veja a composição do quadro, os movimentos no mês e a evolução ao longo do tempo, com dados públicos e atualizados.'}</p>{dataset === 'servers' && <span className="people-reference"><CalendarDays aria-hidden="true"/>Referência: <strong>{periodLabel}</strong></span>}</div>{dataset === 'payroll' && <img className="payroll-heading-art" src="/assets/camara-line-art.png" alt="" aria-hidden="true" decoding="async"/>}{dataset === 'servers' && <PeopleHeroComposition items={activeVinculos} total={totals.ativos} periodLabel={periodLabel} vinculo={vinculo} onVinculoChange={(value) => { setVinculo(vinculo === value ? '' : value); setPage(1); }}/>}<div className="dashboard-tools"><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" className="dashboard-export-trigger"><Download aria-hidden="true"/>Exportar<ChevronDown aria-hidden="true"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="dashboard-export-menu-content"><DropdownMenuItem onSelect={exportPdf}><Printer aria-hidden="true"/>Baixar relatório em PDF</DropdownMenuItem>{result && <DropdownMenuItem onSelect={() => window.location.assign(`/api/${dataset}?${exportParams}`)}><FileSpreadsheet aria-hidden="true"/>Baixar dados filtrados em CSV</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu></div></div>
    {dataset === 'payroll' && filterControls}
        {error ? <Alert variant="destructive" className="dashboard-alert"><AlertTitle>Fonte indisponível</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : loading && !result ? <div className="dashboard-skeletons" role="status" aria-label="Carregando dados"><Skeleton className="h-28 w-full rounded-xl"/><Skeleton className="h-28 w-full rounded-xl"/><Skeleton className="h-28 w-full rounded-xl"/></div> : result?.status === 'empty' ? <Alert className="dashboard-alert"><AlertTitle>Sem registros na fonte</AlertTitle><AlertDescription>O arquivo deste período não contém linhas. Isso não significa pagamento ou quadro igual a zero.</AlertDescription></Alert> : <>
        {noMatchingRows && <Alert className="dashboard-alert"><AlertTitle>Nenhum resultado para estes filtros</AlertTitle><AlertDescription>Não encontramos registros com a combinação selecionada. Os indicadores foram ocultados para não confundir ausência de resultados com valores iguais a zero. Limpe ou ajuste os filtros para consultar outros dados.</AlertDescription></Alert>}{!noMatchingRows && (dataset === 'payroll' ? <>
<section className="payroll-focus" aria-label="Resumo e evolução da folha">
    <div className="payroll-focus-summary">
        <div className="payroll-focus-period"><CalendarDays aria-hidden="true"/><div><span>COMPETÊNCIA EM FOCO</span><h2>{periodLabel}</h2></div></div>
        <div className="payroll-focus-metrics">
            <article><div className="payroll-metric-heading"><span className="payroll-metric-icon"><Banknote aria-hidden="true"/></span><small><strong>Remuneração</strong> bruta</small></div><strong>{preciseMoney.format(totals.bruto)}</strong><span>Soma das rubricas positivas</span></article>
            <article><div className="payroll-metric-heading"><span className="payroll-metric-icon"><UsersRound aria-hidden="true"/></span><small>Pessoas na folha</small></div><strong>{totals.servidores}</strong><span>Matrículas únicas</span></article>
            <article><div className="payroll-metric-heading"><span className="payroll-metric-icon"><ArrowLeftRight aria-hidden="true"/></span><small>Descontos legais</small></div><strong>{preciseMoney.format(totals.descontos)}</strong><span>Conforme arquivo oficial</span></article>
            <article><div className="payroll-metric-heading"><span className="payroll-metric-icon"><FileText aria-hidden="true"/></span><small><strong>Remuneração</strong> líquida</small></div><strong>{preciseMoney.format(totals.liquido)}</strong><span>Valor líquido publicado</span></article>
        </div>
    </div>
    <section className="payroll-timeline-panel" aria-labelledby="payroll-timeline-title">
        <div className="payroll-panel-heading"><div><h2 id="payroll-timeline-title">Evolução mensal da folha</h2><p>Compare os valores de cada competência em {year}.</p></div><span>{year}</span></div>
        <PayrollMonthlyTimeline items={totals.history} year={year} month={month} onSelect={(item) => { setMonth(item.month); setPage(1); }}/>
    </section>
</section>
<section className="dashboard-grid payroll-breakdown-grid" aria-label="Detalhamento da folha">
    <Panel title="Composição das remunerações" note={month === 13 ? 'O valor do 13º soma as rubricas positivas do arquivo. Redutor e descontos são exibidos separadamente.' : 'Valores por rubrica conforme o arquivo oficial da competência'}><Breakdown items={payrollComposition} currency/></Panel>
    <Panel title="Gasto por setor" note={month === 13 ? result?.lotacaoReference?.latestMonth ? `Lotação cruzada por matrícula com o cadastro funcional de ${result.lotacaoReference.year}, até ${months[result.lotacaoReference.latestMonth - 1]}/${result.lotacaoReference.year}. ${result.lotacaoReference.unmatched} matrículas sem correspondência aparecem como não identificadas.` : `O cadastro funcional de ${year} não contém lotações para cruzamento. Os valores sem correspondência são mantidos como não identificados.` : 'Rubricas positivas associadas à lotação pela matrícula na mesma competência'}><Breakdown items={payrollLotacoes} currency/></Panel>
    <aside className="payroll-about-card" aria-labelledby="payroll-about-title">
        <div className="payroll-about-icon" aria-hidden="true"><Info/></div>
        <h2 id="payroll-about-title">Sobre as rubricas da folha</h2>
        <p>A remuneração é apresentada por rubricas, que identificam vencimentos, gratificações, adicionais e descontos legais publicados na fonte.</p>
        <details className="payroll-detail-disclosure"><summary>Como os valores são calculados</summary><div><p>A remuneração bruta soma vencimento de referência, gratificações, gratificações pessoais, auxílios e férias informados no CSV. Descontos legais e redutor constitucional aparecem em separado, enquanto a remuneração líquida segue o valor publicado pela fonte.</p><p><strong>Média por servidor</strong> é a remuneração bruta total dividida pelo número de matrículas únicas. Linhas repetidas permanecem nos valores da folha, sem aumentar a contagem de pessoas.</p></div></details>
        <details className="payroll-detail-disclosure"><summary>Ver distribuição por vínculo</summary><div><Breakdown items={totals.byVinculo.slice(0, 6)} currency/></div></details>
        <details className="payroll-detail-disclosure"><summary>Ver remuneração por cargo</summary><div><Breakdown items={totals.byCargo.slice(0, 7)} currency/></div></details>
        <div className="payroll-thirteenth-callout"><CalendarDays aria-hidden="true"/><div><strong>13º salário</strong><p>Tem arquivo de dados próprio e não deve ser somado à folha mensal.</p></div></div>
        <Button type="button" variant="outline" className="payroll-thirteenth-link" onClick={() => { setMonth(13); setPage(1); }} disabled={month === 13}><CalendarDays aria-hidden="true"/>{month === 13 ? '13º salário em consulta' : `Acessar 13º salário de ${year}`}</Button>
    </aside>
</section></> : <><section className="people-kpi-grid" aria-label="Movimentação na competência">
<Kpi label="Pessoas ativas" value={String(totals.ativos)} icon={<UsersRound aria-hidden="true"/>}/>
<Kpi label="Vínculos distintos" value={String(totals.byVinculo.length)} icon={<Building2 aria-hidden="true"/>}/>
<Kpi label="Admissões no mês" value={String(totals.admissions)} icon={<CheckCircle2 aria-hidden="true"/>}/>
<Kpi label="Desligamentos no mês" value={String(totals.departures)} icon={<History aria-hidden="true"/>}/>
</section><section className="history-panel core people-history-panel">
<div className="panel-heading people-history-heading">
<div><p className="eyebrow"><span/>EVOLUÇÃO DO QUADRO</p><h2>Evolução do quadro de pessoal</h2><p>Acompanhe pessoas ativas, admissões, desligamentos e remuneração ao longo do tempo.</p></div>
<PeopleTrendControls year={year} metric={peopleTrendMetric} onYearChange={(value) => { setYear(value); setPage(1); setPeopleTrendFocus(null); }} onMetricChange={(value) => { setPeopleTrendMetric(value); setPeopleTrendFocus(null); }}/>
</div>
<div className="people-history-body">
<PeopleTrendChart items={peopleTrendHistory} metric={peopleTrendMetric} onPeriodSelect={(item) => { setPeopleTrendFocus(item); setYear(item.year); setMonth(item.month); setPage(1); }}/>
<aside className="people-insight"><p className="eyebrow"><span/>O QUE OS DADOS MOSTRAM</p><strong>{focusedTrendItem ? formattedTrendValue(peopleTrendValue(focusedTrendItem)) + ' ' + peopleTrendMetricLabel + ' em ' + months[focusedTrendItem.month - 1] + ' de ' + focusedTrendItem.year : 'Competência ' + periodLabel}</strong><p>{trendDelta === undefined ? "Selecione um ponto para comparar competências." : trendDelta === 0 ? 'Sem alteração em relação a ' + months[previousTrendItem!.month - 1] + ' de ' + previousTrendItem!.year + '.' : (trendDelta > 0 ? 'Aumento' : 'Redução') + ' de ' + formattedTrendValue(Math.abs(trendDelta)) + ' em relação a ' + months[previousTrendItem!.month - 1] + ' de ' + previousTrendItem!.year + '.'}</p><a className="people-history-filter" href="#consulta-filtros"><SlidersHorizontal aria-hidden="true"/>Explorar dados completos</a></aside>
</div>
</section><PeopleDetailsDashboard lotacoes={totals.byLotacao} cargos={totals.byCargo} salarios={totals.mediaPorCargo}/>{filterControls}</>)}
    <section id={dataset === 'servers' ? 'consulta-registros' : undefined} className={`records-panel core${loading && result ? ' is-updating' : ''}`} aria-busy={loading}><div className="records-heading"><div><p className="eyebrow"><span /> CONSULTA INDIVIDUAL</p><h2>{dataset === 'payroll' ? 'Remunerações por pessoa' : 'Pessoas cadastradas'}</h2><p>{dataset === 'payroll' ? 'A matrícula é mantida como identificador; CPF não é exibido.' : 'Cadastro funcional público disponível para esta competência.'}</p></div><strong aria-live="polite" aria-atomic="true">{loading && result ? 'Atualizando…' : <>{result?.total ?? 0} {result?.total === 1 ? 'registro' : 'registros'}</>}</strong></div><p className="mobile-scroll-hint"><ArrowLeftRight aria-hidden="true"/>Deslize a tabela para ver as demais colunas.</p><div className="table-wrap"><Table className="payroll-data-table" disableVerticalScroll scrollAreaLabel={dataset === 'payroll' ? 'Tabela de remunerações. Use as teclas de seta para percorrer as colunas.' : 'Tabela de servidores. Use as teclas de seta para percorrer as colunas.'}><TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Cargo</TableHead><TableHead>Setor onde trabalha</TableHead>{dataset === 'payroll' ? <><TableHead className="numeric">Vencimentos</TableHead><TableHead className="numeric">Descontos</TableHead><TableHead className="numeric">Líquido</TableHead></> : <><TableHead>Vínculo</TableHead><TableHead>Admissão</TableHead><TableHead>Tempo de serviço</TableHead></>}</TableRow></TableHeader><TableBody>{(result?.rows ?? []).map((row, index) => <TableRow key={`${row.matricula}-${index}`}><TableCell><strong>{row.nome}</strong><small>Matrícula {row.matricula}</small></TableCell><TableCell>{row.cargo}</TableCell><TableCell>{row.lotacao || 'Lotação não identificada'}</TableCell>{dataset === 'payroll' ? <><TableCell className="numeric">{preciseMoney.format(Number(row.vencimento) + Number(row.gratificacoes) + Number(row.gratificacoesPessoais) + Number(row.auxilios) + Number(row.ferias))}</TableCell><TableCell className="numeric negative">− {preciseMoney.format(Number(row.descontos))}</TableCell><TableCell className="numeric"><strong>{preciseMoney.format(Number(row.liquido))}</strong></TableCell></> : <><TableCell>{row.vinculo}</TableCell><TableCell>{row.admissao || 'Não informada'}</TableCell><TableCell>{serviceTime(row.admissao, year, month)}</TableCell></>}</TableRow>)}{!loading && result?.status === 'available' && result.total === 0 && <TableRow><TableCell colSpan={6} className="dashboard-no-matches"><Search aria-hidden="true"/><strong>Nenhum resultado para estes filtros</strong><span>Revise os termos ou limpe os filtros para consultar novamente.</span><Button type="button" variant="outline" onClick={clearFilters}>Limpar filtros</Button></TableCell></TableRow>}</TableBody></Table></div>{loading && result && <p className="dashboard-query-status" role="status"><span aria-hidden="true"/>Atualizando resultados da consulta…</p>}{result && <Pagination className="pagination"><PaginationContent><PaginationItem><PaginationPrevious text="Anterior" href="#anterior" aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} className={page <= 1 ? 'pointer-events-none opacity-50' : ''} onClick={(event) => { event.preventDefault(); if (page > 1)
            setPage(page - 1); }}/></PaginationItem><li className="page-number">Página <strong>{page}</strong> de {result.pages}</li><PaginationItem><PaginationNext text="Próxima" href="#proxima" aria-disabled={page >= result.pages} tabIndex={page >= result.pages ? -1 : undefined} className={page >= result.pages ? 'pointer-events-none opacity-50' : ''} onClick={(event) => { event.preventDefault(); if (page < result.pages)
            setPage(page + 1); }}/></PaginationItem></PaginationContent></Pagination>}<div className={`source-summary${dataset === 'servers' ? ' source-summary-servers' : ''}`}><aside className="source-line" aria-label="Origem oficial dos dados"><span className="source-line-icon"><Database aria-hidden="true"/></span><div className="source-line-copy"><strong>Dados da fonte oficial</strong><p>Câmara Municipal · {dataset === 'payroll' ? 'Folha de pagamento' : 'Cadastro de servidores'} · competência {periodLabel}</p></div><a href={dataset === 'payroll' ? 'https://transparencia.parauapebas.pa.leg.br/rh/folha-de-pagamento/' : 'https://transparencia.parauapebas.pa.leg.br/rh/servidores/'} target="_blank" rel="noreferrer" aria-label={`Consultar fonte oficial de ${dataset === 'payroll' ? 'folha de pagamento' : 'cadastro de servidores'}, abre em nova aba`}><span>Consultar fonte original</span><ExternalLink aria-hidden="true"/></a></aside><p className="data-limitation"><strong>Como ler estes números:</strong> {dataset === 'payroll' ? 'A remuneração bruta soma vencimento, gratificações, gratificações pessoais, auxílios e férias disponíveis no arquivo. O redutor constitucional e os descontos são exibidos separadamente; pagamentos repetidos permanecem na folha, enquanto a contagem de pessoas usa matrículas únicas.' : 'A contagem considera matrículas únicas no cadastro da competência. Admissões e desligamentos usam as datas informadas no CSV. A lotação é apresentada como consta na fonte. Uma competência sem registros não significa quadro igual a zero.'}</p></div></section>
        </>}
    {dataset === 'servers' && (error || (loading && !result) || result?.status === 'empty') && filterControls}
    </main><footer><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer></div>;
}
function Kpi({ label, value, hint, icon }: {
    label: string;
    value: string;
    hint?: string;
    icon?: React.ReactNode;
}) { return <article className={`kpi core${icon ? ' kpi-with-icon' : ''}`}>{icon && <span className="kpi-icon">{icon}</span>}<small>{label}</small><strong>{value}</strong>{hint && <p>{hint}</p>}</article>; }
function FilterSelect({ id, label, value, onValueChange, options, placeholder }: {
    id: string;
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    options: {
        value: string;
        label: string;
    }[];
    placeholder?: string;
}) { return <div className="ui-filter-field"><label id={`${id}-label`} htmlFor={id}>{label}</label><Select value={value} onValueChange={onValueChange}><SelectTrigger id={id} aria-labelledby={`${id}-label`} className="ui-select-trigger"><SelectValue placeholder={placeholder} /></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectGroup>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectGroup></SelectContent></Select></div>; }
function serviceTime(value: unknown, year: number, month: number) { if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return 'Não informado'; const [startYear, startMonth, startDay] = value.split('-').map(Number); const end = new Date(Date.UTC(year, month, 0)); const start = new Date(Date.UTC(startYear, startMonth - 1, startDay)); if (start > end)
    return 'Ainda não admitido'; let total = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth(); if (end.getUTCDate() < start.getUTCDate())
    total--; const years = Math.floor(Math.max(0, total) / 12); const monthsLeft = Math.max(0, total) % 12; return years ? `${years}a ${monthsLeft}m` : `${monthsLeft} meses`; }
function Panel({ title, note, children }: {
    title: string;
    note: string;
    children: React.ReactNode;
}) { return <article className="chart-panel core"><div className="panel-heading"><div><h2>{title}</h2><p>{note}</p></div></div>{children}</article>; }
function Breakdown({ items, currency = false, nullable = false }: {
    items: Breakdown[];
    currency?: boolean;
    nullable?: boolean;
}) { const data = items.filter((item) => item.value !== null); const max = Math.max(1, ...data.map(item => item.value ?? 0)); if (!items.length)
    return <p className="empty-chart">Sem informação disponível nesta competência.</p>; return <div className="breakdown">{items.map((item, index) => <div className="breakdown-row" key={item.label}><div className="breakdown-label"><span>{item.label}</span><strong>{item.value === null && nullable ? 'Não disponível' : currency ? preciseMoney.format(item.value ?? 0) : item.value}</strong></div><div className="bar-track"><span style={{ width: `${Math.max(2, ((item.value ?? 0) / max) * 100)}%`, '--bar-index': index } as React.CSSProperties}/></div></div>)}</div>; }
function HistoryChart({ items, monthLabels = false, onPeriodSelect }: {
    items: Totals['history'];
    monthLabels?: boolean;
    onPeriodSelect?: (item: Totals['history'][number]) => void;
}) {
    const selected = items.slice(-24);
    const [selectedKey, setSelectedKey] = useState<string | null>(null);
    if (!selected.length)
        return <p className="empty-chart">Não há série histórica disponível até esta competência.</p>;
    const valid = selected.filter((item) => item.available !== false);
    const maxPeople = Math.max(1, ...valid.map((item) => item.active));
    const maxCost = Math.max(1, ...valid.map((item) => item.gross));
    const keyFor = (item: Totals['history'][number]) => `${item.year}-${item.month}`;
    const selectedItem = selected.find((item) => keyFor(item) === selectedKey);
    const describe = (item: Totals['history'][number]) => item.available === false
        ? `${months[item.month - 1]} de ${item.year}: sem registros disponíveis na fonte.`
        : `${months[item.month - 1]} de ${item.year}: ${item.active} pessoas no cadastro e custo bruto de ${preciseMoney.format(item.gross)}.${item.admissions === undefined ? '' : ` ${item.admissions} admissões e ${item.departures} desligamentos.`}`;
    return <div className="history-chart" aria-label="Comparação mensal de quadro de pessoal e custo">
    <div className="history-legend"><span><i /> Pessoas no cadastro</span><span><i /> Custo bruto (escala relativa)</span></div>
    <p className="mobile-scroll-hint"><ArrowLeftRight aria-hidden="true"/>Deslize o gráfico para consultar outras competências.</p>
    <div className="history-bars-viewport" role="region" tabIndex={0} aria-label="Histórico mensal. Use as setas para deslocar o gráfico e Tab para percorrer as competências." onKeyDown={(event) => { if (event.target !== event.currentTarget || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return; event.preventDefault(); event.currentTarget.scrollBy({ left: event.key === 'ArrowRight' ? 180 : -180, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}>
    <div className="history-bars" role="group" aria-label="Selecione uma competência para ver os valores">
        {selected.map((item) => {
            const key = keyFor(item);
            const unavailable = item.available === false;
            const active = selectedKey === key;
            return <button type="button" className={`history-column${unavailable ? ' history-empty' : ''}${active ? ' is-selected' : ''}`} key={key} aria-pressed={active} aria-label={`${describe(item)} ${active ? 'Selecionado. Ative para limpar.' : 'Ative para consultar.'}`} title={describe(item)} onClick={() => { setSelectedKey((current) => current === key ? null : key); if (!active) onPeriodSelect?.(item); }}>
            {unavailable ? <i className="history-no-data">—</i> : <div className="history-pair"><div className="history-bar" style={{ height: `${Math.max(4, item.active / maxPeople * 100)}%` }}/><div className="history-cost-bar" style={{ height: `${Math.max(4, item.gross / maxCost * 100)}%` }}/></div>}
            <small>{monthLabels ? months[item.month - 1].slice(0, 3) : `${String(item.year).slice(2)}/${String(item.month).padStart(2, '0')}`}</small>
            <span>{unavailable ? 'Sem registros' : `${item.active} pessoas · ${money.format(item.gross)}`}</span>
            </button>;
        })}
    </div>
    </div>
    <div className="history-chart-detail" aria-live="polite" aria-atomic="true">
    {selectedItem ? <><div><strong>{months[selectedItem.month - 1]} de {selectedItem.year}</strong><p>{describe(selectedItem)}</p></div><button type="button" onClick={() => setSelectedKey(null)}>Limpar seleção</button></> : <p>Selecione uma competência para consultar pessoas e custo. Períodos sem registros são identificados separadamente.</p>}
    </div>
    <p className="chart-disclaimer">As duas séries usam escalas próprias para comparação. Valores absolutos aparecem ao selecionar uma competência.</p>
    </div>;
}
function PayrollMonthlyTimeline({ items, year, month, onSelect }: {
    items: Totals['history'];
    year: number;
    month: number;
    onSelect: (item: Totals['history'][number]) => void;
}) {
    const yearItems = items.filter((item) => item.year === year && item.month >= 1 && item.month <= 12).sort((a, b) => a.month - b.month);
    const availableItems = yearItems.filter((item) => item.available !== false);
    const maxGross = Math.max(1, ...availableItems.map((item) => item.gross));
    const selected = yearItems.find((item) => item.month === month && item.available !== false);
    if (!yearItems.length)
        return <div className="payroll-timeline-empty">Não há série mensal disponível para {year}.</div>;
    return <div className="payroll-timeline" aria-label={`Folha mensal de ${year}`}>
        <div className="payroll-timeline-legend"><span><i aria-hidden="true"/>Remuneração bruta</span><small>Selecione um mês para consultar</small></div>
        <div className="payroll-timeline-months" role="group" aria-label={`Selecione uma competência de ${year}`}>
            {yearItems.map((item) => {
                const unavailable = item.available === false;
                const active = item.month === month && !unavailable;
                const amountLabel = unavailable ? 'sem registros disponíveis' : preciseMoney.format(item.gross);
                const height = unavailable ? 0 : Math.max(5, item.gross / maxGross * 100);
                return <button type="button" key={`${item.year}-${item.month}`} className={`payroll-timeline-month${active ? ' is-selected' : ''}${unavailable ? ' is-unavailable' : ''}`} aria-pressed={active} aria-label={`${months[item.month - 1]} de ${year}: ${amountLabel}; ${item.active} pessoas cadastradas. Selecione para consultar esta competência.`} title={`${months[item.month - 1]} de ${year} · ${amountLabel}`} onClick={() => { if (!unavailable) onSelect(item); }} disabled={unavailable}>
                    <span className="payroll-timeline-value">{unavailable ? '—' : compactMoney.format(item.gross)}</span>
                    <span className="payroll-timeline-track" aria-hidden="true"><i style={{ height: `${height}%` }}/></span>
                    <span className="payroll-timeline-label">{months[item.month - 1].slice(0, 3)}</span>
                </button>;
            })}
        </div>
        <div className="payroll-timeline-selection" aria-live="polite" aria-atomic="true">
            {selected ? <><strong>{months[selected.month - 1]} de {selected.year}</strong><span>{preciseMoney.format(selected.gross)} em remuneração bruta · {selected.active} pessoas cadastradas</span></> : <span>Selecione um mês com registros para consultar os valores.</span>}
        </div>
        <p className="payroll-timeline-note"><Info aria-hidden="true"/>O 13º salário tem arquivo próprio e é consultado separadamente.</p>
    </div>;
}
export { Dashboard };
