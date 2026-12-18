# Arquitetura híbrida de dados públicos

## Objetivo

Centralizar os dados tabulares do portal em uma fonte versionada e compartilhada, reduzir a dependência de arquivos carregados em cada instância e preservar os CSVs originais como evidência. A migração é gradual. Enquanto não houver uma versão publicada no D1, o servidor continua lendo os arquivos locais ou os ativos estáticos já usados pelo Worker.

## Componentes

| Camada | Serviço | Responsabilidade |
| --- | --- | --- |
| Aplicação e API | Cloudflare Worker | Atender páginas e rotas da API. O Worker pode escalar horizontalmente sem depender do estado de memória de uma instância. |
| Banco principal | Cloudflare D1 | Guardar versões, índice dos arquivos e linhas normalizadas como JSON preservando os cabeçalhos originais do CSV. A API lê a versão ativa. |
| Arquivo bruto e recuperação | Cloudflare R2 | Manter cópias imutáveis dos CSVs por versão e hash SHA-256 para auditoria e reprocessamento. |
| Cache de processo | Cache LRU limitado do servidor | Evitar releituras no mesmo processo, com limite de 32 arquivos para manter o consumo de memória previsível. |
| Cache de borda | Cloudflare Cache API | Cache sob demanda das respostas JSON de folha e servidores por 60 segundos, apenas quando existe versão completa ativa no D1. A chave inclui o ID da versão para invalidar sem purge manual. |
| Observabilidade | Workers Logs e Traces | Registrar logs estruturados de rota, status e duração. As URLs registradas omitem query strings para evitar expor filtros enviados na consulta. |
| Análise | D1 e métricas da plataforma | A primeira etapa registra metadados de execução de sincronização e habilita logs e traces. Analytics Engine não está conectado ainda, pois falta definir retenção, eventos e painel operacional. |

## Fluxo de publicação dos dados

1. `scripts/sync-public-datasets.mjs` percorre os diretórios de folha, 13º e servidores.
2. Para cada CSV, calcula SHA-256, interpreta as linhas e monta um manifesto de versão.
3. Os arquivos brutos são enviados ao R2 com chave `snapshots/{versão}/{coleção}/{caminho}`.
4. O Worker autenticado lê cada objeto diretamente do R2, confere o SHA-256, interpreta o CSV e insere as linhas no D1 em lotes com chave de conteúdo e número da linha. CSVs idênticos reaproveitam as linhas já existentes.
5. O script calcula agregados mensais reproduzíveis de folha e servidores e envia os resultados ao Worker, que os grava em `monthly_metrics`.
6. O importador compara no D1 a quantidade de arquivos, linhas e métricas com o manifesto.
7. Após a validação, uma única operação em lote atualiza a versão ativa. Se a carga falhar antes disso, a versão anterior continua servindo a API.
8. O Worker consulta D1 primeiro. Se ainda não houver versão ativa ou o arquivo não estiver nela, o caminho compatível de arquivos locais/estáticos permanece disponível.

Os dados anteriores não são removidos durante a publicação. A tabela `dataset_versions` guarda os manifestos e o R2 guarda os snapshots. A política de retenção e descarte precisa ser definida antes de qualquer rotina de limpeza automática.

## Modelo de dados

- `dataset_versions` descreve cada carga, seu manifesto, contagens e estado.
- `dataset_state` aponta para a versão ativa. O ponteiro é alterado somente após a validação.
- `dataset_version_files` mapeia caminho, coleção, período, hash, contagem e objeto bruto de cada arquivo da versão.
- `dataset_rows` deduplica linhas usando hash do CSV e número da linha, mantendo o conteúdo completo de origem.
- `monthly_metrics` reserva uma estrutura para agregações verificadas e reproduzíveis.
- `dataset_sync_runs` registra início, conclusão e falha das sincronizações.
- `request_metrics` fica disponível para instrumentação detalhada futura. Nesta etapa, métricas de requisição são emitidas como logs estruturados para não gravar uma linha em D1 por acesso público.

As respostas existentes da API continuam calculadas pelas regras de negócio atuais. A mudança está na origem consultada, sem modificar o formato dos endpoints.

## Cache, atualização e concorrência

Redis ou Valkey não foram adicionados nesta etapa. O portal usa dados públicos de leitura e já está hospedado no Worker. Um Redis gerenciado externo adicionaria outro serviço, credenciais e manutenção sem uma medição que demonstre necessidade. O primeiro nível de cache é limitado por processo. As respostas mais consultadas das APIs de folha e servidores usam cache sob demanda na borda, com TTL de 60 segundos e chave versionada pelo ID ativo do D1. Isso limita repetições em períodos de tráfego sem invalidar dados entre versões. As respostas não são cacheadas enquanto a importação está incompleta ou quando não há versão ativa.

A carga não altera linhas publicadas da versão atual. Uma versão nova é preparada em paralelo, validada e ativada pelo ponteiro `dataset_state`. Isso evita que diferentes instâncias sirvam misturas de versões. Em falhas, o ponteiro antigo é preservado. A publicação bem-sucedida usa um ID novo nas chaves do Cache API, tornando os objetos anteriores inacessíveis sem depender de limpeza manual. Os objetos antigos expiram pelo TTL.

D1 fornece consistência relacional e operações transacionais em lote. A alta disponibilidade entre regiões e leituras replicadas devem ser habilitadas apenas depois de testar o uso de Sessions/bookmarks nos caminhos que exigem leitura imediatamente após uma publicação. O portal não replica gravações entre múltiplas bases na aplicação.

## Configuração e sincronização

O Worker declara os bindings `DB` e `RAW_SOURCES` em `cloudflare.config.ts`. Crie/provisione esses recursos pelo CLI `cf` ou pelo painel da Cloudflare antes de publicar. A conexão da conta Cloudflare deve ter permissões para D1, R2 e Workers.

Aplicar a migração no D1 alvo usando o comando suportado pelo CLI instalado:

O `cf d1 migrations apply` recebe o UUID do banco. Use o ID definido no binding `DB` em `cloudflare.config.ts`:

```powershell
$databaseId = 'da1f3938-c935-45bd-a20d-4a336b52dde4'
cf d1 migrations apply $databaseId
```

O importador trabalha em modo de simulação por padrão. A etapa de aplicação envia os arquivos ao R2 pelo CLI `cf` e transfere a carga para a rota privada `/_ops/datasets/sync`, protegida por um segredo do Worker. A rota valida o manifesto e o conteúdo dos arquivos antes de escrever no D1.

```powershell
npm run datasets:sync
```

O conjunto local atual contém cerca de 134 mil linhas. No plano Workers Free, o limite publicado é de 100 mil linhas escritas por dia. A carga inicial pode ultrapassar esse limite, especialmente por causa dos índices. O importador usa um identificador determinístico baseado no manifesto e pode ser executado novamente para continuar a carga após a cota diária resetar, desde que os CSVs não mudem. Confira o uso de linhas gravadas no painel D1 antes da execução. Em uma conta paga, acompanhe os limites e o custo da importação na mesma tela.

Antes de publicar a aplicação, aplique as migrações e cadastre `DATASET_SYNC_TOKEN` como segredo do Worker. Gere um valor aleatório forte e forneça-o ao CLI sem gravá-lo no repositório. Configure o mesmo valor somente na sessão de sincronização. A URL de sincronização deve apontar para `https://vigilant-public-data.tersandropbs.workers.dev/_ops/datasets/sync`.

Para enviar uma nova versão, configure as variáveis em sessão segura e use `--apply`. Por padrão, o script limita cada execução a 75 mil linhas novas para deixar margem sob a cota diária gratuita do D1. Ajuste `DATASET_SYNC_MAX_NEW_ROWS` somente depois de confirmar o plano e o uso diário da conta.

```powershell
$env:R2_BUCKET_NAME = 'parauapebas-public-sources'
$env:DATASET_SYNC_URL = 'https://vigilant-public-data.tersandropbs.workers.dev/_ops/datasets/sync'
$env:DATASET_SYNC_TOKEN = '...'
$env:DATASET_SYNC_MAX_NEW_ROWS = '75000'
npm run datasets:sync -- --apply
```

O CLI `cf` precisa estar autenticado para enviar objetos ao R2. O token nunca deve ser commitado nem incluído em documentação. A carga pode ser retomada com o mesmo conjunto de CSVs e uma nova execução do comando, pois os arquivos já confirmados são ignorados. `--skip-r2` pode ser usado somente depois de confirmar que o manifesto e todos os objetos dessa mesma versão já foram enviados ao R2.

Para retomar a carga inicial pausada, execute `powershell -ExecutionPolicy Bypass -File scripts/resume-staged-dataset-sync.ps1` depois que a cota diária de escrita estiver disponível. O script de retomada usa o token local ignorado pelo Git e não reenvia os objetos imutáveis que já estão no R2.

## Execução local e recuperação

- `npm run dev` mantém a leitura dos CSVs do workspace.
- `npm run dev:cloudflare` usa o ambiente local Cloudflare e o binding D1 definido no arquivo de configuração. Aplique a migração no ambiente local antes de testar a leitura de D1.
- A cópia estática preparada pelo build permanece como contingência para instalações sem versão D1 ativa.
- Para recuperar uma carga, reimporte os CSVs do diretório de origem ou baixe os objetos imutáveis da versão no R2 e execute o mesmo importador após restaurar os arquivos.
- Faça backup/export do D1 antes de qualquer manutenção destrutiva. Os snapshots R2 não substituem backup transacional do banco.

## Limites atuais e próximos passos

- A carga inicial depende da cota diária de escrita do plano D1. Em caso de limite, a versão fica inativa e pode ser retomada depois, preservando a integridade da versão ativa.
- O painel de sincronização e os alertas de falha ainda não existem. Os logs do Worker e a tabela `dataset_sync_runs` são a base para isso.
- A coleta de Analytics Engine e os agregados por período devem ser adicionados após definir indicadores e retenção.
- Não há balanceador de aplicação customizado. Workers distribui requisições e D1 é compartilhado, então múltiplas instâncias do Worker não precisam compartilhar cache em memória.
- A inclusão de Redis/Valkey será reavaliada usando latência p95, leituras D1, cache hit rate e custo observados.
