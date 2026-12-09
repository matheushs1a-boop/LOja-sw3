# Como continuar o "Pacote de Melhorias SW3" (passagem para outra IA)

Atualizado em 08/12/2026, 20h35 (horário de Brasília).

## Regras do dono (valem para tudo)
- Agora as mudanças vão **direto na loja original** (Worker `loja-sw3`, branch `main`). Não há mais cópia de teste.
- Um item por vez, na ordem das etapas. Para cada item: alterar → build OpenNext → commit separado → publicar no `loja-sw3` → testar no site publicado (login Discord, loja, compra, inventário, ficha, missões, Combate, cupons, lootbox, Mercado Negro) → relatar (o que mudou, link do commit, testes, como desfazer).
- Se o build falhar ou algo quebrar no site: desfazer na hora (`git revert` + deploy, ou rollback no painel) e parar.
- Banco = produção real (irobrain, usado também pelo bot Iro). Só mudanças que somam. Nada de DROP/TRUNCATE/DELETE sem WHERE. Cada migração tem arquivo `_desfazer.sql`. **Mostrar o SQL ao dono; quem roda é ele.** O código que depende do SQL só é publicado depois que ele confirmar.
- Antes de mexer em tabela/coluna que o Iro lê ou escreve, avisar o dono do que muda para o bot.

## Estado em 08/12, 20h35
- Tag `backup-antes-melhorias-2026-12-08` → commit `6ddf8ce`, **já está no GitHub**.
- As correções da Etapa 1 já foram para a `main` no commit `af41e0f` ("perf: reduzir carga do Worker da loja"), com `wrangler.jsonc` de volta para `loja-sw3`. Os arquivos são idênticos aos do worktree `/tmp/sw3-teste` (branch `copia-teste/melhorias`), menos o wrangler.
- Deploys do `loja-sw3`:
  - `e1edfc65-ae84-42e4-9d48-cf45eae86b54` (22:59 UTC): **último antes das melhorias**. Usar no rollback.
  - `24828cdf-2653-4c60-b879-c903fe609684` (23:25 UTC, mensagem `af41e0f`)
  - `7442a48f-9ca6-4519-896e-69b63dfeb4dc` (23:32 UTC, sem mensagem): estava ativo às 20h35.
- **Atenção:** outra sessão de IA fez a tag, o commit e os deploys acima em paralelo. Confirmar com o dono quem continua, para as duas não brigarem pela `main`.
- Backup do banco: **o dono ainda não confirmou**. Não rodar SQL nenhum antes disso.

## Diagnóstico do 1102 (antes das correções)
- Analytics da Cloudflare, 07–08/12: ~49,6 mil execuções, 1.037 com `exceededResources` (2,1%). CPU p50 16 ms, p99 308 ms. Os erros cortam em 10 ms, o limite do plano **Free**. O Workers Paid (US$ 5/mês) sobe o limite para 30 s.
- Causa: `src/app/layout.tsx` (force-dynamic) chamava `carregarDadosIniciais()` em toda página (catálogo inteiro, staff: perfis, 300 linhas de auditoria, todo o player_status). `/api/sincronizar` refazia tudo + SHA-256 a cada broadcast "mudou" em todas as abas, e `router.refresh()` rodava no foco da aba.
- Como medir de novo (o token OAuth do wrangler funciona): GraphQL `workersInvocationsAdaptive` com `scriptName:"loja-sw3"` e dimensão `status`, quantis `cpuTimeP50/P99`. CPU por rota: só pelo painel (Workers → loja-sw3 → Observability → Query builder: agrupar por `$workers.event.request.path`, calcular p99 de `$workers.cpuTimeMs`, filtrar `$workers.outcome = exceededResources`). A Telemetry API devolve Forbidden para esse token.

## Nomes reais no banco (conferidos em 08/12)
- `player_status`: `fotodorgshinobi`, `hp`, `hp_maximo`, `chakra`, `chakra_maximo` (todas **texto**; o bot grava texto; quem calcula é o `!rs`). Não há coluna de escudo aqui.
- Combate guarda HP à parte: `combate_participantes` (`hp`, `hp_max`, `chakra`, `chakra_max`, `escudo`, `escudo_max`, inteiros).
- `mural_posts`: `tipo` enum (aviso, venda, troca, procura), `status`, `fixado`. Não tem `mural` nem `expires_at`.
- `eventos`: `nome` (não `titulo`), `thumb_img`, `criado_por`. Não tem `status` nem `origem`.
- `pg_cron` instalado. Modo Staff: localStorage `sw3-modo-staff-v1`, começa desligado. Loja: só `?categoria=` é lido. Inventário liga ao item da loja por ID (`item_id`/`leth_item_id`).
- Leitura do banco: `npx -y supabase@latest db query --remote --read-only "<sql>" -o csv`.

## Riscos já combinados
- Etapa 4.2: um CHECK/trigger em `player_status` pode fazer o bot dar erro ao gravar. Unificar com `combate_participantes` muda o Combate. Perguntar ao dono antes.
- Etapa 7.3: o código do bot Iro não está nesta pasta.
- A pasta "TRABALHO LOJA" (branch `otimizacao-total`) tem cerca de 54 arquivos de outras IAs sem commit. Trabalhar em worktree separado da `main`.

## Build e publicação
- Build: `npx -y node@22 node_modules/@opennextjs/cloudflare/dist/cli/index.js build` (o sistema tem Node 18).
- Tamanho do Worker: `npx -y node@22 node_modules/.bin/wrangler deploy --dry-run --outdir <tmp>`. O limite do plano Free é 3 MiB gzip.
- Publicar: push na `main` (Workers Builds) ou `npx -y node@22 node_modules/.bin/wrangler deploy`.
- Rollback: painel → Workers & Pages → loja-sw3 → Deployments → ⋯ → Rollback, ou `wrangler rollback <version-id>`.

## Próximos passos, na ordem
1. Dono confirma o backup do banco.
2. Conferir o deploy `af41e0f` no site (páginas básicas, sem 1102) e passar ao dono o roteiro de logs acima.
3. Etapa 1, o que faltar (cache do catálogo com invalidação, tela de erro amigável, imagens).
4. Etapas 2 a 7, item por item, conforme as regras acima.

## Atualização 08/12, 20h45
- Backup do banco feito, só leitura, em JSON: `~/backups-irobrain/20261208-antes-melhorias/` (58 tabelas do schema public + `_funcoes`, `_politicas`, `_colunas`, `_triggers`, `_views`). Não inclui `auth.users` nem os arquivos do Storage.
- Plano Cloudflare: conta sem assinatura paga = Workers Free, 10 ms de CPU por acesso.
- Desde o deploy `24828cdf` (af41e0f) não apareceu nenhum `exceededResources` até 20h40 (antes: 46 em `441f6410` e 24 em `fd2f80f8`). Amostra ainda pequena.
- **O Codex executa o mesmo prompt** no clone `/tmp/sw3-producao-20261208` (branch main) e publica direto no `loja-sw3`. Já está na Etapa 2 (commit local `fac351b` "mobile: manter modais…", ainda sem push às 20h45). Duas IAs publicando no mesmo Worker apagam o trabalho uma da outra, porque cada `wrangler deploy` troca o Worker inteiro. Só UMA deve publicar.

## Atualização 08/12, 21h (Claude)
- Divisão com o Codex: ele segue as etapas em ordem (2, 3…); o Claude pegou a 5 e a 6.
- **Etapa 5 no ar**: commit `8169b4d` (main), deploy `b017cb9a-ae8e-4e47-bc8d-623ce9df0ce0`. O Modo Staff começa ligado; se o staff desligar, vale para a aba.
- **Etapa 6 pronta, NÃO publicada**: commit `7b1af2a` no branch local `claude/melhorias` (worktree `/tmp/claude-1000/s/037186081536/scratchpad/wt`). Migration `supabase/migrations/20261208000053_murais.sql`, desfazer em `supabase/desfazer/20261208000053_murais_desfazer.sql`. Testada em PGlite. Falta: o dono rodar o SQL → rebase no main atual → build → push → deploy.
- Pendente: Etapa 7 (eventos + /evento no Iro; o código do bot não está na pasta). Etapa 4 tem o risco das travas no player_status (ver acima).

## Atualização 08/12, 21h30: novo prompt do mural + trocas
- O prompt "MURAL + TROCA ENTRE PLAYERS" substituiu a Etapa 6. O modelo está em `docs/MODELO-MURAL-TROCAS.md`; as decisões do dono estão na memória `mural-trocas-decisoes`.
- SQL A pronto e testado em PGlite: `docs/sql/20261208000053_mural_v3.sql` (+ `_desfazer`). Commit `bc75193` no branch local `claude/melhorias`. **Esperando o dono rodar.**
- O commit `7b1af2a` (interface do mural staff/membros) ficou obsoleto: a interface das Partes 1–3 precisa ser refeita em cima do `mural_feed_v3`/`mural_publicar_v3`. Dá para aproveitar `textoExpiracao`, `CATEGORIAS_MURAL` e o card.
- Depois: SQL B (venda com `mural_comprar`), SQL C (trocas em tempo real) e as telas.
