import { ArrowLeft, ArrowUpRight, BookOpenText, CalendarDays, Check, CircleHelp, FileText, Landmark, Scale } from 'lucide-react'

const budgetSource = 'https://sapl.parauapebas.pa.leg.br/media/sapl/public/documentoacessorio/2025/56433/anexos_consolidados_-_ploa_emenda_2026__semurb__emendas__e_fms.pdf'
const amendmentSource = 'https://sapl.parauapebas.pa.leg.br/media/sapl/public/documentoacessorio/2025/53131/emenda_105-25_-_loa_2026_-_mesa_diretora_-_ass.pdf'
const pcaSource = 'https://transparencia.parauapebas.pa.leg.br/licitacoes-contratos/plano-de-contratacao/'
const ppaSource = 'https://sapl.parauapebas.pa.leg.br/media/sapl/public/normajuridica/2026/4742/republicada_-_lei_no_5.632-2026_-plano_plurianual_2026-2029-_ppa.pdf'
const ldoSource = 'https://sapl.parauapebas.pa.leg.br/norma/4617'

function SourceLink({ href, children }: { href: string; children: string }) {
  return <a className="budget-source-link" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight aria-hidden="true" /></a>
}

export function BudgetGuidePage() {
  return <>
    <header className="site-header"><nav className="nav shell" aria-label="Navegação principal"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Transparência pública</small></span></a></nav></header>
    <main id="conteudo" className="budget-guide page-shell">
      <a className="budget-back" href="/"><ArrowLeft aria-hidden="true"/>Voltar aos serviços</a>
      <section className="budget-hero" aria-labelledby="budget-title">
        <div className="budget-hero-copy">
          <p className="eyebrow"><span/> GUIA DO ORÇAMENTO PÚBLICO</p>
          <h1 id="budget-title">Planejamento e orçamento <em>público</em></h1>
          <p className="budget-lede">Entenda os documentos que mostram como os recursos públicos são planejados, distribuídos e acompanhados em Parauapebas.</p>
        </div>
        <aside className="budget-question" aria-label="Resposta rápida">
          <span className="budget-question-icon"><CircleHelp aria-hidden="true"/></span>
          <p>Onde encontro quanto cada setor pode gastar?</p>
          <strong>LOA <span>+</span> QDD</strong>
          <small>A LOA autoriza o orçamento anual. O QDD detalha essa distribuição.</small>
        </aside>
      </section>

      <section className="budget-documents" aria-labelledby="budget-documents-title">
        <div className="budget-section-heading"><div><p className="eyebrow"><span/> DOCUMENTOS PRINCIPAIS</p><h2 id="budget-documents-title">Do planejamento ao detalhe</h2></div><p>Cada documento responde a uma pergunta diferente sobre o orçamento.</p></div>
        <div className="budget-primary-grid">
          <article className="budget-document-card budget-document-featured">
            <div className="budget-card-icon"><Landmark aria-hidden="true"/></div><p className="budget-kicker">ORÇAMENTO ANUAL</p>
            <h3>LOA</h3><p className="budget-card-subtitle">Lei Orçamentária Anual</p>
            <p>Define a previsão de receitas e autoriza as despesas do Município para um ano. É aprovada pela Câmara e serve como referência para acompanhar a execução do orçamento.</p>
            <div className="budget-example"><span>Dotação da Câmara Municipal · LOA 2026</span><strong>R$ 77.138.400,00</strong><small>Valor fixado no orçamento municipal de 2026. Representa autorização orçamentária e não comprova quanto foi efetivamente gasto.</small></div>
            <SourceLink href={budgetSource}>Consultar orçamento municipal de 2026</SourceLink>
          </article>
          <article className="budget-document-card">
            <div className="budget-card-icon"><Scale aria-hidden="true"/></div><p className="budget-kicker">DISTRIBUIÇÃO DETALHADA</p>
            <h3>QDD</h3><p className="budget-card-subtitle">Quadro de Detalhamento da Despesa</p>
            <p>Mostra como as dotações autorizadas são distribuídas entre unidades, programas, ações e categorias de despesa. Ajuda a localizar a previsão de recursos de cada área.</p>
            <div className="budget-example budget-remap-example"><span>Emenda 105/2025 · Orçamento de 2026</span><strong>R$ 162.500,00</strong><small>A Câmara transferiu essa previsão de uma categoria de despesa para outra. A emenda não aumentou o total do orçamento.</small>
              <div className="budget-remap" aria-label="Origem e destino do remanejamento">
                <div><span>O valor saiu de</span><strong>Material de consumo</strong><small>Antes: R$ 2.500.000,00<br/>Depois: R$ 2.337.500,00</small></div>
                <div><span>O valor foi para</span><strong>Passagens e locomoção</strong><small>Antes: R$ 400.000,00<br/>A emenda informa R$ 562.000,00 como valor final.</small></div>
              </div>
              <p className="budget-document-note"><strong>Uma diferença no documento</strong> A soma de R$ 400.000,00 + R$ 162.500,00 resulta em R$ 562.500,00, mas a tabela da emenda informa R$ 562.000,00. A página destaca essa divergência para que você possa conferir no arquivo oficial.</p>
            </div>
            <SourceLink href={amendmentSource}>Consultar Emenda 105/2025</SourceLink>
          </article>
        </div>
      </section>

      <section className="budget-support" aria-labelledby="budget-support-title">
        <div><p className="eyebrow"><span/> OUTROS INSTRUMENTOS</p><h2 id="budget-support-title">O ciclo do orçamento</h2><p className="budget-support-lede">A LOA faz parte de um planejamento que começa antes e pode ser detalhado em outros documentos.</p></div>
        <div className="budget-cycle-list">
          <article><span className="budget-cycle-icon"><CalendarDays aria-hidden="true"/></span><div><h3>PPA 2026–2029</h3><p>Plano Plurianual. Organiza diretrizes, objetivos e programas para um período de quatro anos.</p><SourceLink href={ppaSource}>Consultar lei do PPA</SourceLink></div></article>
          <article><span className="budget-cycle-icon"><BookOpenText aria-hidden="true"/></span><div><h3>LDO 2026</h3><p>Lei de Diretrizes Orçamentárias. Define prioridades e orienta a elaboração da LOA de cada ano.</p><SourceLink href={ldoSource}>Consultar lei e anexos da LDO</SourceLink></div></article>
          <article><span className="budget-cycle-icon"><FileText aria-hidden="true"/></span><div><h3>PCA</h3><p>Plano de Contratações Anual. Reúne contratações previstas pelos órgãos municipais.</p><SourceLink href={pcaSource}>Consultar planos de contratação</SourceLink></div></article>
        </div>
      </section>

      <section className="budget-explainer" aria-labelledby="budget-explainer-title">
        <span className="budget-explainer-icon"><Check aria-hidden="true"/></span><div><p className="eyebrow">IMPORTANTE PARA A CONSULTA</p><h2 id="budget-explainer-title">Planejado não significa executado</h2><p>A LOA e o QDD mostram limites e previsões orçamentárias. Para saber quanto foi empenhado, liquidado ou pago, consulte os registros de execução da despesa. O valor orçado, isoladamente, não confirma que o recurso foi gasto.</p></div>
      </section>

      <section className="budget-sources" aria-labelledby="budget-sources-title"><div className="budget-sources-icon"><BookOpenText aria-hidden="true"/></div><div><h2 id="budget-sources-title">Consulte os documentos oficiais</h2><p>Os exemplos desta página são referências de orçamento publicado. Consulte os arquivos originais para conferir valores, unidades e alterações.</p></div><div className="budget-source-actions"><SourceLink href={budgetSource}>LOA e anexos de 2026</SourceLink><SourceLink href={amendmentSource}>Emenda ao QDD</SourceLink><SourceLink href={ppaSource}>PPA 2026–2029</SourceLink><SourceLink href={ldoSource}>LDO 2026</SourceLink><SourceLink href={pcaSource}>Plano de Contratações</SourceLink></div></section>
    </main>
    <footer className="budget-footer"><a className="brand" href="/"><span className="brand-mark">PA</span><span><strong>Parauapebas Aberta</strong><small>Consulta pública sem cadastro</small></span></a><p>Transparência da Câmara Municipal de Parauapebas</p></footer>
  </>
}
