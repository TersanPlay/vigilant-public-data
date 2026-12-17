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
