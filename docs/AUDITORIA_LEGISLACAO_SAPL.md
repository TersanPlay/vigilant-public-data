# Auditoria e integração de legislação e atos normativos

**Data da auditoria:** 15 de dezembro de 2026  
**Fonte primária:** [Swagger do SAPL da Câmara Municipal de Parauapebas](https://sapl.parauapebas.pa.leg.br/api/schema/swagger-ui/)  
**Fonte institucional complementar:** [Competências organizacionais da Câmara](https://mail.parauapebas.pa.leg.br/portal/competencias-organizacionais)

## O que a aplicação entrega

- `/legislacao` pesquisa normas jurídicas publicadas no SAPL, com filtros de palavra-chave, número, ano, tipo, autoria, assunto, esfera federativa, data final de vigência informada e intervalo de publicação.
- `/legislacao/:id` consulta uma norma individual e apresenta seus metadados, texto articulado e dispositivos retornados pelo SAPL, vínculos entre normas, anexos e publicações que estejam relacionados na API.
- A listagem separa leis municipais dos demais tipos de norma do Legislativo usando o tipo e a esfera federativa retornados pela fonte.
- A área de atos administrativos informa que o acesso público à rota de tipos de documentos administrativos não foi confirmado (HTTP 401). Ela oferece as referências institucionais consultadas e não simula uma listagem.

## Endpoints e campos mapeados

| Recurso | Endpoint SAPL | Campos/relacionamentos usados |
| --- | --- | --- |
| Normas | `/api/norma/normajuridica/` e `/{id}/` | `id`, `numero`, `ano`, `tipo`, `esfera_federacao`, `ementa`, `indexacao`, `observacao`, `data`, `data_publicacao`, `data_vigencia`, `texto_integral`, `materia`, `autores`, `assuntos`, `link_detail_backend` |
| Tipos | `/api/norma/tiponormajuridica/` | `id`, `sigla`, `descricao` |
| Autoria | `/api/norma/autorianorma/` | `autor`, `norma`; autor é expandido para obter nome e id |
| Assuntos | `/api/norma/assuntonorma/` | id e assunto ligados à norma |
| Relações entre normas | `/api/norma/normarelacionada/` | norma principal/relacionada, tipo do vínculo e resumo; a aplicação consulta os dois sentidos para mostrar referência bidirecional |
| Anexos da norma | `/api/norma/anexonormajuridica/` | arquivo, assunto do anexo, ano e norma |
| Legislação citada | `/api/norma/legislacaocitada/` | registros de citação associados à norma |
| Texto articulado | `/api/compilacao/textoarticulado/` | id, ementa, número, ano, tipo e relação com o objeto normativo |
| Dispositivos | `/api/compilacao/dispositivo/` | ordem, nível, rótulo, texto, início/fim de vigência e marcas de revogação/inconstitucionalidade |
| Publicações | `/api/compilacao/publicacao/` | data, edição/número, ano, URL externa e texto articulado relacionado |
| Tipos de documento administrativo | `/api/protocoloadm/tipodocumentoadministrativo/` | endpoint documentado; a consulta pública realizada respondeu HTTP 401 |
| Documentos administrativos | `/api/protocoloadm/documentoadministrativo/` | o schema documenta número, ano, tipo, assunto, autor, texto integral, anexos e tramitação; não se exibe dado sem acesso público verificado |
| Anexos administrativos | `/api/protocoloadm/documentoacessorioadministrativo/` | anexos do módulo administrativo descritos no schema |
| Tramitação administrativa | `/api/protocoloadm/tramitacaoadministrativo/` | histórico de tramitação descrito no schema |
| Vínculo documento–matéria | `/api/protocoloadm/vinculodocadminmateria/` | relação do documento administrativo com matéria legislativa |

O SAPL usa paginação. A integração percorre páginas da listagem com limite de concorrência e mantém resposta filtrada em cache por 90 segundos. As buscas textuais examinam os campos de título/identificador, ementa, indexação, tipo, esfera, autoria e assuntos retornados para o conjunto filtrado.

## Filtros e interpretação

- A API de normas aceita filtros por tipo, ano, número, autoria, assunto, esfera federativa e datas de publicação. A aplicação faz a busca textual sobre os registros retornados.
- A esfera federativa do schema usa `M` (municipal), `E` (estadual) e `F` (federal).
- `data_vigencia` é mostrada como **data final de vigência registrada**. Ausência de data não é tratada como confirmação de vigência atual.
- A aplicação não calcula percentual de vigência nem deriva revogação a partir da ausência de uma relação. Vínculos e marcas de dispositivos são apresentados somente quando o SAPL os fornece.
- O conteúdo do texto articulado é composto a partir dos dispositivos ordenados pelo campo `ordem`; o HTML da fonte é convertido em texto antes de renderizar.
- Autoria ausente, assunto ausente, matéria não vinculada e arquivo não retornado são exibidos como informação ausente na fonte, sem completar dados por inferência.

## Categorias institucionais

A interface permite iniciar uma busca por Lei Orgânica, Regimento Interno, Leis Ordinárias, Leis Complementares, Resoluções, Decretos Legislativos, Portarias, Regulamentos Internos, Instruções Normativas, Atos da Mesa Diretora, Estatuto dos Servidores e Plano de Cargos e Carreiras. As categorias não exibem contagens artificiais. O resultado depende de registros de título/ementa no acervo acessível do SAPL.

Na consulta usada para conferir os destaques, o SAPL retornou a Lei Orgânica Municipal nº 1/2009 (registro 2271, com ementa indicando atualização até a emenda de 2024), o Regimento Interno nº 1/2016 (registro 601), o Estatuto dos Servidores — Lei nº 4.231/2002 (registro 2272) e o Plano de Cargos — Lei nº 4.629/2015 (registro 51). Esses identificadores apontam para os registros do SAPL; não são uma declaração sobre vigência atual.

Para referências institucionais que não foram confirmadas como registros acessíveis na API, a página aponta para a fonte complementar da Câmara. A página institucional lista, entre outros conteúdos, a Lei Orgânica, o Regimento Interno e o plano de cargos. Os links externos são apresentados como referência, não como prova de vigência ou substitutos de um registro normativo individual.

## Limitações verificadas

1. O schema do SAPL descreve recursos de documentos administrativos, mas a chamada pública à rota `/api/protocoloadm/tipodocumentoadministrativo/` respondeu HTTP 401 durante a auditoria. A aplicação sinaliza a limitação e não apresenta o módulo administrativo como completo.
2. Texto integral depende de `texto_integral`, anexos ou dispositivos articulados publicados pela Câmara. Quando não há retorno, a página informa a ausência e mantém o link para a fonte oficial.
3. A relação de alterações e revogações depende do preenchimento de `normarelacionada` e dos dispositivos do texto compilado. Um vínculo ausente não significa que a norma nunca tenha sido alterada.
4. A listagem de normas jurídicas não representa, por si só, todo documento administrativo expedido pela Câmara ou pela Prefeitura. Os atos do Executivo e as publicações municipais devem ser consultados em seus próprios canais oficiais.

## Referências oficiais consultadas

- [Swagger/API do SAPL](https://sapl.parauapebas.pa.leg.br/api/schema/swagger-ui/)
- [Pesquisa pública de normas no SAPL](https://sapl.parauapebas.pa.leg.br/norma/pesquisar/)
- [Texto articulado do Regimento Interno no SAPL](https://sapl.parauapebas.pa.leg.br/ta/17/text)
- [Competências organizacionais da Câmara](https://mail.parauapebas.pa.leg.br/portal/competencias-organizacionais)
- [Diário Oficial do Município](https://apps.ioepa.com.br/Parauapebas/Busca)

