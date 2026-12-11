# Achados da varredura: 11/12/2026 (branch `otimizacao/autonoma`)

Ordem: impacto ÷ risco. "SQL" = precisa que o Matheus rode uma migration.

## Consumo do site
| ID | Onde | Problema | Correção | Estado |
|---|---|---|---|---|
| E2/E3 | bootstrap, `/api/sincronizar` | O broadcast `mudou` e a troca de rota refaziam o bootstrap completo; a staff relia o catálogo sem cache. | Integração do Codex (52bf144) + ajustes do Contexto 9 | feito (merge) |
| E1 | `AppContext.tsx` (aoVoltar) | Voltar à aba depois de 30 s = `router.refresh()` (bootstrap completo); `focus` disparava sem a aba ter ficado oculta. | Menos de 2 min fora: nada. 2–15 min: escopo leve (logado = completo via API). 15 min ou mais: a página. Tirado o `focus`. | feito `1e88ec0`, `1a41e52` |
| E7 | Carteirinha 20 s, Cargos 60 s, Convites 45 s, `/admin/missoes` 15 s (mesmo oculta) | Atualização frequente; o retorno à aba relia sempre. | `atualizarPeriodicamente`: mínimo de 60 s e nada com a aba oculta (60 s / 5 min / 2 min / 60 s). | feito `83582b2` |
| E5 | `proxy.ts` + `getSupabaseSession` + 8 actions | 2 a 3 `/auth/v1/user` por requisição (~10 mil por dia). | O proxy repassa o id num cabeçalho assinado; o servidor confere o `sub` do cookie. | feito `e387e2a`, `cb85613` |
| E5b | `/api/sincronizar?escopo=catalogo` | `getUser` 2x por chamada (`React.cache` não vale em rota). | O cargo é lido com a sessão da rota. | feito `1a41e52` |
| E6 | Realtime `garganta_itens` | Toda aba relia os itens da Garganta a cada mudança. | Só dentro da Garganta e no `/admin`; as outras marcam como desatualizado. | feito `5c3160f` |
| M1 | `pedirSyncRef` (/mural) | O mural era lido 2x ao navegar (a página e a sincronização). | Só a página lê. | feito `1a41e52` |
| R1 | `AppContext.tsx` efeito `[initialData]` | **Regressão da integração:** toda sincronização parcial voltava a Garganta à foto inicial (a fenda sumia e o jogador era expulso). | Só aplica quando `initialData.garganta` muda. Teste no `test:consumo`. | feito `1a41e52` |
| E4 | cache `*.workers.dev` | A Cache API não tem garantia no `workers.dev`; a memória vale por isolate. | Domínio próprio na Cloudflare (gratuito se o domínio for do Matheus) ou KV (Free: 100 mil leituras por dia). | **pendente: decisão do Matheus** |
| C9 | catálogo do cache × estoque fresco | Um aviso de catálogo em até ~45 s depois de mudar o estoque pode mostrar o estoque antigo por alguns segundos. | Aplicar só os campos de catálogo, sem estoque, no escopo `catalogo`. | pendente (baixo; plausível) |
| T1 | `bootstrap.ts` sem `comTimeout` | O 52bf144 tirou os limites de tempo. Supabase lento = página esperando (não afeta o consumo). | Recolocar um `AbortSignal.timeout` por consulta. | pendente (robustez) |

## Celular e Storage
| ID | Onde | Problema | Correção | Estado |
|---|---|---|---|---|
| F1 | `src/lib/musica.ts` | A música (8,5 MB) era baixada ao abrir qualquer página. | Baixa só quando vai tocar. Página de 9.037 para cerca de 500 KiB. | feito `2174003` |
| ST1 | uploads (itens, evento, Boss, avatar, NPC) | Sem compressão; cache de 1 dia ou 1 hora em arquivos que nunca mudam. | WebP no navegador (GIF e vídeo intactos) + `cacheControl` de 1 ano. | feito `a716ef4` |
| ST2 | imagens antigas no Storage | 36 arquivos (8,7 MB) sem recompressão. | Recomprimir só depois de o ciclo renovar (baixar tudo gasta a cota). | pendente |

## Bot Iro
| ID | Onde | Problema | Correção | Estado |
|---|---|---|---|---|
| E8 | `ccpy/splitstore.py` `list_values` | O ranking por variável jsonb baixa o `vars` de todos. | Função `cc_listar_var` (0066) + diff do bot, que cai no caminho antigo sem a função. | **SQL + bot** (Matheus) |

## Segurança
| ID | Estado |
|---|---|
| S1 | 0063 aplicada e no ar. **A 0064 ainda falta rodar** (Matheus). |
| S2 | Limite de tentativas no código da missão: no ar (0063). |
| S3 | 0065 corrigida depois da revisão (só `app_metadata` ou o provider Discord) + ponte que não adota conta alheia + **desligar o cadastro público** no painel. **SQL + painel** (Matheus), DEPOIS do deploy. |
| S4 | Mods dando saldo uns aos outros: **pendente, decisão do Matheus** (teto diário para Mod? bloquear alvo staff?). |
| S5 | CSP com `unsafe-eval`: pendente (precisa de teste do Next/OpenNext). |
| S6 | CSV da auditoria: já estava corrigido (`celulaCsv`). |
| S7 | A menção do comprador da Garganta vem de `profiles`: feito `d218f78`. |
| S8 | Os vitais negam em qualquer erro: feito `cb85613`. |
| S9 | Novo: o atalho de login do proxy foi endurecido (assinatura + `sub` do cookie). Os cabeçalhos forjados foram testados no PC e ignorados. |

## Banco
- `audit_log` tem só 705 linhas (o banco tem ~21 MB de 500 MB). A retenção (ex.: apagar mais de 180 dias via `pg_cron`) é **decisão do Matheus**. Não é urgente; precisa de backup antes.
- Índices: sem acesso ao `pg_stat_statements` hoje (403), então não deu para medir. Fica para quando a CLI voltar (`scripts/relatorio-consumo.mjs`).

## Organização
- As migrations 0063–0066 têm `_desfazer`. A 0060–0062 ganhou o `_desfazer` na integração.
- Branches e worktrees: as 16 branches locais incorporadas já foram apagadas (com a lista salva). Sobram para decidir: `fix/mural-apagar`, a pasta `loja-spin` e as branches remotas antigas.
