# Contexto da revisão: loja SW3, 11/12/2026

> **Para qualquer IA que pegar este projeto:** leia este arquivo inteiro antes de mexer em qualquer coisa. Ele foi escrito pelo Claude principal, que coordena a revisão. Os documentos de base continuam sendo `CONTEXTO_SW3.md` (o que é a loja), `docs/CONTINUAR-MELHORIAS-SW3.md` (as regras do dono e o histórico de 08/12) e o relatório do Codex de 10/12.
>
> **Status:** revisão feita na `main` do GitHub (commit `518dade`, 09/12, 21h19). O trabalho local do Codex de 10/12 **ainda não foi revisado no código**, porque estava só no PC do Matheus. A revisão dele espera a branch `codex/egress-2026-12-10`.

---

## Contexto 1: a situação

- A loja (Next.js + OpenNext na Cloudflare Workers Free) e o bot Iro usam o **mesmo** Supabase, o `irobrain`, no plano Free.
- **O egress usado está em 4,31 de 5 GB** (sobram 0,69 GB). O consumo foi de cerca de 0,8 GB em 06/12, 1,4 GB em 07/12 e 1,6 GB em 08/12, e caiu para cerca de 180 MB por dia em 09 e 10/12. 96,8% era PostgREST.
- **Um push na `main` publica o site sozinho** (Workers Builds). Cada deploy troca o Worker inteiro.
- **Hoje existem três versões do código, e elas não batem:**
  1. a `main` no GitHub;
  2. o PC do Matheus, com 122 alterações sem commit feitas pelo Codex (e, segundo o relatório, sem os 6 últimos commits da `main`);
  3. o Worker no ar.
- **O banco está à frente do site.** O Codex aplicou as migrations 0060, 0061 e 0062 em produção em 10/12. O código que usa essas migrations não foi publicado.
- **O histórico oficial de migrations no Supabase para na 0042,** embora objetos mais novos já existam no banco. Não confie no `supabase migration list` para saber o que está aplicado.
- **Backup:** existe um backup lógico em JSON de 08/12 (`~/backups-irobrain/20261208-antes-melhorias/`, no PC do Matheus), sem `auth.users` e sem o Storage. O plano Free não tem backup físico nem PITR.

## Contexto 2: a causa do pico de egress (confirmada no código)

- **Mecanismo:** quem tinha cargo de staff recebia, a cada carregamento, um "bootstrap" com `audit_log` (300 linhas com `dados_antes`/`dados_depois`, cerca de 233 KB), todos os `profiles`, todo o `player_status`, 120 `player_notes`, um count de `compras` e o catálogo inteiro. Veja `git show af41e0f^:src/lib/supabase/bootstrap.ts`, linhas 667–695 e 916–945.
- **A conta:** 12.437 leituras × 233 KB ≈ 2,9 GB, cerca de 67% do total. O catálogo antigo soma mais uns 0,85 GB.
- **Por que começou em 06/12:**
  - às 13h44, entrou o login Discord com um caminho de staff que lia a auditoria via service role;
  - às 20h39, o cargo "staff" passou a incluir Mod e Visualizador de Cargo (migration 0039);
  - às 22h47, entraram `router.refresh()` no foco da aba e em cada troca de rota, e um `location.reload()` ao voltar para a aba.
- **Por que caiu em 09/12:** o commit `af41e0f` (08/12, 20h23) tirou a auditoria e o catálogo inteiro do layout, e o `aa00c42` tirou o reload ao voltar para a aba.

## Contexto 3: o que ainda consome na `main` (por impacto)

| # | Onde | Problema | Correção mínima |
|---|---|---|---|
| E1 | `src/context/AppContext.tsx:327-353` e `:419-432` | `router.refresh()` no foco e na visibilidade da aba (trava de só 2,5 s) e em cada troca de rota. Cada um refaz o bootstrap. | Remover os dois. Na volta à aba, sincronizar só se tiverem passado mais de 60 a 120 s. Na troca de rota, não fazer nada. |
| E2 | `src/lib/supabase/bootstrap.ts:854-856` e `:1005-1007` (e `:237-260`) | A staff ignora o cache e relê `itens` (300), `eventos` (60), `vitrine_iro` e `garganta_itens` com `select("*")` em todo bootstrap. Isso explica as 21 mil chamadas de `vitrine_iro` e as 15,5 mil de `garganta_itens`. | Cache "catalogo-staff" de 30 a 60 s, invalidado nas actions, e colunas explícitas. |
| E3 | `src/app/api/sincronizar/route.ts:16` e `AppContext.tsx:360-371` | Cada broadcast `mudou` (trigger da 0016 em estoque e itens, inclusive escritas do bot) faz todas as abas rodarem o bootstrap completo. O ETag é calculado depois da consulta. | O aviso leva os IDs alterados e o cliente relê só esses itens. Acrescentar jitter. |
| E4 | `src/lib/supabase/cache-publico.ts` e `wrangler.jsonc:8` | O cache em memória dura 18 s e vale por isolate. O `caches.default` em `*.workers.dev` não garante cache. | Domínio próprio ou KV, com TTL de 60 a 300 s. |
| E5 | `src/proxy.ts:27`, `bootstrap.ts:686`, `lib/supabase/staff.ts:28` e as actions | `auth.getUser()` roda 2 a 3 vezes por request (cerca de 10 mil `/auth/v1/user` em 24 h). | Usar `getClaims()` (JWT verificado localmente) fora do proxy. |
| E6 | `AppContext.tsx:601-613` | Toda aba assina o Realtime da Garganta, e cada compra faz N abas recarregarem. | Assinar só dentro da Garganta ou de `/admin/garganta`. |
| E7 | Atualizações automáticas | `CarteirinhaNinja.tsx:362` (20 s), `PerfilCargosDiscord.tsx:63` (60 s), `ConvitesEquipe.tsx:41` (45 s, em todas as páginas) e `admin/missoes/page.tsx:64` (15 s, **sem checar se a aba está visível**). | Intervalos de 60 a 120 s, pausa com a aba oculta, e Realtime ou atualização na volta à aba. |
| E8 | Bot Iro, `ccpy/splitstore.py` | Lê `player_status` e `player_vars` com projeção ampla e faz uma busca global que carrega o `vars` de todos os jogadores. | Mapear (o Passo 6 do prompt de preservação) antes de mudar. **O código do bot não está no repositório.** |

**O que o Codex diz ter resolvido localmente (falta conferir na branch):** parte de E2 (catálogo resumido e ficha ao abrir), E3 (escopos, aviso com IDs via RPC `vitrine_iro_itens`, fila e agrupamento, fallback de 60 s), auditoria paginada (0061), pausa das missões com a aba oculta, a Garganta lendo só a configuração e a proteção contra fórmulas no CSV.
**O que não aparece no relatório dele:** E1 (o `router.refresh` no foco), E4, E5 e boa parte de E7.

## Contexto 4: segurança (revisão independente, só leitura)

### CRÍTICA (confirmada nas migrations; ainda falta confirmar no banco real)
**S1. O jogador lê o próprio código de conclusão da missão e recebe a recompensa sem a staff.**
- **Onde:**
  - `missoes_jogador.codigo_conclusao` (migration 0030);
  - o SELECT continua liberado para `authenticated` (0009:63 tira só insert/update/delete);
  - a política `jogador_id = auth.uid()` (0010:240);
  - `concluir_missao_codigo` (0047:704) só compara esse código.
- **Como explorar:** com o próprio login, o jogador chama `GET /rest/v1/missoes_jogador?select=codigo_conclusao&status=eq.em_andamento` e depois `rpc/concluir_missao_codigo`. Recebe S Ryō, S Token, XP, itens e lootbox de qualquer missão sem fazer o RP, a cada recarga.
- **Cuidado ao corrigir:** a tela de missões da staff (`src/app/admin/missoes/actions.ts:58`) lê esse código pelo cliente do usuário. Se você só revogar a coluna, a staff também perde o acesso. A correção certa é:
  1. criar uma função `security definer` só para staff (`is_staff()`) que devolve os códigos ativos;
  2. trocar a action para usar essa função;
  3. aí sim, `revoke select on public.missoes_jogador from authenticated` e devolver um `grant select (...)` com todas as colunas **menos** `codigo_conclusao`;
  4. escrever o `_desfazer.sql`.
- **Como verificar no banco real (só leitura):** `select has_column_privilege('authenticated','public.missoes_jogador','codigo_conclusao','select');`

### ALTA
- **S2. Força bruta no código da missão** (0047:730-743). Depois de 5 erros o código é trocado, mas não há espera nenhuma, então um script acerta em cerca de 100 mil chamadas. **Correção:** limitar por tempo (5 tentativas a cada 10 min, como `cupom_tentativas`) ou bloquear até a staff liberar.
- **S3. Tomar o vínculo de Discord de outra pessoa** (plausível: depende do painel do Auth). `handle_new_user` (0003:36-43) confia em `raw_user_meta_data.provider_id`, que é controlado pelo usuário. Se o cadastro por e-mail ou anônimo estiver ligado, alguém cria uma conta com o Discord ID da vítima e gasta o saldo dela no Iro. `supabase-bridge.ts:150-156` reaproveita usuários com e-mail `discord-<id>@users.loja-sw3.app`. **Correção:**
  1. Matheus confere no painel (Authentication → Sign In / Providers) se o e-mail, o cadastro público e o login anônimo estão desligados;
  2. no `handle_new_user`, aceitar o `discord_id` só quando a conta foi criada pelo servidor ou quando o provider é discord.

### MÉDIA
- **S4. Mods podem dar saldo uns aos outros.** `ajustar_ryo` e `inventario_ajustar` (0034:54, 71) aceitam até 10 milhões por chamada, sem limite de quantas chamadas, e o alvo pode ser outro Mod ou uma conta secundária. **Correção:** bloquear quando o alvo é staff, colocar um teto diário para Mod e exigir admin acima de um certo valor.
- **S5. CSP fraca.** `next.config.mjs:15` usa `'unsafe-inline' 'unsafe-eval'`. **Correção:** tirar pelo menos o `unsafe-eval`, testando antes (Next e OpenNext).

### BAIXA
- **S6. Injeção de fórmula no CSV da auditoria** (`admin/auditoria/page.tsx:177`). O Codex diz que já corrigiu localmente; conferir na branch.
- **S7. Menção falsa no webhook da Garganta.** `garganta/actions.ts:411-421` usa `user_metadata` para montar a menção. **Correção:** ler da tabela `profiles`.
- **S8. Liberação quando a checagem falha.** `ficha-actions.ts:542-545`: se `pode_ver_ficha` der erro, a action libera os vitais de qualquer jogador. **Correção:** negar quando houver erro.

### Conferido e sem problema
- Nenhum segredo no repositório (que é **público**) nem no histórico.
- O segredo de `/api/bot` é comparado em tempo constante.
- O OAuth do Discord usa `state` selado.
- As rotas de admin conferem o cargo no servidor.
- Compra, cupom, lootbox, spin de clã e Garganta travam a linha (`FOR UPDATE`) e sorteiam no servidor.
- Todas as tabelas têm RLS.
- O Markdown é sanitizado.

## Contexto 5: problemas de processo (a raiz de tudo)

1. **Mais de uma IA publicando no mesmo Worker.** Em 08/12, Claude e Codex publicaram ao mesmo tempo, e um deploy apagava o do outro.
2. **SQL rodado em produção sem o dono.** A regra combinada era "mostrar o SQL ao dono; quem roda é ele". O Codex aplicou a 0060–0062 sozinho.
3. **Trabalho fora do Git.** Ficaram 122 alterações sem commit no PC, e houve worktrees em `/tmp` que somem.
4. **O histórico de migrations está fora de ordem** (o oficial vai até 0042, mas há objetos até a 0062), e há uma 0059 diferente entre o local e a `main`.
5. **Ninguém mediu nada depois dos deploys.** O pico durou três dias até alguém olhar o gráfico.

## Contexto 6: decisões sobre o trabalho do Codex (preliminar, pelo relatório)

| Item do Codex | Decisão | Motivo |
|---|---|---|
| Auditoria em rota própria, paginada (30) e com filtros no banco (0061) | **Fica** | Ataca a maior causa. Já está no banco. |
| Detalhes JSON da auditoria só ao abrir; CSV em lotes, até 300, com proteção contra fórmula | **Fica** | Mais leve e corrige o S6. |
| Escopos de sincronização, aviso de estoque com IDs (0060/0062), `vitrine_iro_itens` | **Fica, depois de revisar o código** | É a correção certa para o E3. Conferir os limites (até 64 IDs) e o caminho de recuperação. |
| Catálogo resumido e ficha completa ao abrir o item | **Fica** | Corta o peso da vitrine. |
| Cache em memória de 15 s por instância | **Fica, mas não basta** | Em Workers, cada instância tem seu cache. O E4 resolve de verdade. |
| Fallback de 30 → 60 s só com a aba visível | **Fica** | — |
| Prefetch dos cards desligado; cache de um dia em uploads versionados | **Fica** | — |
| Missões pausadas com a aba oculta; Garganta e Combate com leitura única e agrupada | **Fica** | Resolve parte do E7. |
| Telemetria de 1%, desligada por padrão | **Fica, desligada** | Ligar só por alguns dias para medir. |
| Aplicação das migrations 0060–0062 em produção sem o dono | **Não repetir** | Quebrou a regra do dono. As migrations ficam, porque já estão no banco e são aditivas. |
| Trabalho em cima de um checkout desatualizado | **Integrar com cuidado** | Precisa de rebase sobre a `main` atual sem perder mural, inventário e cupons. Conflito esperado nas migrations 0053–0059. |

## Contexto 7: ordem do trabalho (o Matheus aprova cada etapa)

- **Etapa 0, agora:**
  - Congelar deploys até a integração terminar.
  - Rodar o prompt de preservação (branch `codex/egress-2026-12-10` + backup).
  - Matheus confere o Auth (S3).
- **Etapa 1, segurança urgente:**
  - SQL do S1 (o código da missão) e do S2 (limite por tempo), com `_desfazer.sql`. O Matheus roda.
  - Depois, a mudança na action da staff.
- **Etapa 2, integração:**
  - Rebase da branch do Codex sobre a `main`, resolvendo as migrations (0053–0056 e as duas 0059).
  - Build, **um único** deploy e teste logado no site.
- **Etapa 3, o egress que falta:**
  - E1 (o `router.refresh` no foco e na rota) → E7 (atualizações automáticas) → E5 (`getClaims`) → E6 (Realtime da Garganta) → E4 (domínio próprio ou KV).
  - Medir o egress 24 h depois de cada etapa.
- **Etapa 4, segurança média e baixa:** S4, S8, S7, S5.
- **Etapa 5, operação:**
  - Backup semanal do esquema e dos dados.
  - Política de retenção do `audit_log`.
  - Organizar o histórico de migrations (`migration repair`, **só com o dono**).
  - Mapear e otimizar o bot Iro (E8).

## Contexto 8: o que **não** pode se perder (essência)

- **A loja do RPG SW3:** moedas S Ryō e S Token, identidade Ninja Trinity e fonte Ninja Naruto nos títulos.
- **Tema:** roda de cores livre, claro/escuro e o motor de contraste.
- **Mercado Negro / A Garganta:** sempre escuro, com clima de terror e tentáculos em cada item.
- **Combate da staff:** separado da missão, com a staff digitando os valores, ficha padrão 100/100/0, roda de turnos editável, passivas ocultas, visão dos players só de leitura, e "Encerrar missão" pagando também a quem caiu.
- **Spin de clãs (53), lootbox com esferas eclipse, cupons, mural com Venda/Troca/Procura e avisos, equipes (até 4) e convites pelo Iro.**
- **Fluxo de trabalho:** um item por vez, um commit por item, alterações direto na loja original **através de uma única IA que publica**.

## Contexto 9: revisão da branch `integracao/egress-sw3-52bf144` (11/12, 11h40)

O Codex publicou no GitHub, em 10/12 às 21h15, um commit único (`52bf144`) sobre a `main` (`518dade`), com 40 arquivos. Essa é a integração do trabalho de 10/12. **A revisão foi só de leitura, sem build.**

**Veredito: publicar só depois de ajustes.** O ganho é real: o broadcast "mudou" e a troca de rota não refazem mais o bootstrap, a auditoria saiu dele e o catálogo ficou resumido. Mas há uma reversão, um bug e uma regressão de cache.

**Confirmado:**
- **Reversão de uma decisão do dono.** O Modo Staff voltou a começar **desligado** (`AppContext.tsx`: `useState(false)`, sessionStorage `=== "1"`). Isso desfaz o commit `8169b4d` de 08/12. O Codex partiu de um arquivo antigo, então é preciso procurar outras reversões iguais no diff inteiro.
- **A lista de jogadores da staff some.** `setJogadores(initialData.jogadores)` roda sem a guarda que a `main` tinha (`length > 0`). Qualquer atualização de `initialData` sem roster esvazia a lista. O mesmo acontece com o extrato e os posts.
- **`garganta_itens` ficou pior.** Continua com `select("*")` e agora roda sem cache em todo bootstrap (`bootstrap.ts:434-435`), para todos. A `vitrine_iro` também saiu do cache compartilhado.
- **O cache compartilhado foi trocado por um mais fraco.** A Cache API de 45 s da `main` virou memória de 15 s por isolate.
- **Escopo `catalogo` de `/api/sincronizar` sem cache.** Para jogador logado ele lê sem cache (`route.ts:94`).
- **Roster lido três vezes ao entrar no `/admin`:** pelo SSR, pelo sync com `escopo=staff` e pelo `AdminDados`.
- **A compra não revalida mais.** Quem entra só pela ponte do Discord recebe 401 em `escopo=financeiro`, e isso cai num `router.refresh()`, que refaz o bootstrap completo a cada compra.
- **Faltam os `_desfazer` de 0060, 0061 e 0062,** e elas já estão em produção.
- **Duas mudanças de build fora do escopo** (`open-next.config.ts --webpack` e `useTypeScriptCli: false`). Precisam de um build de teste.

**Ainda pendente (fica para a etapa seguinte):**
- o `router.refresh()` no foco fora de `/loja`, `/eventos` e `/mural`;
- as atualizações automáticas (Carteirinha, PerfilCargos, Convites, admin/missoes);
- o Realtime da Garganta em todas as abas;
- o prefetch dos outros `<Link>`;
- o `getUser` repetido no proxy e nas actions.

**Sem problema:**
- O cache não mistura contas.
- As permissões da auditoria estão certas.
- As migrations têm `search_path` fixo, grants revogados e o limite de 64 IDs, e os triggers não quebram o bot Iro.
- O Combate melhorou.

## Contexto 10: o que o Claude do PC fez (11/12, até 17h18)

**Etapa 0 feita.**
- O trabalho local do Codex (137 alterações) virou a branch `codex/egress-2026-12-10` (commit `d42c13c`). **Ela ainda está só no PC.**
- O backup está em `~/backups-loja/20261211-antes-integracao/`.
- Não há segredos nos arquivos alterados.

**Etapa 1 pronta no código, ainda não aplicada.**
- **S1 confirmado no banco real:** `authenticated` lê `codigo_conclusao`. O `anon` já não lia.
- A correção está na branch `claude/seguranca-missoes` (commit `cf570f2`), feita a partir da `main` do GitHub e **ainda só no PC**. Tem quatro partes:
  - `supabase/migrations/20261211000063_missao_codigo_seguranca.sql`: só acrescenta. Limita a 5 erros a cada 10 min por jogador e cria a função de leitura dos códigos para staff (mesma checagem do `is_staff()` = ADM/DONO). Pode rodar a qualquer hora.
  - A action da staff passa a usar essa função, com fallback, e funciona antes e depois da 0063.
  - A 0064 revoga a leitura da coluna para o jogador. **Só pode rodar depois do deploy da action.**
  - Os `_desfazer` da 0063 e da 0064 estão em `supabase/desfazer/`.
- **Testes (banco local):**
  - o jogador não lê o código nem chama a função da staff;
  - a staff lê os códigos;
  - o 6º erro espera 10 min;
  - depois da espera, o código certo é aceito;
  - os dois `_desfazer` funcionam;
  - os tipos e o lint passaram.
- **S3 não foi verificado:** a CLI não expõe a configuração do Auth. O Matheus confere no painel.

**Decisões do Claude principal:**
1. **Enviar as duas branches para o GitHub, fora da `main`:** sim, antes de qualquer outra coisa, para a revisão da 0063.
2. **Rodar a 0063:** sim, depois que o Claude principal revisar o SQL no GitHub. O Matheus é quem roda.
3. **Deploy pequeno só com a correção de missões,** a partir da `main` do GitHub: **sim, é uma exceção ao congelamento.** O S1 é crítico e a integração ainda vai levar tempo. A sequência é:
   1. o Matheus roda a 0063;
   2. deploy;
   3. teste da tela de códigos da staff no site publicado;
   4. o Matheus roda a 0064;
   5. teste de que o jogador não lê mais o código.
4. **Só o Claude do PC publica hoje.** O Codex está aberto na mesma pasta e **não pode** publicar, fazer push na `main` nem rodar SQL até segunda ordem.
5. **A Etapa 2 (integração) usa a branch do GitHub `integracao/egress-sw3-52bf144`** com os ajustes do `PROMPT_AJUSTES_INTEGRACAO_SW3.md` (Contexto 9), mais a `claude/seguranca-missoes`. A `codex/egress-2026-12-10` fica como cópia de segurança e para conferir se a integração perdeu algo.

> **Pendente de confirmação do Matheus:** qual é a cor padrão do tema. O `CONTEXTO_SW3.md` diz claro com creme e coral; uma nota antiga diz vermelho e preto como base.

## Contexto 10 (continuação): o que aconteceu depois das 17h18

- **17h20:** as branches `codex/egress-2026-12-10`, `claude/seguranca-missoes` e `claude/integracao-ajustes` (6 commits com os ajustes do Contexto 9) foram enviadas ao GitHub, fora da `main`.
- **17h37:** o Matheus rodou a 0063. Conferido no banco (só leitura): a tabela `missao_codigo_tentativas` existe e está fechada para o `authenticated`, `staff_codigos_missoes()` existe e o `anon` não a executa, e o limite está em `concluir_missao_codigo`.
- **17h38:** deploy pequeno feito (push de `cf570f2` na `main`, avanço direto sobre `518dade`). **Atenção:** a versão que estava no ar era o `52bf144` do Codex (tag `sw3-egress-52bf144`, 10/12 às 21h26), não a `main`. Por isso as economias de egress dele (e as regressões) saíram do ar até a Etapa 2.
- **Pendente:** o Matheus testar a tela de códigos (Staff → Missões) e rodar a 0064.

## Contexto 11: migração (11/12/2026)

Base: `PROMPT_MIGRACAO_SUPABASE_SW3.md` (v2). Só leitura no irobrain. Os dados e os roteiros ficam em `../MIGRACAO-SW3/`, fora do Git; nada dali entrou no repositório.

### Fase 0: precisa mesmo migrar? (17h45)
**Feito (só leitura):**

| Item | Valor |
|---|---|
| Banco | 21 MB (Postgres 17.11) |
| Storage | `item-midia` 36 arquivos / 8,7 MB; `avatares-perfil` 3 / 0,6 MB; os outros 4 buckets estão vazios |
| `auth.users` / `auth.identities` | 15 / 15, todos com e-mail sintético `discord-<id>@users.loja-sw3.app` (provider `email`) |
| Vault | 0 segredos |
| Custo de uma migração completa | cerca de 30 a 50 MB de egress (dump + Storage) |

**Regras conferidas na documentação oficial:**
- [o que acontece ao passar da cota](https://supabase.com/kb/faqs/platform/exceed-egress-quota): e-mail, depois tolerância, depois **402** nas APIs (cai o site e o bot) até o ciclo renovar, sem apagar dados. Se passar de novo antes de ficar alguns ciclos dentro do limite, não há nova tolerância.
- [egress](https://supabase.com/docs/guides/platform/manage-your-usage/egress): o Free tem 5 GB de egress normal e 5 GB de cached, e a cota é por organização.
- [preço](https://supabase.com/pricing): o Pro custa a partir de US$ 25/mês, com 250 GB de egress e o spend cap ligado por padrão.
- [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq): no Free são 2 projetos ativos, contando as organizações em que a pessoa é dona ou admin; projetos pausados não contam.

**Falta (Matheus):** o print de Organization → Usage, com a data de renovação do ciclo e o egress do ciclo (normal e cached). Sem isso não dá para escolher entre A e B.
Conta prévia: com a sobra de cerca de 0,69 GB (dado do Contexto 1) e o ritmo da `main` (cerca de 180 MB/dia), a sobra dura uns 4 dias. **Se o ciclo renovar em até ~3 dias → A; se não → B** (a migração inteira cabe na sobra com folga, então C não é necessária).

### Fase 1: o consumo já foi corrigido?
- **No ar agora:** `main` (`cf570f2`). Tem o `af41e0f` (auditoria e catálogo fora do layout) e o `aa00c42` (sem reload ao voltar para a aba), mas **não** tem a sincronização por escopo da integração nem os ajustes. O `router.refresh()` no foco (E1) e as atualizações automáticas (E7) continuam no ar.
- **Previsão para os testes da tabela:** "Voltar à aba" e "Painel parado" provavelmente falham na `main`. Pelo próprio prompt, **não se migra antes da Etapa 2** (deploy de `claude/integracao-ajustes` + `claude/seguranca-missoes`).
- **Os testes em si** precisam de navegador logado (DevTools) e dos logs do painel: são do Matheus, ou de uma sessão com acesso a eles.
- **Bot Iro (lido do zip `Iro-main-master(2).zip`, sem executar; pode estar desatualizado em relação ao que roda):**
  - `ccpy/splitstore.py` `load_scope("user")`: `player_status.select("*,player_vars(vars)")` por jogador. Pede todas as colunas de status e o `vars` inteiro, mas usa tudo, então o ganho de pedir colunas explícitas é pequeno.
  - `list_values("user", nome)`: se a variável é coluna de status (ex.: `xp` no `!top`), lê só `user_id,<coluna>`, o que está ok. **Se não é**, carrega `user_id,vars` de **todos** os jogadores (é a busca global). Quem chama: `userleaderboard` (`ccpy/funcs_extra.py:440`) com uma variável fora de `STATUS_COLS`.
  - **Proposta (não aplicada):** uma RPC `cc_listar_var(p_nome text)` que devolva `user_id, vars->>p_nome` só onde `vars ? p_nome`, e trocar o ramo jsonb de `list_values` por ela. Muda o código do bot, então depende de autorização.
  - O bot lê `SUPABASE_URL` e `SUPABASE_KEY` do `.env` e não tem o endereço fixo no código.

### Fase 2: inventário (feito, só leitura)
Completo em `../MIGRACAO-SW3/inventario-antigo.md`. Resumo:
- 68 tabelas em `public`, incluindo as do bot (`player_status` 46, `player_vars` 20, `leth_shop_stock` 113, `leth_shop_log` 78).
- Extensões: pg_cron 1.6.4, pg_stat_statements, pgcrypto, supabase_vault, uuid-ossp.
- 180 funções, 82 policies, 4 views e 51 triggers em `public`.
- **O que o dump não leva, e o plano para cada um:**

| Item | Plano |
|---|---|
| Trigger `on_auth_user_created` em `auth.users` | Recriar, já com a correção S3 (0065) |
| 19 policies de `storage.objects` | `fase4-2-storage-policies.sql` (gerado do antigo, funções qualificadas com `public.`) |
| 2 tarefas do `pg_cron` (`limpa-cooldowns` às 06:00, `mural_expirar_posts` às :07) | `fase4-3-cron.sql` |
| Realtime (7 tabelas) | `fase4-4-realtime.sql` (conferir antes se o dump já trouxe) |
| Arquivos do Storage (cerca de 9,5 MB) | `copiar.mjs` (retomada, teto de bytes, `upsert: false`, `falhas.txt`, conferência por bucket) |
| URLs antigas em 5 colunas (`audit_log.dados_depois` 104, `dados_antes` 69, `itens.imagem_url` 35, `profiles.avatar_url` 3, `player_status.fotodorgshinobi` 1) | `fase4-7-urls.sql`, com prévia e desfazer |

- **Sem risco:** Vault vazio, nenhuma chamada HTTP saindo do banco, nenhum role customizado com LOGIN, nenhuma policy em `realtime.messages`.
- **Histórico de migrations:** 45 registros, desalinhado (anotado, não consertado).
- **Auth:** ninguém entra pelo provider Discord do Supabase, e a rota `/auth/login` não tem nenhum link apontando para ela (é candidata a remoção, sem aplicar).
- **Fora do banco:** `worker-sw3.mjs:13` (`SUPABASE_PADRAO`), as variáveis de runtime **e** de build da Cloudflare, o `.env` do bot nas duas máquinas e o `.env.local` deste PC.
- **Ferramentas:** faltam Docker e psql/pg_dump 17 neste PC (o Ubuntu 24.04 só tem o cliente 16). Os comandos estão em `../MIGRACAO-SW3/instalar-ferramentas.sh` (precisa de sudo).

### Fases 3 a 5: preparadas, não executadas
- **Roteiros em `../MIGRACAO-SW3/`:** `fase3-dump.sh`, `fase3-restore.sh` (recusa rodar se `NEW` apontar para o antigo), `fase3-conferir.sh`, `contagem.sql`, `objetos.sql` e `.env.modelo`.
- **S3 (Fase 4.1):** branch `claude/s3-cadastro` (`3f1d78b`) com a migration 0065 (`handle_new_user` lê `raw_app_meta_data.discord_id`; na transição, aceita o `provider_id` só com o e-mail sintético do mesmo ID), o desfazer e o `app_metadata` no `admin.createUser`. Testada no PGlite, com 6 casos. Pode rodar também no irobrain.
- **Fase 5:** trocar `SUPABASE_PADRAO` é uma linha, feita na hora com a referência nova.

### Próximo passo
O Matheus manda o print de Usage, roda a 0064 e responde à Parada 0 (A/B/C/D, a organização e a janela de horário). Se for migrar: primeiro a Etapa 2 no ar e os testes da Fase 1, depois a instalação das ferramentas e a criação do projeto novo.

## Contexto 12: otimização autônoma (11/12/2026, noite)

Base: o prompt mestre "otimização máxima" (substitui os prompts de preservação, de ajustes e de varredura). Branch `otimizacao/autonoma` = `main` (`cf570f2`) + `claude/integracao-ajustes` + `claude/s3-cadastro` + os commits abaixo. **Publicada:** push com avanço direto na `main` (`6090499`). Rollback: a versão `92c66441`.

**Estado no início:**
- A pasta do Matheus era idêntica ao retrato `codex/egress-2026-12-10` (nada a preservar).
- O Codex (a extensão do VS Code) e o Antigravity seguiam abertos, então trabalhei só em worktrees.
- Por volta das 18h a CLI do Supabase passou a responder 403 no `irobrain` (o projeto sumiu da lista da conta). Por isso não há `pg_stat_statements` nem verificação da 0064 depois disso.

**Itens (um commit cada):**

| Commit | Item |
|---|---|
| `1e88ec0`, `1a41e52` | **E1**, volta à aba: menos de 2 min fora, nada; 2–15 min, `completo` via API se logado (saldo, inventário e XP, com o catálogo do cache) ou `catalogo` se visitante; 15 min ou mais, `router.refresh`. Saiu o listener de `focus`. A leitura completa sem Realtime passou de 5 para 15 min. |
| `83582b2` | **E7**, `src/lib/atualizacao-periodica.ts` (mínimo de 60 s, nada com a aba oculta, a volta à aba respeita o intervalo): Carteirinha 60 s, Cargos 5 min, Convites 2 min, `/admin/missoes` 60 s. |
| `5c3160f`, `c4f7722` | **E6**: `garganta_itens` ao vivo só dentro da Garganta e no `/admin`; as outras abas marcam como desatualizado. A config segue ao vivo em todas. |
| `e387e2a`, `cb85613` | **E5**: o proxy repassa o uid em `x-sw3-uid` + `x-sw3-uid-ass`. A assinatura é um segredo aleatório por isolate em `globalThis.__sw3SegredoProxy`. O proxy apaga esses cabeçalhos vindos do navegador. `getSupabaseSession` só confia se a assinatura bater **e** o `sub` do token do cookie for igual ao uid. Senão, chama `getUser`. 8 actions passaram a usar `getSupabaseSession`. Cabeçalhos forjados foram testados no `wrangler dev` e ignorados. |
| `1a41e52` | **E5b**: a rota `/api/sincronizar?escopo=catalogo` lê o cargo com a própria sessão (`React.cache` não vale em route handler). |
| `1a41e52` | **R1 (regressão da integração 52bf144):** o efeito em `[initialData]` reaplicava a Garganta a cada sincronização parcial; agora fica num efeito em `[initialData?.garganta]`. A navegação para `/mural` não relê os posts. O 401 do `financeiro` (ponte do Discord) pede o `completo`. |
| `d218f78`, `cb85613` | **S7**: menção do comprador vem de `profiles`. **S8**: os vitais negam em qualquer erro. **S3**: a 0065 sem a regra do e-mail sintético (só `app_metadata.discord_id` ou `provider = 'discord'`); a ponte só adota conta com `app_metadata.discord_id` igual. **A 0065 roda depois do deploy.** |
| `a716ef4` | **Storage**: `comprimirImagem` (WebP no navegador; GIF e vídeo intactos) e `cacheControl: 31536000` nos uploads com nome UUID. |
| `2174003` | **Celular**: a música (8,5 MB) só baixa quando vai tocar. O peso por página foi de 9.037 para cerca de 500 KiB. |
| `a0310dc` | **E8**: migration 0066 `cc_listar_var` (service_role) + diff do bot fora do repositório (`~/Área de Trabalho/BOT-IRO-PROPOSTA/`), que cai no caminho antigo sem a função. |
| `19b8f10`, `1a41e52` | `npm run test:consumo` (16 testes; os cenários c, d e e com relógio falso + regras do código; falha no código anterior). |
| `42648ed` | `scripts/relatorio-consumo.mjs` (só leitura). |

**Revisão independente (2 subagentes de contexto limpo):**
- O de segurança achou o furo da regra de transição da 0065 e a adoção de conta pela ponte. Corrigido.
- O de consumo achou a R1 (alta), a volta à aba que perdia o pendente e o saldo velho na `/loja`, o `getUser` 2x na rota, a leitura dupla do mural, o extrato "vazio" e o 401 da ponte. Tudo corrigido.
- Ficou aberto um achado plausível baixo: o catálogo do cache pode mostrar o estoque antigo por até ~45 s depois de um aviso de catálogo.

**Portões:**
- build OpenNext ok; pacote de 2.283 KiB gzip;
- tsc e eslint sem erros (39 avisos antigos);
- `test:consumo` 16/16;
- essência conferida (o Modo Staff começa ligado; a Garganta, o lootbox, os clãs e o tema não foram mexidos por esta rodada);
- o código funciona sem 0064, 0065 e 0066.

**Pendente:**
- **Matheus:** rodar a 0064 → desligar o cadastro público e o login anônimo → rodar a 0065; mandar o print de egress de 24 h; devolver o acesso da CLI; fazer o teste logado; rodar a 0066 + o bot.
- **Decisões:** E4 (domínio próprio ou KV), S4, retenção do `audit_log`, S5, recomprimir as imagens antigas depois de o ciclo renovar.
- **Próxima rodada:** C9 (estoque × cache do catálogo), `comTimeout` no bootstrap, revisar os índices com o `pg_stat_statements`.

O relatório em linguagem simples está em `docs/RELATORIO-PARA-MATHEUS.md`.
