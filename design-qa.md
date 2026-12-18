# Revisão da folha de pagamento — opção A

## Alterações conferidas

- A página usa o fundo creme do portal e não exibe o brilho azul decorativo.
- O cabeçalho inclui a navegação do portal, conteúdo mais amplo e a ilustração transparente da Câmara no espaço à direita do título.
- O resumo da competência mantém o fundo da página. Os quatro indicadores receberam ícones e fundos suaves distintos, com destaque teal moderado para “Remuneração”.
- O detalhamento foi organizado em três áreas. Composição das remunerações, gasto por setor e explicações com distribuições recolhíveis por vínculo e cargo.
- O conteúdo de cálculo e a consulta separada do 13º foram preservados.
- Dados reais, filtros, tabela nominal e fonte oficial foram mantidos. Exemplos da arte que não correspondem à Câmara não foram copiados.

## Verificações

- Captura local em `http://localhost:5173/folha-pagamento` a 1214 × 901 confirmou a ilustração na posição solicitada.
- O DOM confirmou os totais e detalhes da competência Novembro de 2026.
- `npm run check` passou.
- `npm run build` passou e preparou 145 CSVs de servidores.
- `git diff --check` passou.

## Limite da comparação

A composição foi conferida na página local. A captura da referência tem tamanho diferente, então não foi feita uma comparação pixel a pixel normalizada.

**Resultado: imagem aplicada e posição confirmada no navegador local.**
