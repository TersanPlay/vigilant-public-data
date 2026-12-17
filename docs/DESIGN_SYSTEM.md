# Design System — Parauapebas Aberta

## Padrão oficial de interface

**shadcn/ui é a biblioteca oficial de componentes do projeto.** Toda interface nova e toda atualização de tela deve reutilizar os componentes em `src/components/ui` ou compor primitives desse diretório. Não criar controles paralelos por página.

Os componentes são código-fonte do próprio projeto, gerado e atualizado pelo CLI `shadcn`. O preset atual usa Vite, React, TypeScript, Tailwind CSS v4 e primitives Radix. A configuração vive em `components.json`; imports usam o alias `@/`.

```bash
npx shadcn@latest info
npx shadcn@latest docs <componente>
npx shadcn@latest add <componente>
```

Antes de adicionar um componente, confira se ele já existe em `src/components/ui`. Leia o código gerado e preserve os tokens e a acessibilidade do portal. Não sobrescreva componentes com alterações locais sem revisar o diff.

## Design tokens

`src/styles.css` é a fonte dos tokens visuais existentes do portal; `src/index.css` os expõe ao tema semântico do Tailwind e shadcn.

| Papel | Token do portal |
| --- | --- |
| Fundo | `--canvas` |
| Superfície de cards e popovers | `--surface` |
| Texto principal | `--ink` |
| Texto secundário | `--muted` |
| Ação principal | `--primary-dark` |
| Destaque turquesa | `--primary` |
| Superfície secundária | `--blue` |
| Erro | `--error` |
| Raio de controle | `--r-control` |
| Raio de superfície | `--r-core` |
| Raio externo | `--r-shell` |

Use as cores semânticas dos componentes (`bg-background`, `text-foreground`, `border-input`, `ring-ring`, `bg-primary`, `text-muted-foreground`) para que controles, estados e páginas compartilhem o mesmo tema. Gradientes de marca usam três tons da mesma família nos pontos 35%, 70% e 100%.

## Biblioteca compartilhada

Componentes instalados em `src/components/ui`:

- Ações e dados: `button`, `card`, `table`, `pagination`, `tabs`, `scroll-area`, `separator`.
- Formulários: `input`, `input-group`, `textarea`, `select`, `checkbox`, `radio-group`, `switch`, `label`, `field`.
- Escolhas compostas: `combobox`, `multi-select` e os exports `DatePicker`/`DateRangePicker` em `date-picker.tsx` são composições do projeto feitas com Command, Popover e Calendar.
- Sobreposições: `dialog`, `alert-dialog`, `sheet`, `drawer`, `dropdown-menu`, `popover`, `tooltip`.
- Feedback e calendário: `sonner`, `calendar`.

O `TooltipProvider` e o `Toaster` são montados uma vez em `src/main.tsx`. Componentes de formulário devem manter rótulos explícitos, foco visível, navegação por teclado e estados desabilitado/erro. Confirmações usam `AlertDialog`; mensagens transitórias usam Sonner. Nunca usar `alert()`, `confirm()` ou `prompt()`.

## Composição

- Use `Select` para listas curtas e fixas, como competência e ano.
- Use `Combobox` para listas pesquisáveis com uma escolha.
- Use `MultiSelect` para escolher várias opções pesquisáveis.
- Use `DatePicker` ou `DateRangePicker` para datas de calendário; preserve locale `pt-BR` e timezone da regra de negócio.
- Use `Table` para dados tabulares e `Pagination` para navegação entre páginas.
- Use `LinkCard` (`src/components/ui/link-card.tsx`) para atalhos a dashboards internos e fontes oficiais. A superfície inteira é um link semântico; destinos externos abrem em nova aba e mostram essa informação no rótulo. Preserve os estados de foco, hover e ativo definidos no tema global.
- Na hero inicial, priorize uma mensagem clara e ações diretas à esquerda, com fotografia editorial em camadas à direita. O recorte e os degradês devem dissolver as bordas no canvas, sem transformar a imagem em um card isolado; alinhe o visual à altura do conteúdo da hero. Em telas estreitas, empilhe a imagem após o conteúdo. Não repetir os mesmos atalhos em uma coluna de cards junto à hero; a central de serviços abaixo concentra os acessos.
- Use `Tabs` apenas para alternar conteúdo relacionado no mesmo contexto. Páginas independentes mantêm rotas próprias.
- Perfis de representantes usam `Tabs` compartilhadas para agrupar a visão geral, produção legislativa, votações, presença e ausência, comissões e relatorias, histórico político, normas e documentos. Filtros globais do perfil usam `Input`, `Select` e `DateRangePicker`; não crie variantes isoladas desses controles.
- Em painéis analíticos, mostre contagens observáveis e a janela de tempo usada. Diferencie uma fonte indisponível de uma consulta válida sem resultados; dados ausentes não podem ser interpretados como zero, ausência ou taxa.
- Dashboard parlamentar: use os cards compartilhados de KPI e gráficos de barras com os tokens do portal. Títulos, rótulos, períodos e filtros devem permanecer visíveis no celular. Só calcule aprovação a partir de resultado explícito do SAPL; nunca derive aprovação de “fora de tramitação”. Só calcule percentual de presença quando houver denominador oficial de sessões aplicáveis.
- Use `ScrollArea` quando for necessário tornar uma área rolável; não remova a possibilidade de rolagem horizontal das tabelas em telas pequenas.
- Agrupe opções com `SelectGroup`/`CommandGroup`; associe descrição, rótulo e erro ao controle.

## Escopo e estados

Todos os estilos específicos ficam nos componentes compartilhados ou em classes do Design System, não em correções isoladas para uma única ocorrência. Manter tamanhos de toque adequados, contraste, reduced motion e radius de controle entre 8 e 12 px.

Validar os estados normal, hover, focus-visible, selecionado, desabilitado, carregamento, erro e vazio. Estado não deve depender somente de cor. Overlays precisam de título acessível, foco gerenciado e fechamento por teclado. Em tabelas largas, preserve cabeçalhos semânticos e rolagem acessível.

## Componentes disponíveis sem uso atual

Radio Group, Switch, Checkbox, Textarea, Dialog, Alert Dialog, Sheet, Drawer, Dropdown Menu, Calendar, Date Picker, Popover e Tooltip estão disponíveis para fluxos que precisem dessas interações. Não adicionar controles sem uma necessidade de produto; ao usá-los, importar da biblioteca compartilhada e manter este contrato.
