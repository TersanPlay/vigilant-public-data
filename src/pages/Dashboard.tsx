import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, ArrowLeftRight, Banknote, BookOpenText, Building2, CalendarDays, CheckCircle2, Database, ExternalLink, FileText, Info, Landmark, Mail, MessageSquareText, Newspaper, Scale, UsersRound, Vote, History, ClipboardList, Search, X, RotateCcw, Download, FileSpreadsheet, Printer, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { LinkCard } from '@/components/ui/link-card';
import { DateRangePicker } from '@/components/ui/date-picker';
import { MonthlyBarChart, type MonthlyBarChartItem } from '@/components/ui/monthly-bar-chart';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { DateRange } from 'react-day-picker';
type Dataset = 'payroll' | 'servers';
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
};
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const preciseMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const compactMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const emptyTotals: Totals = { bruto: 0, descontos: 0, liquido: 0, servidores: 0, mediaBruta: 0, vencimentos: 0, gratificacoes: 0, auxilios: 0, ferias: 0, redutor: 0, byLotacao: [], byCargo: [], byVinculo: [], ativos: 0, custoBruto: 0, admissions: 0, departures: 0, history: [], mediaPorCargo: [] };
function BrandNav() {
    return <header className="site-header"><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a></nav></header>;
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
    const requestedPage = Number(requestedDashboardParams.get('page'));
    const [page, setPage] = useState(Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1);
    const [result, setResult] = useState<QueryResult | null>(null);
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
            page: page === 1 ? '' : String(page),
        };
        for (const [key, value] of Object.entries(values)) {
            if (value)
                url.searchParams.set(key, value);
            else
                url.searchParams.delete(key);
        }
        window.history.replaceState(null, '', url);
    }, [dataset, year, month, q, cargo, lotacao, vinculo, page]);
    const params = useMemo(() => new URLSearchParams({ year: String(year), month: String(month), q, cargo, lotacao, vinculo, page: String(page), pageSize: '20', history: 'true' }), [year, month, q, cargo, lotacao, vinculo, page, dataset]);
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
    const title = dataset === 'payroll' ? 'Folha de pagamento' : 'Quem trabalha na Câmara?';
    const periodLabel = month === 13 ? `13º salário de ${year}` : `${months[month - 1]} de ${year}`;
    const exportParams = new URLSearchParams(params);
    exportParams.delete('page');
    exportParams.delete('pageSize');
    exportParams.delete('history');
    exportParams.set('format', 'csv');
    const setFilter = (fn: (value: string) => void) => (event: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => { fn(event.target.value); setPage(1); };
    const setSelectFilter = (fn: (value: string) => void) => (value: string) => { fn(value === '__all__' ? '' : value); setPage(1); };
    const exportPdf = () => window.print();
    const hasActiveFilters = year !== 2026 || month !== 11 || page !== 1 || Boolean(q || cargo || lotacao || (dataset === 'servers' && vinculo));
    const noMatchingRows = result?.status === 'available' && result.total === 0;
    const clearFilters = () => { setYear(2026); setMonth(11); setQ(''); setCargo(''); setLotacao(''); setVinculo(''); setPage(1); };
    const filterControls = <section id="consulta-filtros" className="filters dashboard-filters" aria-label="Filtros da consulta"><FilterSelect id="reference-year" label="Ano de referência" value={String(year)} onValueChange={setSelectFilter((value) => setYear(Number(value)))} options={Array.from({ length: 12 }, (_, i) => 2026 - i).map((item) => ({ value: String(item), label: String(item) }))}/><FilterSelect id="reference-month" label="Competência" value={String(month)} onValueChange={setSelectFilter((value) => setMonth(Number(value)))} options={[...months.map((name, i) => ({ value: String(i + 1), label: name })), ...(dataset === 'payroll' ? [{ value: '13', label: '13º salário' }] : [])]}/><label className="search-field" htmlFor="staff-search"><span>Nome ou matrícula</span><Input id="staff-search" className="ui-filter-input" maxLength={120} value={q} onChange={setFilter(setQ)} placeholder="Digite para buscar"/></label><FilterSelect id="reference-role" label="Cargo" value={cargo || '__all__'} onValueChange={setSelectFilter(setCargo)} options={[{ value: '__all__', label: 'Todos os cargos' }, ...(result?.options.cargos ?? []).map((item) => ({ value: item, label: item }))]}/><FilterSelect id="reference-department" label="Setor onde trabalha" value={lotacao || '__all__'} onValueChange={setSelectFilter(setLotacao)} options={[{ value: '__all__', label: 'Todos os setores' }, ...(result?.options.lotacoes ?? []).map((item) => ({ value: item, label: item }))]}/>{dataset === 'servers' && <FilterSelect id="reference-link" label="Tipo de vínculo" value={vinculo || '__all__'} onValueChange={setSelectFilter(setVinculo)} options={[{ value: '__all__', label: 'Todos os vínculos' }, ...(result?.options.vinculos ?? []).map((item) => ({ value: item, label: item }))]}/>}{hasActiveFilters && <div className="dashboard-filter-actions"><Button type="button" variant="outline" onClick={clearFilters} aria-label="Limpar filtros da consulta"><RotateCcw aria-hidden="true"/>Limpar filtros</Button></div>}</section>;
    const competenceNote = <div className="competence-note"><span className="status-dot"/> <strong>Competência consultada:</strong> {periodLabel}. {month === 13 ? 'O 13º é exibido em arquivo separado.' : 'Os dados de pessoal e folha são cruzados somente neste mesmo mês e ano.'}</div>;
    return <><div className="ambient" aria-hidden="true"/><BrandNav /><main id="conteudo" className={`dashboard ${dataset === 'payroll' ? 'payroll-dashboard' : 'people-dashboard'}`}><div className="dashboard-heading"><div><a className="back-link" href="/">← Início</a><p className="eyebrow"><span /> {dataset === 'payroll' ? 'DESPESAS COM PESSOAL' : 'COMPOSIÇÃO DO QUADRO'}</p><h1>{title}</h1><p>{dataset === 'payroll' ? 'Acompanhe quanto foi pago, como a remuneração se distribui e como os valores mudam ao longo do tempo.' : 'Entenda como a equipe está distribuída entre cargos, vínculos, gabinetes e setores da Câmara.'}</p></div><div className="dashboard-tools">{dataset === 'servers' && <a className="dashboard-filter-jump" href="#consulta-filtros"><SlidersHorizontal aria-hidden="true"/>Ir para filtros</a>}<Button variant="secondary" className="dashboard-action" onClick={exportPdf}>Baixar PDF</Button>{result && <Button asChild className="dashboard-download"><a href={`/api/${dataset}?${exportParams}`}><span>↓</span> Baixar dados filtrados (CSV)</a></Button>}<DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" className="dashboard-export-trigger"><Download aria-hidden="true"/>Exportar<ChevronDown aria-hidden="true"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="dashboard-export-menu-content"><DropdownMenuItem onSelect={exportPdf}><Printer aria-hidden="true"/>Baixar relatório em PDF</DropdownMenuItem>{result && <DropdownMenuItem onSelect={() => window.location.assign(`/api/${dataset}?${exportParams}`)}><FileSpreadsheet aria-hidden="true"/>Baixar dados filtrados em CSV</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu></div></div>
    {dataset === 'payroll' && filterControls}
    {dataset === 'payroll' && competenceNote}
        {error ? <Alert variant="destructive" className="dashboard-alert"><AlertTitle>Fonte indisponível</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : loading && !result ? <div className="dashboard-skeletons" role="status" aria-label="Carregando dados"><Skeleton className="h-28 w-full rounded-xl"/><Skeleton className="h-28 w-full rounded-xl"/><Skeleton className="h-28 w-full rounded-xl"/></div> : result?.status === 'empty' ? <Alert className="dashboard-alert"><AlertTitle>Sem registros na fonte</AlertTitle><AlertDescription>O arquivo deste período não contém linhas. Isso não significa pagamento ou quadro igual a zero.</AlertDescription></Alert> : <>
        {noMatchingRows && <Alert className="dashboard-alert"><AlertTitle>Nenhum resultado para estes filtros</AlertTitle><AlertDescription>Não encontramos registros com a combinação selecionada. Os indicadores foram ocultados para não confundir ausência de resultados com valores iguais a zero. Limpe ou ajuste os filtros para consultar outros dados.</AlertDescription></Alert>}{!noMatchingRows && (dataset === 'payroll' ? <><section className="kpi-grid"><Kpi label="Remuneração bruta informada" value={preciseMoney.format(totals.bruto)} hint="Soma das rubricas positivas no CSV"/><Kpi label="Pessoas na folha" value={String(totals.servidores)} hint="Matrículas únicas nesta competência"/><Kpi label="Descontos legais" value={preciseMoney.format(totals.descontos)} hint="Conforme arquivo oficial"/><Kpi label="Remuneração líquida" value={preciseMoney.format(totals.liquido)} hint={`Média bruta por matrícula: ${preciseMoney.format(totals.mediaBruta)}`}/></section><section className="dashboard-grid"><Panel title="Composição das remunerações" note="Valores somados do arquivo da competência"><Breakdown items={[{ label: 'Vencimento de referência', value: totals.vencimentos }, { label: 'Gratificações e pessoais', value: totals.gratificacoes }, { label: 'Auxílios', value: totals.auxilios }, { label: 'Férias', value: totals.ferias }, { label: 'Redutor constitucional informado', value: totals.redutor }, { label: 'Descontos legais', value: totals.descontos }]} currency/></Panel><Panel title="Gasto por setor" note="Rubricas positivas; lotação associada pela matrícula no mesmo período"><Breakdown items={totals.byLotacao.slice(0, 7)} currency/></Panel><Panel title="Por tipo de vínculo" note="Vínculo do cadastro na mesma competência"><Breakdown items={totals.byVinculo.slice(0, 6)} currency/></Panel><Panel title="Remuneração por cargo" note="Soma bruta das rubricas positivas por cargo"><Breakdown items={totals.byCargo.slice(0, 7)} currency/></Panel></section><section className="calculation-citation core" aria-labelledby="calculation-title"><div className="citation-mark" aria-hidden="true">“</div><div><p className="eyebrow"><span /> COMO OS VALORES SÃO CALCULADOS</p><h2 id="calculation-title">Uma conta transparente, rubrica por rubrica.</h2><blockquote>“A remuneração bruta apresentada soma vencimento de referência, gratificações, gratificações pessoais, auxílios e férias informados no CSV. Descontos legais e redutor constitucional aparecem em separado; a remuneração líquida é o valor publicado pela fonte oficial.”</blockquote><p className="citation-footnote"><strong>Média por servidor:</strong> remuneração bruta total dividida pelo número de matrículas únicas na competência. Linhas de pagamento repetidas são preservadas nos valores da folha, mas não aumentam a contagem de pessoas.</p><small>Fonte: arquivo oficial da folha da Câmara Municipal · competência {periodLabel}. O 13º usa arquivo próprio.</small></div></section><section className="history-panel core"><div className="panel-heading"><div><h2>Folha e quadro ao longo do ano</h2><p>Comparação mês a mês de {year}. O 13º permanece em período separado.</p></div></div><HistoryChart items={totals.history}/></section></> : <><section className="kpi-grid"><Kpi label="Pessoas ativas no cadastro" value={String(totals.ativos)} hint="Matrículas distintas, considerando a data de desligamento"/><Kpi label="Vínculos distintos" value={String(totals.byVinculo.length)} hint="Categorias presentes na fonte"/><Kpi label="Admissões no mês" value={String(totals.admissions)} hint="Data de admissão registrada"/><Kpi label="Desligamentos no mês" value={String(totals.departures)} hint="Data de desligamento registrada"/></section><section className="dashboard-grid"><Panel title="Pessoas por tipo de vínculo" note="Contagem de matrículas distintas no cadastro"><Breakdown items={totals.byVinculo}/></Panel><Panel title="Distribuição por setor e gabinete" note="A lotação é apresentada como consta no CSV"><Breakdown items={totals.byLotacao.slice(0, 8)}/></Panel><Panel title="Cargos e funções" note="Quantidade de pessoas registradas por cargo"><Breakdown items={totals.byCargo.slice(0, 8)}/></Panel><Panel title="Média bruta por cargo" note="Média das rubricas positivas, cruzada por matrícula na mesma competência"><Breakdown items={totals.mediaPorCargo.slice(0, 8)} currency nullable/></Panel></section><section className="history-panel core"><div className="panel-heading"><div><h2>Quadro e custo ao longo do tempo</h2><p>Comparação mensal até {periodLabel}; cada custo usa a folha e o cadastro da mesma competência.</p></div></div><HistoryChart items={totals.history}/></section>{filterControls}{competenceNote}</>)}
        <section className={`records-panel core${loading && result ? ' is-updating' : ''}`} aria-busy={loading}><div className="records-heading"><div><p className="eyebrow"><span /> CONSULTA INDIVIDUAL</p><h2>{dataset === 'payroll' ? 'Remunerações por pessoa' : 'Pessoas cadastradas'}</h2><p>{dataset === 'payroll' ? 'A matrícula é mantida como identificador; CPF não é exibido.' : 'Cadastro funcional público disponível para esta competência.'}</p></div><strong aria-live="polite" aria-atomic="true">{loading && result ? 'Atualizando…' : <>{result?.total ?? 0} {result?.total === 1 ? 'registro' : 'registros'}</>}</strong></div><p className="mobile-scroll-hint"><ArrowLeftRight aria-hidden="true"/>Deslize a tabela para ver as demais colunas.</p><div className="table-wrap"><Table className="payroll-data-table" scrollAreaLabel={dataset === 'payroll' ? 'Tabela de remunerações. Use as teclas de seta para percorrer as colunas.' : 'Tabela de servidores. Use as teclas de seta para percorrer as colunas.'}><TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Cargo</TableHead><TableHead>Setor onde trabalha</TableHead>{dataset === 'payroll' ? <><TableHead className="numeric">Vencimentos</TableHead><TableHead className="numeric">Descontos</TableHead><TableHead className="numeric">Líquido</TableHead></> : <><TableHead>Vínculo</TableHead><TableHead>Função</TableHead><TableHead>Admissão</TableHead><TableHead>Tempo de serviço</TableHead></>}</TableRow></TableHeader><TableBody>{(result?.rows ?? []).map((row, index) => <TableRow key={`${row.matricula}-${index}`}><TableCell><strong>{row.nome}</strong><small>Matrícula {row.matricula}</small></TableCell><TableCell>{row.cargo}</TableCell><TableCell>{row.lotacao || 'Lotação não identificada'}</TableCell>{dataset === 'payroll' ? <><TableCell className="numeric">{preciseMoney.format(Number(row.vencimento) + Number(row.gratificacoes) + Number(row.gratificacoesPessoais) + Number(row.auxilios) + Number(row.ferias))}</TableCell><TableCell className="numeric negative">− {preciseMoney.format(Number(row.descontos))}</TableCell><TableCell className="numeric"><strong>{preciseMoney.format(Number(row.liquido))}</strong></TableCell></> : <><TableCell>{row.vinculo}</TableCell><TableCell>{row.funcao || 'Não informada'}</TableCell><TableCell>{row.admissao || 'Não informada'}</TableCell><TableCell>{serviceTime(row.admissao, year, month)}</TableCell></>}</TableRow>)}{!loading && result?.status === 'available' && result.total === 0 && <TableRow><TableCell colSpan={dataset === 'payroll' ? 6 : 7} className="dashboard-no-matches"><Search aria-hidden="true"/><strong>Nenhum resultado para estes filtros</strong><span>Revise os termos ou limpe os filtros para consultar novamente.</span><Button type="button" variant="outline" onClick={clearFilters}>Limpar filtros</Button></TableCell></TableRow>}</TableBody></Table></div>{loading && result && <p className="dashboard-query-status" role="status"><span aria-hidden="true"/>Atualizando resultados da consulta…</p>}{result && <Pagination className="pagination"><PaginationContent><PaginationItem><PaginationPrevious text="Anterior" href="#anterior" aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} className={page <= 1 ? 'pointer-events-none opacity-50' : ''} onClick={(event) => { event.preventDefault(); if (page > 1)
            setPage(page - 1); }}/></PaginationItem><li className="page-number">Página <strong>{page}</strong> de {result.pages}</li><PaginationItem><PaginationNext text="Próxima" href="#proxima" aria-disabled={page >= result.pages} tabIndex={page >= result.pages ? -1 : undefined} className={page >= result.pages ? 'pointer-events-none opacity-50' : ''} onClick={(event) => { event.preventDefault(); if (page < result.pages)
            setPage(page + 1); }}/></PaginationItem></PaginationContent></Pagination>}<aside className="source-line" aria-label="Origem oficial dos dados"><span className="source-line-icon"><Database aria-hidden="true"/></span><div className="source-line-copy"><strong>Dados da fonte oficial</strong><p>Câmara Municipal · {dataset === 'payroll' ? 'Folha de pagamento' : 'Cadastro de servidores'} · competência {periodLabel}</p></div><a href={dataset === 'payroll' ? 'https://transparencia.parauapebas.pa.leg.br/rh/folha-de-pagamento/' : 'https://transparencia.parauapebas.pa.leg.br/rh/servidores/'} target="_blank" rel="noreferrer" aria-label={`Consultar fonte oficial de ${dataset === 'payroll' ? 'folha de pagamento' : 'cadastro de servidores'}, abre em nova aba`}><span>Consultar fonte original</span><ExternalLink aria-hidden="true"/></a></aside><p className="data-limitation"><strong>Como ler estes números:</strong> {dataset === 'payroll' ? 'A remuneração bruta soma vencimento, gratificações, gratificações pessoais, auxílios e férias disponíveis no arquivo. O redutor constitucional e os descontos são exibidos separadamente; pagamentos repetidos permanecem na folha, enquanto a contagem de pessoas usa matrículas únicas.' : 'A contagem considera matrículas únicas no cadastro da competência. Admissões e desligamentos usam as datas informadas no CSV. A lotação é apresentada como consta na fonte. Uma competência sem registros não significa quadro igual a zero.'}</p></section>
        </>}
    {dataset === 'servers' && (error || (loading && !result) || result?.status === 'empty') && <>{filterControls}{competenceNote}</>}
    </main><footer><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer></>;
}
function Kpi({ label, value, hint, icon }: {
    label: string;
    value: string;
    hint: string;
    icon?: React.ReactNode;
}) { return <article className="kpi core">{icon && <span className="kpi-icon">{icon}</span>}<small>{label}</small><strong>{value}</strong><p>{hint}</p></article>; }
function FilterSelect({ id, label, value, onValueChange, options }: {
    id: string;
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    options: {
        value: string;
        label: string;
    }[];
}) { return <div className="ui-filter-field"><label id={`${id}-label`} htmlFor={id}>{label}</label><Select value={value} onValueChange={onValueChange}><SelectTrigger id={id} aria-labelledby={`${id}-label`} className="ui-select-trigger"><SelectValue /></SelectTrigger><SelectContent position="popper" className="ui-select-content"><SelectGroup>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectGroup></SelectContent></Select></div>; }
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
function HistoryChart({ items }: {
    items: Totals['history'];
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
            return <button type="button" className={`history-column${unavailable ? ' history-empty' : ''}${active ? ' is-selected' : ''}`} key={key} aria-pressed={active} aria-label={`${describe(item)} ${active ? 'Selecionado. Ative para limpar.' : 'Ative para consultar.'}`} title={describe(item)} onClick={() => setSelectedKey((current) => current === key ? null : key)}>
            {unavailable ? <i className="history-no-data">—</i> : <div className="history-pair"><div className="history-bar" style={{ height: `${Math.max(4, item.active / maxPeople * 100)}%` }}/><div className="history-cost-bar" style={{ height: `${Math.max(4, item.gross / maxCost * 100)}%` }}/></div>}
            <small>{String(item.year).slice(2)}/{String(item.month).padStart(2, '0')}</small>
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
export { Dashboard };
