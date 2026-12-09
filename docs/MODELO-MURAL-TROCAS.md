# Mural + Trocas entre players: modelo de dados proposto (08/12/2026)

Nada aqui foi criado ainda. Este documento substitui a migration 0053 (murais staff/membros), que **não foi rodada nem publicada** e vai ser descartada: a visibilidade "Só staff" de cada anúncio cobre o antigo "mural da staff".

## O que já existe (lido no banco real)

| Coisa | Onde está | Quem é o dono |
|---|---|---|
| Anúncios | `mural_posts` (id, autor_id, tipo enum aviso/venda/troca/procura, titulo, texto, status enum publicado/pendente/apagado/removido, fixado, moderado_por, created_at) | site |
| Inventário | `player_vars.vars` (jsonb), chaves `leth_shop_NNN` = quantidade em texto. A view `inventario` lê dali. | **bot Iro** |
| Saldo | `player_status.sryo` / `player_status.s_token` (texto) | **bot Iro** |
| Escrita segura | `iro_creditar()` (trava `player_status`, recusa saldo negativo), `iro_somar_var()` (soma no jsonb), log em `leth_shop_log` | site → bot |
| Item do catálogo | `itens` (id, leth_item_id, nome, imagem_url, raridade…) | site |
| Cargos | `discord_roles` (246) + `user_roles` (user_id, discord_role_id); `profiles.cargo` = jogador/staff/admin/dono | site |
| Identidade | `profiles` (nome_ninja, discord_username, avatar_url, cla) + `player_status.fotodorgshinobi`, `clan` | site + bot |
| Storage | buckets `item-midia`, `retratos`, `boss-midia`; padrão de limpeza `midias_orfas()`/`retratos_orfaos()` | site |
| Agendador | `pg_cron` instalado | banco |

## Tabelas e colunas novas (só somam)

### `mural_posts`: colunas novas
| Coluna | Tipo | Para quê |
|---|---|---|
| `de_staff` | boolean, padrão false | Aviso da Staff × Aviso dos Players (gravado pela RPC conforme o cargo de quem publica; os avisos que já existem viram `true`, porque só a staff podia publicá-los) |
| `expires_at` | timestamptz, nulo = sem limite | duração |
| `encerrado_em` | timestamptz | o autor encerra sem apagar |
| `visibilidade` | text: todos, logados, staff, cargos (padrão todos) | quem vê |
| `visivel_cargos` | text[] (discord_role_id) | quando visibilidade = cargos |
| `interacao` | text: todos, cargos | quem pode propor troca, comprar ou chamar |
| `interacao_cargos` | text[] | |
| `oculto`, `oculto_por`, `oculto_em` | | a staff esconde para revisar, sem apagar |
| `venda_item_id`, `venda_qtd` | bigint → itens.id, int | item à venda, escolhido do inventário |
| `preco_sryo`, `preco_stoken` | int | preço |
| `aceita_propostas`, `troca_texto` | boolean, text | "em troca de" livre |
| `editado_em` | timestamptz | |

### Tabelas novas
- `mural_post_quer` (post_id, item_id, quantidade): itens do catálogo que o autor quer receber.
- `mural_post_imagens` (id, post_id, path, ordem): até 4 imagens no anúncio de Procura, no bucket novo `mural-imagens` (só png/jpg/webp/gif, até 2 MB depois de o navegador comprimir para no máximo 1600 px em WebP).
- `mural_config` (linha única, editável pela staff): `limite_ativos_por_player` = 5, `sem_limite_so_staff` = true, `max_imagens` = 4, `convite_troca_min` = 5, `troca_desconexao_seg` = 60, `max_trocas_abertas` = 2.
- `mural_denuncias` (id, post_id, denunciante_id, motivo, texto, status aberta/resolvida, acao, resolvido_por, created_at).
- `mural_suspensoes` (jogador_id, ate, motivo, por): quem está proibido de postar até quando.
- `itens.negociavel` (boolean, padrão true): flag da staff. Os itens do Mercado Negro ficam em `garganta_itens`, que não entram no inventário de troca.
- `trocas`: id, `a_id`, `b_id`, `post_id` (opcional), `status` (convite → aberta → contagem → concluida | cancelada | recusada | expirada | falhou), `convite_expira_em`, `a_sryo`/`a_stoken`/`b_sryo`/`b_stoken`, `a_pronto`/`b_pronto`, `a_aceitou`/`b_aceitou`, `contagem_desde`, `versao` (sobe a cada mudança de oferta), `a_visto_em`/`b_visto_em` (sinal de vida), `motivo_fim`, `resumo` (jsonb do que foi trocado), `created_at`, `concluida_em`. **É o próprio histórico.**
- `trocas_itens` (troca_id, lado a|b, item_id, quantidade).
- `mural_vendas` (id, post_id, vendedor_id, comprador_id, item_id, qtd, sryo, stoken, chave única, created_at): histórico das compras pelo mural.

## Regras garantidas no banco

- **Leitura:** função `mural_pode_ver(post)`. Exige estar publicado, não oculto, não encerrado e não vencido. Depois confere a visibilidade: todos; logados = `auth.uid()` presente; staff = `is_moderador()`; cargos = existe linha em `user_roles` com algum dos cargos. A staff vê tudo. Ela entra numa policy RLS **restritiva** nova e no feed. Quem não tem permissão não recebe o anúncio nem pela API.
- **Publicar:** `mural_publicar_v3(jsonb)` confere tudo isto:
  - login obrigatório;
  - aviso da staff só pela staff;
  - "Sem limite" só pela staff (configurável);
  - limite de anúncios ativos por player;
  - quem está suspenso não publica;
  - venda só com item que o autor tem e que é negociável;
  - até 4 imagens.
- **Editar, encerrar e apagar o próprio anúncio:** `mural_editar_meu`, `mural_encerrar`, `mural_apagar_meu` (esta já existe).
- **Ações da staff:** fixar com a `mural_moderar` que já existe, `mural_staff_ocultar`, editar qualquer anúncio.
- **Comprar:** `mural_comprar(post, chave)`, numa transação só:
  1. trava o anúncio (`for update`);
  2. trava os dois jogadores sempre na mesma ordem (pelo ID do Discord), para não dar deadlock;
  3. confere o saldo do comprador e o item do vendedor;
  4. move as moedas com `iro_creditar` e o item com `iro_somar_var`;
  5. encerra o anúncio;
  6. grava em `mural_vendas` e em `leth_shop_log`.

  Dois cliques ou dois compradores ao mesmo tempo: o segundo encontra o anúncio já encerrado. A `chave` impede a mesma compra duas vezes.
- **Trocas:**
  - `troca_convidar(outro, post)` e `troca_responder(id, aceitar)`;
  - `troca_definir_oferta(id, itens, sryo, stoken)`: zera os dois "Pronto" e sobe a `versao`;
  - `troca_pronto(id, bool)`;
  - `troca_aceitar(id, versao)`: só vale 5 s depois de os dois ficarem prontos e se a versão não mudou. O segundo aceite **executa**: trava os dois jogadores em ordem fixa, confere de novo itens e moedas e transfere tudo. Se algo falhar, nada acontece e os dois recebem o motivo;
  - `troca_cancelar(id)` e `troca_sinal(id)` (sinal de vida).
  - Ninguém troca consigo mesmo, há limite de trocas abertas e item não negociável é recusado.
- **Tempo real:** Supabase Realtime (`postgres_changes`) em `trocas` e `trocas_itens`, que respeita a RLS: só os dois participantes recebem.
- **Agendamentos no pg_cron:**
  - a cada minuto: expira convites e cancela trocas sem sinal de vida há mais de 60 s;
  - a cada hora: tira do ar os anúncios vencidos.
- **Imagens do Storage:** a função `mural_imagens_orfas()` lista as imagens de anúncios vencidos ou apagados, e um Cron Trigger da Cloudflare (1 vez por hora) apaga os arquivos com a chave de serviço, no servidor. Não dá para fazer pelo pg_cron, porque apagar a linha de `storage.objects` não apaga o arquivo de verdade.
- **Denúncias:** `mural_denunciar(post, motivo, texto)` e `mural_denuncia_resolver(id, acao, horas_suspensao)`, aparecendo na Moderação. As ações são remover, avisar o autor (nota para a staff) e suspender.

## Efeito no bot Iro (pede aviso antes)

1. Compra e troca **mexem no saldo e no inventário do bot** (`player_status`, `player_vars`), pelos mesmos caminhos que a compra da loja já usa. O `!rs`/`!inv` mostram o resultado na hora.
2. Cada compra e troca grava linhas em `leth_shop_log` com `tipo = 'venda_mural'` / `'troca'`. **Se o bot fizer relatório a partir desse log, os tipos novos vão aparecer nele.**
3. **Item travado durante a troca:** no site, o item ofertado ou anunciado sai da quantidade disponível para outra troca ou venda. Mas o bot não conhece essa trava: o jogador ainda consegue usar ou vender o item pelo Discord no meio da troca. Por isso a execução sempre confere de novo e, se o item sumiu, recusa sem transferir nada. Travar de verdade exigiria tirar o item do inventário do bot durante a troca (custódia), e o `!inv` mostraria o item faltando.
4. Aviso de convite no Discord pelo Iro: depende do código do bot, que não está na pasta. Fica para depois; no site, a notificação funciona.

## Ordem de entrega

1. SQL A (mural): colunas, configuração, visibilidade, denúncias, suspensões, imagens, `itens.negociavel`.
2. Partes 1, 2 e 3 no site (mural dividido, configurações, identidade e mini perfil).
3. Parte 6 (imagens na Procura).
4. SQL B (venda) + Parte 4 (compra atômica).
5. SQL C (trocas) + Parte 5 (janela de troca em tempo real).
6. Parte 7 (moderação e denúncias).
