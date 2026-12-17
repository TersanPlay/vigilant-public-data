# Parauapebas Aberta

Portal público de transparência da Câmara Municipal de Parauapebas. A aplicação permite consultar folha de pagamento, servidores, representantes, documentos legislativos e execução orçamentária.

## Requisitos

- Node.js 20 ou superior
- npm

## Instalação e execução

```bash
npm install
npm run dev
```

O comando inicia a aplicação web e a API local. Para validar e gerar a versão de produção:

```bash
npm run check
npm run build
```

## Dados locais

As pastas `Folha-de-pagamento_2015-2026_CSV`, `Folha-de-pagamento_13o_2015-2026_CSV` e `Servidores-e-Vereadores_2015-2026_CSV` contêm exportações públicas usadas pelo servidor para as consultas locais. Mantenha a estrutura de diretórios e consulte os arquivos `LEIA-ME` e índices incluídos nas pastas para conhecer as fontes e competências.

A execução orçamentária é consultada nas fontes oficiais configuradas pela aplicação. A disponibilidade e os campos podem variar por exercício.

## Documentação

- `docs/DESIGN_SYSTEM.md` descreve os padrões compartilhados de interface.
- `Portal-de-Transparencia-Publica_Parauapebas.md` contém as orientações do projeto.
