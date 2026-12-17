# Portal de Transparência Pública de Parauapebas

Documento-base para desenvolvimento: escopo, fontes de dados, importação e regras de design.

## 1. O que o portal vai oferecer

Criar uma aplicação web de transparência pública de Parauapebas para que qualquer pessoa possa acompanhar o uso do dinheiro público, conhecer seus representantes e encontrar documentos oficiais. A consulta pública deve funcionar no celular e no computador, sem cadastro.

A página inicial deve partir de perguntas que a população já faz: “Quem são os vereadores?”, “Quanto foi pago?”, “Onde vejo os contratos?” e “Como peço uma informação?”. Organizar a navegação em duas áreas: Câmara Municipal (Legislativo) e Prefeitura (Executivo). Identificar o órgão responsável em cada página.

- **Representantes.** Mostrar vereadores em exercício e identificar quem preside a Câmara. Cada cartão deve abrir uma página própria, sem exibir e-mail na listagem. O perfil deve vincular, pela API do SAPL e no recorte do mandato selecionado, matérias de autoria, votações nominais, presenças registradas, pronunciamentos, comissões, filiações partidárias e mesa diretora; cada seção deve indicar a fonte e distinguir ausência de registros de indisponibilidade da API. Em espaço separado, apresentar o prefeito e o vice-prefeito. Usar o nome público na apresentação e o nome civil nos detalhes quando confirmado em fonte oficial.

- **Servidores e lotações.** Permitir consulta por ano, mês, nome, cargo e lotação conforme os campos da fonte. Explicar “lotação” como “setor onde a pessoa trabalha”. Exibir cargo, vínculo e lotação quando disponíveis.

- **Folha de pagamento.** Permitir consultar valores por ano e mês, com uma opção própria para o 13º salário. Exibir os campos da fonte e oferecer o arquivo original para baixar. Só habilitar o filtro de lotação se houver integração confiável com o cadastro de servidores.

- **Leis e projetos.** Permitir consultar ou abrir no SAPL as leis, os projetos e sua situação. Exemplo: “Em tramitação” quer dizer “O projeto ainda está sendo analisado”.

- **Pedido de informação.** Oferecer o atalho para https://sistemas.parauapebas.pa.leg.br/sic/ “Peça uma informação” para o canal oficial do órgão. Informar endereço, horário e contatos institucionais.

## 2. Fontes oficiais e referências visuais

A aplicação deve informar, ao lado de cada consulta, o órgão responsável, o período dos dados, a data de atualização e um link para a origem. Não atribuir à Prefeitura os dados da Câmara, nem apresentar a data de importação como data de publicação da fonte.

### Câmara Municipal e endereço

- [Portal institucional da Câmara](https://parauapebas.pa.leg.br/portal/)
- [Localização e funcionamento da Câmara](https://transparencia.parauapebas.pa.leg.br/transparencia/localizacao-e-funcionamento/)
A página de localização informa Avenida Sônia Cortês, Quadra 33, Lote Especial, Beira Rio II, em Parauapebas (PA). Usar a fonte oficial como referência para manutenção do endereço e dos horários.

### Vereadores, leis e projetos

- [Documentação Swagger da API do SAPL](https://sapl.parauapebas.pa.leg.br/api/schema/swagger-ui/)
- [Consulta de parlamentares ativos no SAPL](https://sapl.parauapebas.pa.leg.br/api/parlamentares/parlamentar/?ativo=True)
A resposta consultada indicava 17 registros em duas páginas. A integração deve percorrer todas as páginas, sem fixar no código o total de vereadores. Exibir somente os campos públicos necessários e informar se a fonte estiver indisponível.

#### Mapeamento do perfil parlamentar na API

O perfil identifica o parlamentar pelo ID do SAPL e seleciona o mandato vigente pela data de início e de fim. A pessoa pode selecionar outros mandatos cadastrados. As consultas paginadas usam os endpoints abaixo e respeitam os limites do mandato selecionado. A resposta completa fica em cache local por parlamentar e mandato por até 15 minutos; a sincronização em andamento é compartilhada entre solicitações.

| Informação exibida | Endpoint e relação |
| --- | --- |
| Dados públicos e biografia | `parlamentares/parlamentar/{id}/` |
| Mandatos e votos recebidos | `parlamentares/mandato/?parlamentar={id}` |
| Matérias de autoria | Resolver o ID de autoria em `base/autor/parlamentar/` por `object_id`; consultar `materia/materialegislativa/?autores={idAutor}&data_apresentacao__gte={início}&data_apresentacao__lte={hoje}` |
| Participação em comissões | `comissoes/participacao/?parlamentar={id}`; relacionar composição, comissão, período e cargo |
| Votações nominais | `sessao/votoparlamentar/?parlamentar={id}`; relacionar o registro da votação e limitar pela data |
| Presenças e pronunciamentos | `sessao/sessaoplenariapresenca/?parlamentar={id}&expand=sessao_plenaria` e `sessao/orador/?parlamentar={id}&expand=sessao_plenaria` |
| Filiações partidárias e mesa diretora | `parlamentares/filiacao/?parlamentar={id}` e `parlamentares/composicaomesa/?parlamentar={id}` |
| Autoria e coautoria | `base/autor/parlamentar/` resolve o autor pelo `object_id`; `materia/autoria/?autor={idAutor}&expand=materia,autor` relaciona matéria e autoria sem comparar nomes |
| Tramitações | `materia/tramitacao/?materia__in={ids}&data_tramitacao__gte={início}&data_tramitacao__lte={fim}` para matérias relacionadas no mandato |
| Relatorias | `materia/relatoria/?parlamentar={id}&expand=materia,comissao`, limitado pelo período de designação e destituição |
| Normas jurídicas | `norma/autorianorma/?autor={idAutor}&expand=norma,autor`; a listagem do perfil considera a data da norma dentro do mandato |
| Documentos | `materia/documentoacessorio/?materia__in={ids}&expand=materia,tipo`; mostrar somente registros que disponibilizam um arquivo |
| Presença na ordem do dia e justificativas | `sessao/presencaordemdia/?parlamentar={id}` e `sessao/justificativaausencia/?parlamentar={id}` |
| Frentes e blocos | `parlamentares/frenteparlamentar/?parlamentar={id}` e `parlamentares/blocomembro/?parlamentar={id}` |

Paginar todos os resultados. Cada seção deve apontar para o registro oficial correspondente. Um resultado vazio significa que a API não retornou registro naquela categoria; falha de consulta deve ser comunicada separadamente.

No perfil, filtros de busca, intervalo de datas, tipo de matéria e situação são compartilhados pelas abas: visão geral, produção legislativa, votações, presenças e ausências, comissões e relatorias, histórico político, normas e documentos. Contagens representam registros encontrados, e não taxas de presença, aprovação ou produtividade. A ausência de uma justificativa ou presença no SAPL não prova ausência ou presença em plenário. Cache e estados da fonte devem diferenciar consulta indisponível de consulta válida sem resultados.

O dashboard apresenta matérias por mês/ano, distribuição por tipo e situação cadastrada, e registros mensais de presenças e justificativas. A seleção de um mês no gráfico de produção atualiza os filtros. A indicação de matérias aprovadas depende de um resultado explícito retornado pelo SAPL; quando o campo está vazio, exibir “não informado”. Não calcular percentual de presença sem o total oficial de sessões aplicáveis ao parlamentar. “Fora de tramitação” não deve ser rotulado como “aprovado”.

### Prefeitura e Presidência da Câmara

- [Notícia institucional da Câmara de 03/07/2026](https://parauapebas.pa.leg.br/portal/todas-as-noticias/2131-projetos-que-regularizam-situacao-imobiliaria-do-predio-da-camara-de-parauapebas-sao-aprovados)
- [Diário Oficial do Município de 14/04/2026](https://parauapebas.pa.gov.br/wp-content/uploads/2026/04/2026.04.14.pdf)
Usar a notícia como referência histórica para prefeito e Presidência e o Diário Oficial para conferir os nomes civis do prefeito e do vice. Confirmar os ocupantes atuais em fontes oficiais antes de publicar.

### Servidores, remuneração e imagens

- [Portal da Transparência: Servidores e Vereadores](https://transparencia.parauapebas.pa.leg.br/rh/servidores/)
- [Portal da Transparência: Folha de Pagamento](https://transparencia.parauapebas.pa.leg.br/rh/folha-de-pagamento/)
- [Brasão de Parauapebas no Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Bras%C3%A3o_de_Parauapebas.png)
- [Foto da Câmara na notícia do edital do concurso](https://www.parauapebas.pa.leg.br/portal/index.php/noticias-plenario/item/2221-cmp-divulga-edital-do-concurso-publico)
Antes de usar o brasão e a foto na interface, conferir as condições de uso, o crédito e a versão visual aprovada.

## 3. Como usar os arquivos já baixados

Os CSVs oficiais da Câmara são a base inicial das páginas de servidores e folha. A consulta pública deve ler a base importada ,Usar o CSV como fonte da importação para montar tabelas., sem acessar o site de origem a cada busca. O SAPL continua como fonte dos dados legislativos; os arquivos da Câmara não devem ser usados para preencher dados da Prefeitura.

- **Servidores e Vereadores.** Importar os 144 CSVs mensais de janeiro a dezembro de 2015 a 2026, com Lotação: Todas. Usar essa base como fonte de cargos, vínculos e lotações.

- **Folha mensal.** Importar os 144 CSVs mensais de janeiro a dezembro de 2015 a 2026, com Lotação: Todas. Manter as linhas e os valores originais, sem eliminar pagamentos por repetição de matrícula.

- **13º salário.** Importar os 12 CSVs do 13º de 2015 a 2026 em um período independente. Na coleta, houve registros de 2018 a 2025. Os arquivos de 2015, 2016, 2017 e 2026 vieram sem registros.


### Regras de importação e conferência

- **Registrar a origem.** Guardar uma cópia do arquivo original e registrar fonte, órgão, ano, período, data da importação e número de registros. Validar colunas e período antes de disponibilizar os dados.

- **Não duplicar a carga.** Identificar arquivos já importados e impedir que o mesmo arquivo seja carregado duas vezes. Se o portal publicar uma nova versão do mesmo período, revisar antes de substituir a versão em uso.

- **Cruzar lotação sem mudar pagamentos.** A folha não traz a lotação em sua própria exportação. Se for necessário acrescentá-la, cruzar por ano, mês e matrícula, mantendo a matrícula como texto para preservar zeros à esquerda. Só atribuir lotação quando as linhas do cadastro que correspondem à chave não tiverem valores conflitantes. Preservar a mesma quantidade de linhas e os mesmos totais da folha. Sinalizar chaves repetidas, ausentes ou conflitantes e exibir “Lotação não identificada” quando não for possível determinar o setor com segurança.

- **Tratar dados vazios e falhas.** Arquivo confirmado sem linhas, como dezembro de 2026 na coleta, deve aparecer como “Sem registros na fonte”. Se o arquivo não foi recebido ou a fonte não respondeu, informar essa situação separadamente. Nenhuma das duas situações equivale a pagamento zero.

- **Revisar antes de publicar.** Permitir que uma pessoa autorizada veja a prévia, confira o número de linhas e aprove os campos exibidos. Não trazer CPF do cadastro para a folha nem publicar dados além dos campos aprovados.

## 4. Linguagem, design e critérios de entrega

### Linguagem simples e acessibilidade

Usar “Quem trabalha na Câmara?” em vez de “Quadro funcional”, “Setor onde trabalha” como explicação de “Lotação” e “Baixar planilha (CSV)” em vez de “Exportar dados”. Nas telas grandes, usar barra horizontal de filtros; nas pequenas, reorganizar os campos em linhas ou em uma coluna, sem cortar textos ou botões.

Garantir contraste de texto e botões, navegação por teclado, foco visível, rótulos claros e descrição das imagens que transmitem informação. Não usar apenas a cor para indicar mensagens de erro ou situações de consulta.

### Regras do sistema de design
Configure a skill para o projeto https://github.com/TersanPlay/UI-Architect-ASJ.git é a base para o designer system 
- **Gradiente.** Usar três tons da mesma família: claro em 35%, principal em 70% e escuro em 100%, de cima para baixo. Os percentuais indicam a posição das cores, não a opacidade. Conferir se a transição não fica acinzentada e se o texto sobre o fundo continua legível.

- **Cards encaixados.** Somar o raio do card interno ao espaço entre os dois e usar o resultado no card externo. Exemplo: 30 px de raio interno + 10 px de distância = 40 px de raio externo.

- **Aplicação em todo o portal.** Registrar cores, gradientes, raios e espaçamentos como valores compartilhados do sistema de design. Aplicar as regras nos componentes reutilizáveis, em vez de corrigir página por página.

### Critérios para aceitar a primeira versão

- No celular, acessar sem cadastro as páginas de vereadores, servidores, folha e pedido de informação.
- Exibir todos os parlamentares retornados pelo SAPL, incluindo páginas seguintes, sem misturar as áreas da Câmara e da Prefeitura.
- Consultar um mês da folha e o 13º como períodos distintos. Mostrar a fonte e permitir abrir ou baixar o arquivo de referência.
- Conferir que a quantidade de linhas e os totais da folha são preservados após a importação e, se aplicado, após o cruzamento com a lotação.
- Distinguir na interface: dados disponíveis, arquivo sem registros e fonte indisponível ou não importada.
- Usar os filtros em tela pequena, inclusive pelo teclado, sem conteúdo cortado, campos inacessíveis ou controles sem rótulo.
