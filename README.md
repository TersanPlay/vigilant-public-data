# Parauapebas Aberta

Portal público de transparência da Câmara Municipal de Parauapebas. Reúne consultas sobre folha de pagamento, servidores, representantes, legislação e orçamento em uma interface responsiva, aberta ao público e sem cadastro.

## Prévia da aplicação

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/portal-inicial.png"><img src="docs/screenshots/portal-inicial.png" alt="Página inicial com o destaque da transparência pública e acesso aos dados da Câmara" width="100%"></a>
      <p><strong>Portal inicial</strong><br>Apresentação do serviço público e acesso aos dados.</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/folha-de-pagamento.png"><img src="docs/screenshots/folha-de-pagamento.png" alt="Painel de folha de pagamento com resumo mensal, estimativa anual e gráfico por competência" width="100%"></a>
      <p><strong>Folha de pagamento</strong><br>Resumo da remuneração, série mensal e estimativa anual.</p>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="docs/screenshots/servicos-ao-cidadao.png"><img src="docs/screenshots/servicos-ao-cidadao.png" alt="Grade de serviços ao cidadão para consultar folha, servidores, leis, orçamento e canais oficiais" width="100%"></a>
      <p><strong>Serviços ao cidadão</strong><br>Atalhos para consultas públicas e canais institucionais.</p>
    </td>
  </tr>
</table>

## O que você encontra

- **Folha de pagamento** — remunerações, descontos, valores líquidos e comparações por competência, com explicações sobre os cálculos.
- **Quem trabalha na Câmara** — consulta de cargos, vínculos, lotações e histórico funcional conforme os dados exportados.
- **Representantes** — perfis parlamentares e informações de atuação conectadas ao SAPL.
- **Leis e projetos** — pesquisa de matérias legislativas e acesso às fontes oficiais.
- **Orçamento público** — guias sobre LOA, QDD e planejamento municipal.
- **Orçamento da Câmara** — consulta de dotações e execução, incluindo empenhos, liquidações e pagamentos disponíveis por exercício.

## Páginas principais

| Página | Rota |
| --- | --- |
| Portal inicial | `/` |
| Folha de pagamento | `/folha-pagamento` |
| Servidores | `/quem-trabalha` |
| Leis e projetos | `/legislacao` |
| Orçamento público | `/orcamento-publico` |
| Orçamento da Câmara | `/qdd-camara` |
| Execução orçamentária | `/execucao-orcamentaria-camara` |
| Perfil parlamentar | `/vereadores/{id}` |
| Matéria legislativa | `/legislacao/{id}` |

## Tecnologias

- React 19, TypeScript e Vite
- Express para a API local
- Tailwind CSS e componentes compartilhados baseados em shadcn/ui
- CSV Parse para leitura das exportações de dados

## Executar localmente

Pré-requisitos: Node.js e npm instalados.

```bash
git clone https://github.com/TersanPlay/vigilant-public-data.git
cd vigilant-public-data
npm install
npm run dev
```

O modo de desenvolvimento inicia a API Express em `http://localhost:4174` e a aplicação Vite em `http://localhost:5173`. A aplicação encaminha as chamadas `/api` e `/files` para a API local.

Para verificar os tipos e gerar o build de produção:

```bash
npm run check
npm run build
```

Para executar somente a API:

```bash
npm run start
```

## Publicar pela Cloudflare a partir do GitHub

O projeto está preparado para ser compilado como Cloudflare Worker com assets estáticos. A API Express roda dentro do Worker, e os CSVs necessários são incluídos no build. O histórico de servidores é empacotado em um asset único para reduzir chamadas internas.

Para conectar o repositório, no painel Cloudflare abra **Workers & Pages**, conecte o GitHub em **Settings → Builds** do Worker e escolha `TersanPlay/vigilant-public-data`, branch `main`. Configure o build com os comandos abaixo:

| Configuração | Valor |
| --- | --- |
| Diretório raiz | `/` |
| Comando de build | `npm run build` |
| Comando de deploy | `npm run deploy:cloudflare` |

Cada atualização enviada à branch `main` inicia um novo build e publica o Worker. A implantação manual, quando necessária, é feita depois do build com `npm run deploy:cloudflare`.

Para testar localmente com o runtime Cloudflare, use `npm run dev:cloudflare`. O desenvolvimento habitual com Express continua disponível em `npm run dev`.

Os CSVs locais e os ativos estáticos seguem como contingência. A arquitetura híbrida com D1 e R2, migrações, sincronização segura e observabilidade está descrita em [docs/ARQUITETURA_DADOS_HIBRIDA.md](docs/ARQUITETURA_DADOS_HIBRIDA.md). A carga remota de dados exige provisionar os bindings e executar `npm run datasets:sync -- --apply` com credenciais configuradas fora do repositório.

## Dados e fontes

As pastas abaixo contêm as exportações CSV utilizadas pela API local. Os índices e arquivos de leitura incluídos em cada conjunto registram a origem, a competência e a situação das exportações.

- `Folha-de-pagamento_2015-2026_CSV` — remunerações mensais.
- `Folha-de-pagamento_13o_2015-2026_CSV` — arquivos próprios de décimo terceiro.
- `Servidores-e-Vereadores_2015-2026_CSV` — cadastro funcional por competência.

As exportações locais são retratos dos dados consultados na fonte, não uma sincronização automática em tempo real. Para atualizar o conjunto, obtenha novas exportações oficiais, revise os índices e preserve a estrutura de pastas e os nomes esperados pela API.

Fontes institucionais utilizadas pelo portal:

- [Portal da Transparência da Câmara Municipal](https://transparencia.parauapebas.pa.leg.br/)
- [SAPL da Câmara Municipal](https://sapl.parauapebas.pa.leg.br/)
- [Portal da Transparência ASPEC](https://transparencia.parauapebas.pa.gov.br/)
- [Documentação da API do Governo Transparente](https://www.governotransparente.com.br/doc/apisrestdoportal.pdf)

## Como interpretar os dados

As informações são apresentadas conforme os campos publicados pelas fontes oficiais. A disponibilidade pode variar por ano e por conjunto de dados. Uma competência sem registros identificados não deve ser interpretada automaticamente como valor zero.

Os dados de execução orçamentária identificam despesas e classificações disponíveis na fonte. Quando não há identificação confiável de gabinete ou centro de custo, o portal não atribui a despesa a um vereador, gabinete ou setor.

## Design System

O padrão visual e as regras dos componentes compartilhados estão documentados em [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md). A skill de design do projeto está em [`.agents/skills/ui-architect-asj`](.agents/skills/ui-architect-asj).

## Estrutura do projeto

```text
src/                   Aplicação React, páginas e componentes de interface
server/                API Express local e adaptador Cloudflare Worker
scripts/               Preparação dos datasets para build
cloudflare.config.ts   Configuração do Worker e assets
docs/                  Documentação técnica e auditorias
.agents/skills/         Skill de Design System do projeto
Folha-de-pagamento_*/   Exportações oficiais de folha e décimo terceiro
Servidores-*/           Exportações de servidores e vereadores
```
