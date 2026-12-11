# Auditoria de produção e Egress da Loja SW3

## Produção verificada

- Supabase `irobrain`, projeto `chpdmevgnkjihwbaajkl`, PostgreSQL 17.11. O projeto vinculado coincide com o host Supabase configurado localmente.
- Antes da operação, o histórico oficial terminava em `0042`. A simulação inicial do CLI 3.4.0 selecionou 16 arquivos. A tabela `equipes` já existia. As migrations `0060`, `0061` e `0062` foram aplicadas seletivamente após simulações separadas. Os registros anteriores ausentes foram preservados.
- O serviço de backups físicos retornou uma lista vazia e PITR desabilitado. Para a onda aplicada, a recuperação dos objetos é por DDL. Foram capturadas as definições e permissões do estoque antes das mudanças. A aplicação foi separada em duas ondas, com a primeira verificada antes da segunda.
- O Worker `loja-sw3` serve 100% do tráfego na versão `e4d84c4a-a0dd-4efd-9f6a-2482c895e946`. O HTTPS público respondeu e redirecionou a raiz para `/loja`. A consulta ao GitHub retornou `518dadebcb1812d54b0fe8fcbcea1751f07911c6` para a `main`. A versão do Worker não traz tag ou mensagem que prove a relação com esse commit.
- A branch local `otimizacao-total` tinha 122 entradas de alterações locais antes desta rodada e divergia da referência `origin/main` que estava no workspace. A recuperação local está em `/tmp/sw3-recuperacao.MgepJ6`, com o HEAD, patch binário e arquivos não rastreados. Essa pasta é temporária.
- Código-fonte do Iro localizado no workspace vizinho. Em `ccpy/splitstore.py`, a busca de um jogador usa projeção ampla de `player_status` e `player_vars`; a busca global de variável dinâmica transfere o JSON `vars` de todos os jogadores. A autoria desse tráfego e o processo em execução precisam de verificação no ambiente do bot.

| Migration | Local | Produção | Evidência |
|---|---|---|---|
| 0060 | PostgreSQL 17.5 | Aplicada nesta operação | Registro, corpo atualizado e grants confirmados |
| 0061 | PostgreSQL 17.5 | Aplicada nesta operação | Índice válido, execução concedida a `authenticated` e negada a `anon`. RLS da tabela confirmada na pré-validação |
| 0062 | PostgreSQL 17.5 | Aplicada nesta operação | Quatro triggers novos ativos e trigger de importação do Iro preservado. RPC parcial, resumo calculado e contagem de cupons presentes |

O PostgREST anônimo respondeu HTTP 200 ao resumo e à RPC parcial. A RPC retornou duas linhas para dois IDs públicos e zero para uma lista vazia. O CLI somente leitura, que usa outro papel, retornou erro de permissão quando tentou invocar a RPC; a verificação foi refeita via PostgREST. Nenhuma compra ou alteração de estoque real foi usada como teste.

A loja publicada respondeu HTTP 200 em `/loja`. O endpoint publicado respondeu HTTP 200 a `escopo=estoque&ids=0`, enquanto a versão local rejeita esse parâmetro. A cópia de leitura da `main` remota confirmou que seu handler ainda carrega o snapshot global. O site não foi publicado nesta operação.

A `main` remota contém seis commits após a referência local conhecida, incluindo alterações no mural, inventários e cupons. Também contém as migrations `0053` a `0056` no diretório oficial, ausentes desse diretório no checkout de trabalho. A `0059` da `main` tem conteúdo diferente do arquivo local. Isso impede tratar os dois diretórios como equivalentes ou publicar diretamente a árvore local.

## Evidência de consultas

Contagens acumuladas de `pg_stat_statements` para papéis da API, agrupadas por menção ao objeto. Uma consulta pode aparecer em mais de um grupo. O último reset global foi em 14/11/2026 às 15:47 UTC, com zero desalocações informadas. A data de início de cada entrada e a origem site ou bot variam.

| Objeto | Chamadas observadas |
|---|---:|
| `vitrine_iro` | 20.983 |
| `garganta_itens` | 15.507 |
| `audit_log` | 12.437 |
| `player_status` | 11.042 |
| `player_vars` | 9.036 |
| `leth_shop_stock` | 435 |

Essas contagens não representam Egress faturado ou número de entidades no JSON. O consumo atual por serviço e a margem da cota ainda precisam ser obtidos na página de uso da organização. Os números históricos de 4,31 GB e 1,53 GB pertencem à auditoria anterior. [Métricas de Egress no Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/egress)

## Mudanças locais

| Operação | Comportamento anterior | Comportamento implementado |
|---|---|---|
| Sinal da configuração da Garganta | Consultava configuração e lista de itens | Consulta apenas configuração. Eventos de itens continuam usando a recuperação completa |
| Rajada de sinais de um combate | O temporizador podia iniciar outra leitura enquanto havia resposta pendente | Uma leitura por vez, com uma reconciliação para sinais acumulados durante a leitura |
| Assinatura de combate | Mudanças entre a leitura inicial e a conexão podiam esperar o próximo sinal | O estado é reconciliado quando a assinatura fica pronta, inclusive após reconexão |
| Sincronização HTTP | Sem medida por escopo nesta rota | Telemetria opcional de 1% com status, duração, bytes JSON e reutilização do snapshot anônimo |

A medição fica inativa por padrão. A variável de ambiente de servidor `SW3_TELEMETRIA_SINCRONIZACAO=1` habilita a amostra. Os logs não incluem conteúdo, cookies, URLs com parâmetros ou identidades. Um HTTP 304 tem corpo vazio, mesmo quando a aplicação já consultou a origem para gerar a ETag. Os bytes medidos são do JSON da aplicação antes da compressão. O snapshot medido é o cache anônimo em memória da rota, separado do cache da Cloudflare e das métricas do Supabase.

Os estados financeiros, permissões, assets, CSS e regras de combate não foram editados por esta rodada. A lista inicial e os eventos de itens da Garganta ainda usam uma consulta ampla. O histórico do combate ainda vem no snapshot. Não há economia de Egress comprovada em produção.

## Validação

- TypeScript passou. ESLint teve zero erros e 39 avisos na medição final, contra 40 no início. A medição inicial tinha 35 avisos de atualização síncrona em efeitos, quatro de pureza e um de navegação. A limpeza geral desses avisos continua pendente.
- Passaram 17 cenários de cargos, oito de cartão e cinco de Egress. A suíte anterior com PostgreSQL 17.5 embarcado reaplicou as 58 migrations do workspace, verificou o índice com 50 mil registros sintéticos e validou permissões de auditoria e comportamento dos avisos de estoque.
- O build padrão do Next.js 16.5.0 com Turbopack falhou ao tentar abrir uma porta para um subprocesso. O pacote OpenNext compilou em cópia temporária com webpack, fontes mockadas, ambiente Supabase vazio e verificação de tipos via API do TypeScript. Esse pacote valida a compilação isolada.
- O ambiente Python disponível não contém `pytest`, por isso a suíte do Iro não rodou. A atividade do processo externo, os testes visuais, as regressões de navegador das novas mudanças, a matriz de múltiplas abas e a carga escalonada não foram validados nesta rodada.

## Recuperação e verificação de uma publicação

Reconcilie cada efeito das migrations anteriores sem registro contra o catálogo remoto, incluindo RPCs, grants e RLS. O CLI pode exigir `--include-all` para considerar arquivos anteriores à última versão registrada. Revise o conjunto individualmente antes de usar essa opção. Para reverter os avisos da `0062`, restaure o trigger de estoque a partir da definição remota capturada e mantenha as RPCs aditivas enquanto houver possibilidade de consumidores ativos. Para reverter a `0060`, preserve o trigger de importação e restaure o corpo da função conforme a captura. A reversão de objetos deve ser versionada. [Referência do Supabase CLI](https://supabase.com/docs/reference/cli/introduction)

O fluxo de publicação precisa partir da `main` remota e transferir somente um diff revisado, após confirmar a compatibilidade do site e do banco. A versão ativa registrada acima é a candidata a rollback desta inspeção. Verifique novamente o ID antes de publicar. Um rollback de Worker não restaura o banco. [Rollback de Workers](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

Após uma publicação confirmada, registre Egress diário e acumulado no painel da organização em T0, 1 h, 6 h, 24 h, 48 h, 72 h, 7 dias e 30 dias. Compare períodos equivalentes e registre usuários ativos, compras, alterações de estoque, ações de staff e atividade do Iro. Acompanhe `vitrine_iro`, `vitrine_iro_itens` e `audit_log` separadamente, junto de latência, erros e custo do banco. Os limiares de 50%, 65%, 75%, 85%, 90% e 95% aplicam-se à cota efetivamente confirmada. Nenhum alerta ou agendamento foi ativado nesta rodada.
