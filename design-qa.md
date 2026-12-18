# Revisão de design — Guia de orçamento público

## Escopo

- Rota: `/orcamento-publico`
- Acesso: card “Planejamento e orçamento” em “Serviços ao Cidadão” na página inicial.
- Referência escolhida: proposta visual 3, conceito editorial com resposta rápida, documentos centrais, ciclo do orçamento e distinção entre planejamento e execução.
- Referência de imagem: `C:/Users/ASJ/.codex/generated_images/01a2764a-be8a-7282-ac0c-e8c8cc342ab8/exec-93263262-0ee9-4c19-99e0-099f0db1c951.png`

## Verificações

- A rota carrega sem erro e apresenta títulos semânticos em ordem, com conteúdo explicativo acessível.
- A página inicial apresenta o card interno “Planejamento e orçamento” dentro da seção “Serviços ao Cidadão”, com destino `/orcamento-publico`.
- LOA, QDD, PPA, LDO e PCA são diferenciados por função e texto simples.
- A página explica explicitamente que dotação autorizada não comprova despesa realizada.
- Os exemplos financeiros identificam-se como orçamento previsto ou remanejamento, sem apresentá-los como gastos executados.
- A dotação da Câmara foi conferida no demonstrativo oficial da LOA 2026 e exibida como R$ 77.138.400,00.
- A Emenda 105/2025 está explicada por origem e destino, com a divergência entre o acréscimo declarado e o total final informado na tabela destacada para conferência.
- Links oficiais abrem em nova aba com `rel="noreferrer"`.
- Estilos usam os tokens globais do Design System e incluem pontos de adaptação para telas menores, estados hover e foco visível.
- `npm run check` passou.
- `npm run build` passou.
- Revisão visual de navegador feita na rota, em viewport desktop. O snapshot foi inspecionado durante a sessão e não foi exportado para arquivo.

## Resultado

**Final result: passed**

Sem bloqueios visuais ou funcionais encontrados na revisão executada.

---

# Design QA — Quem trabalha na Câmara?

## Escopo e referência

- Rota local: `http://localhost:4176/quem-trabalha`.
- Referência selecionada: `C:/Users/ASJ/.codex/generated_images/01a2764a-be8a-7282-ac0c-e8c8cc342ab8/exec-9c5915f3-a15a-420c-850e-d3c1aad946c5.png` (1487 × 1058 px).
- Revisão local feita no navegador a 1351 × 901 px. A captura foi visualmente inspecionada, mas não foi exportada a arquivo.
- Composição revisada com descrição e referência à esquerda, gráfico de rosca ao centro e legenda agrupada com a ilustração do prédio em uma coluna independente à direita. O texto sobreposto “Câmara Municipal” foi removido conforme orientação do usuário.
- Faixa de quatro indicadores alinhada ao padrão da referência e evolução mensal com controles de período e métrica, gráfico selecionável e resumo interpretativo lateral.

## Verificações

- Novembro de 2026: API local retorna 580 pessoas ativas. A distribuição é 467 comissionados, 96 efetivos e 17 vereadores. As proporções exibidas são calculadas sobre o total oficial. Os valores diferem dos números da imagem de referência, que funciona como exemplo visual.
- Os indicadores mostram 580 pessoas ativas, 3 vínculos, 13 admissões e 10 desligamentos na competência consultada.
- Controles para período de 6 ou 12 meses e métricas de pessoas ativas, admissões, desligamentos e remuneração bruta. A opção de 24 meses foi removida para preservar a leitura das marcas do gráfico.
- Selecionar legenda filtra os registros. Selecionar ponto/mês do gráfico atualiza a competência consultada.
- O DOM confirma ausência do rótulo sobreposto removido. Console do navegador sem erros no estado final.
- Breakpoint móvel revalidado no CSS para empilhar rosca, legenda e ilustração até 640 px, e manter os indicadores em duas colunas em telas estreitas. A emulação móvel não foi repetida nesta rodada.
- `npm run check`, `npm run build` e `git diff --check` passaram.

## Limitações do registro visual

A imagem de referência está indicada acima. A tela final foi verificada visualmente no navegador, mas a captura local não foi salva. A responsividade móvel foi revisada pelas regras CSS nesta rodada, sem nova captura em emulação de dispositivo.

## Resultado

**Final result: passed**
# Design QA — Estudo B para evolução do quadro

## Escopo e referência

- Rota local: `/quem-trabalha`.
- Referência escolhida: Estudo B em `C:/Users/ASJ/.codex/generated_images/01a2764a-be8a-7282-ac0c-e8c8cc342ab8/exec-2e3576ba-e057-459a-98e9-f288587c1bf2.png`.
- A implementação mantém a evolução mensal e adiciona um painel compacto com alocação por setor/gabinete, mosaico de cargos e médias de remuneração.
- O controle do gráfico usa o mesmo ano do filtro da consulta e apresenta as 12 competências do ano. Meses sem fonte permanecem desabilitados.

## Verificações funcionais

- Seletor alterado para 2015: a URL e o filtro da consulta acompanharam o ano e o gráfico exibiu os 12 meses disponíveis.
- A consulta local de 2015 retornou 12 meses, todos marcados com dados disponíveis.
- O botão de lista completa expandiu os registros e permitiu recolher novamente.
- Resumo interpretativo acompanha o mês selecionado e recua ao mês com dados quando o mês de referência não tem arquivo.
- Corrigidos largura mínima herdada e contraste das células de lotação.
- `npm run check`, `npm run build` e `git diff --check` passaram.

## Limitação da revisão visual

A referência e a implementação foram inspecionadas no navegador. Não foi possível montar um único artefato lado a lado com as capturas usando as ferramentas disponíveis nesta sessão, exigência do fluxo de QA visual do Product Design. A conferência visual formal permanece bloqueada até essa comparação composta ser registrada.

## Resultado

**Final result: blocked**
