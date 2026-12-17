import { ArrowLeft, ArrowUpRight, Building2, FileSearch, Landmark, Megaphone, Scale, Wallet, ArrowRight } from 'lucide-react'

const officialLoaList = 'https://transparencia.parauapebas.pa.leg.br/transparencia/loa/'
const detailedBudget = 'https://sapl.parauapebas.pa.leg.br/media/sapl/public/anexonormajuridica/2026/607/demonstrativos_da_despesa_por_unidade_orcamentaria_-_orcamento_fiscal.pdf'
const officialBudgetPortal = 'https://transparencia.parauapebas.pa.leg.br/'
const allocations = [
  { code: '1.001', name: 'Infraestrutura da sede e anexos', action: 'Manutenção e adequação da infraestrutura da sede e anexos da CMP', amount: 2500000, icon: Building2, category: 'Estrutura' },
  { code: '2.001', name: 'Instituto Legislativo', action: 'Atuação do Instituto Legislativo da CMP para políticas públicas legislativas', amount: 2249894, icon: Landmark, category: 'Programa' },
  { code: '2.002', name: 'Ações legislativas', action: 'Manutenção das ações legislativas', amount: 71088506, icon: Scale, category: 'Atividade' },
  { code: '2.006', name: 'Comunicação institucional', action: 'Comunicação institucional e campanhas educacionais do Poder Legislativo', amount: 1300000, icon: Megaphone, category: 'Atividade' },
]

const total = allocations.reduce((sum, item) => sum + item.amount, 0)
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 })

function OfficialLink({ href, children }: { href: string; children: string }) {
  return <a className="budget-source-link" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight aria-hidden="true" /></a>
}

function compactMillions(value: number) {
  return `${(value / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`
}

export function QddGuidePage() {
  return <>
    <header className="site-header"><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a></nav></header>
    <main id="conteudo" className="budget-guide qdd-guide page-shell">
      <a className="budget-back" href="/"><ArrowLeft aria-hidden="true"/>Voltar aos serviços</a>

      <section className="qdd-dashboard-hero" aria-labelledby="qdd-title">
        <div>
          <p className="eyebrow"><span/> ORÇAMENTO DA CÂMARA MUNICIPAL</p>
          <h1 id="qdd-title">Quanto está previsto para as atividades da Câmara?</h1>
          <p className="budget-lede">Veja a distribuição da LOA 2026 por ação orçamentária. Os valores são previsões autorizadas para a Câmara Municipal de Parauapebas.</p>
          <span className="qdd-year-badge">Exercício 2026</span>
        </div>
        <article className="qdd-total-card">
          <span className="budget-card-icon"><Wallet aria-hidden="true"/></span>
          <p>Previsão total para a Câmara</p>
          <strong>{money.format(total)}</strong>
          <small>Unidade orçamentária 0101 · Câmara Municipal</small>
        </article>
      </section>

      <section className="qdd-allocation-section" aria-labelledby="qdd-allocation-title">
        <div className="budget-section-heading"><div><p className="eyebrow"><span/> DISTRIBUIÇÃO PUBLICADA</p><h2 id="qdd-allocation-title">Como o orçamento foi dividido</h2></div><p>O demonstrativo organiza o valor por ação, como infraestrutura, Instituto Legislativo, ações legislativas e comunicação.</p></div>
        <div className="qdd-allocation-list">
          {allocations.map((item) => {
            const Icon = item.icon
            const share = (item.amount / total) * 100
            return <article className="qdd-allocation-card" key={item.code}>
              <div className="qdd-allocation-card-heading"><span className="budget-card-icon"><Icon aria-hidden="true"/></span><div><span className="qdd-allocation-category">{item.category} · Ação {item.code}</span><h3>{item.name}</h3></div><strong className="qdd-allocation-amount">{money.format(item.amount)}</strong></div>
              <p>{item.action}</p>
              <div className="qdd-allocation-bar" role="img" aria-label={`${share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do total da Câmara`}><span style={{ width: `${Math.max(share, 2)}%` }} /></div>
              <small>{share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do total previsto</small>
            </article>
          })}
        </div>
      </section>

      <section className="qdd-granularity-note" aria-labelledby="qdd-granularity-title">
        <span className="budget-explainer-icon"><FileSearch aria-hidden="true"/></span>
        <div><p className="eyebrow">IMPORTANTE SOBRE O DETALHAMENTO</p><h2 id="qdd-granularity-title">A LOA não informa uma verba separada para cada vereador</h2><p>O documento publicado agrupa os recursos da Câmara por unidade orçamentária e ação. Ele não apresenta uma cota individual para cada gabinete nem divide a ação “Manutenção das ações legislativas” entre departamentos. Por isso, não distribuímos esse valor por vereador. Para identificar despesas de um setor ou gabinete específico, é preciso consultar a execução orçamentária com essa identificação, quando disponível.</p></div>
      </section>

      <section className="qdd-reading-note" aria-label="Como interpretar os valores"><strong>Previsão não é gasto realizado.</strong><span>Os valores acima mostram o que foi previsto na LOA. Empenhos, liquidações e pagamentos mostram a execução ao longo do ano e podem mudar com créditos e remanejamentos.</span><a className="qdd-execution-cta" href="/execucao-orcamentaria-camara">Acompanhar a execução do orçamento <ArrowRight aria-hidden="true"/></a></section>

      <section className="qdd-source-panel" aria-label="Fontes oficiais"><span className="budget-sources-icon"><FileSearch aria-hidden="true"/></span><div><h2>Consulte os documentos oficiais</h2><p>Confira a lista da LOA e o demonstrativo de projetos e atividades usado nesta distribuição.</p></div><div className="budget-source-actions"><OfficialLink href={officialLoaList}>Lista oficial da LOA 2026</OfficialLink><OfficialLink href={detailedBudget}>Demonstrativo detalhado</OfficialLink><OfficialLink href={officialBudgetPortal}>Portal da Transparência</OfficialLink></div></section>
    </main>
    <footer className="budget-footer"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer>
  </>
}
