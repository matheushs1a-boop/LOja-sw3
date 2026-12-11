# Banco de dados da Loja SW3 (Supabase)

Esquema completo em PostgreSQL + RLS para o **Shinobi World 3 (Ninja Trinity)**, com as migrations versionadas em `migrations/` e suítes de testes em `tests/`.

O site roda **no mesmo Supabase do bot Iro** (projeto `irobrain`). Desde a 0012, o bot é a fonte da verdade de saldo (`player_status.sryo` e `s_token`), preço e estoque (`leth_shop_stock`), inventário (`player_vars.vars` → `leth_shop_<id>`) e histórico da loja (`leth_shop_log`). Regras completas em `docs/iro-contexto-site-loja.md`.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `migrations/20261128000001_schema.sql` | Tabelas principais, enums e view inicial `perfis_publicos` |
| `migrations/20261128000002_seguranca.sql` | RLS em todas as tabelas, permissões de coluna e auditoria automática do catálogo |
| `migrations/20261128000003_funcoes.sql` | RPCs de compra, cupom, ajuste de Ryō, notas, mural, cargos e bot |
| `migrations/20261128000004_seed.sql` | Seed legado já aplicado; os exemplos que ele criou são apagados pela 0012 |
| `migrations/20261128000005_pagina_do_item.sql` | Página do item: `itens.descricao_longa`, `item_notas`, `item_tecnicas`, `item_reordenar`, bucket `item-midia` e `midias_orfas` |
| `migrations/20261128000006_tema_livre.sql` | Cor de tema livre `#RRGGBB` em `profiles.tema_cor` + normalização em maiúsculas |
| `migrations/20261128000007_tema_trinity_padrao.sql` | Padrão Ninja Trinity (`tema_modo = 'claro'`, `tema_cor = '#F4641E'`) |
| `migrations/20261128000008_ficha_ninja.sql` | `ninja_fichas`, view `fichas_publicas`, bucket `retratos`, `retratos_orfaos` e `bot_perfil` atualizado com vila, clã, atributos e missões |
| `migrations/20261129000009_missoes.sql` | `missoes`, `missoes_jogador`, `missao_recarga` e RPCs `minhas_missoes`, `iniciar_missao`, `entregar_missao`, `desistir_missao`, `avaliar_missao` |
| `migrations/20261129000010_correcoes.sql` | Correções da auditoria: `inventario_ajustar`, `compra_estornar`, idempotência (`p_chave`), `mural_apagar_meu`, `perfis_publicos` privada para `authenticated`, validação de `nome_ninja`, índices de FKs, RLS otimizada, teto diário da staff, rate limit de cupom, `anonimizar_minha_conta` |
| `migrations/20261129000011_combate.sql` | Combate ao vivo: `hp_max`/`chakra_max`/`escudo_max` na ficha, `combates`, `combate_participantes`, `combate_eventos` (só staff lê, Realtime) e RPCs `combate_*` |
| `migrations/20261129000012_ponte_iro.sql` | Ponte com o bot Iro: tira `profiles.ryo` e a tabela `inventario` (vira view do jsonb do bot), liga `itens.leth_item_id` ao `leth_shop_stock`, importa os 93 itens e troca as categorias pelas do bot, recria compra/estorno/ajustes/recompensas gravando nas tabelas do bot, remove os dados de exemplo e corrige o limite de tentativas de cupom |
| `migrations/20261202…` até `20261207000044_…` | Garganta, giros, missões por código, XP/nível, cargo Mod, edição completa da ficha e demais evoluções. A lista comentada, na ordem de aplicação, fica em `DEPLOY.md` |
| `scripts/importar-estoque-001-093.sql` | Importação avulsa do estoque 001–093 do bot (já rodada; guardada como referência) |
| `seed.sql` | Só garante as categorias reais do bot (sem jogadores, itens, compras, eventos ou anúncios) |
| `tests/00_supabase_stub.sql` e `tests/00b_iro_stub.sql` | Simulam o Supabase e as tabelas do bot (com o catálogo real) num banco local. **Não rodar em produção.** |
| `tests/01_testes.sql` até `07_combate.sql` | Suíte das migrations 0001–0011 (antes da ponte com o bot) |
| `tests/08_ponte_iro.sql` | Suíte da 0012: compra, divisão S Ryō/S Token, rollback, entrega/remoção, estorno, recompensas, cupom e formato dos números no bot |

## Como aplicar

1. No Supabase, ative **Authentication → Providers → Discord**.
2. Faça backup do banco do bot e aplique as migrations em ordem (`supabase db push`). A 0012 recusa rodar fora do banco do bot.
   Quando o bot ganhar itens novos em `leth_stock.py`, a staff roda `select iro_importar_catalogo();` para trazê-los ao site.
3. Após o 1º login do dono pelo Discord, promova-o:
   ```sql
   update public.profiles set cargo = 'dono' where discord_id = 'ID_DO_DISCORD';
   ```

## Regras para o front (Next.js)

- **Leitura** direta nas tabelas/views com a chave anon e sessão autenticada; a RLS filtra o acesso.
- **Escrita** de saldo, compras, inventário, extrato, notas, mural e missões acontece **exclusivamente pelas RPCs** abaixo.
- O app **nunca** grava em `audit_log` diretamente; apenas triggers e RPCs gravam auditoria.
- No perfil, o jogador só pode editar `nome_ninja`, `tema_modo` e `tema_cor`.
- A `service_role key` nunca vai para o navegador (apenas `/api/bot` e jobs de limpeza).

## Funções RPC

| Função | Quem pode | Retorna |
|---|---|---|
| `comprar_item(p_item_id, p_quantidade=1, p_cupom=null, p_chave=null, p_pago_stoken=null)` | jogador logado (preço e estoque do bot; `p_pago_stoken` null = S Ryō primeiro, completa com S Token) | `{compra_id, preco_unit, total, pago_sryo, pago_stoken, saldo, saldo_stoken, codigo, idempotente?}` |
| `validar_cupom(p_codigo)` | jogador logado (máx. 10 tentativas / 10 min, as erradas contam) | `{valido, codigo, desconto_pct, fim}` ou `{valido:false, erro, mensagem}` |
| `ajustar_ryo(p_jogador, p_valor, p_motivo, p_moeda='sryo')` | staff (admin não ajusta staff; teto diário em `loja_config`); `p_moeda` = `sryo` ou `s_token` | novo saldo no bot |
| `saldos(p_jogadores=null)` | jogador logado (o próprio) ou staff (todos) | `jogador_id, sryo, s_token` |
| `vitrine_iro()` | todos | preço, estoque e se está à venda, ao vivo do `leth_shop_stock` |
| `iro_importar_catalogo()` | staff | quantos itens novos do bot entraram no site |
| `inventario_ajustar(p_jogador, p_item, p_delta, p_motivo)` | staff (+ = entrega do estoque do bot; − = remoção) | nova quantidade |
| `compra_estornar(p_compra, p_motivo)` | staff | novo saldo |
| `nota_criar(p_jogador, p_texto, p_tipo=null)` | staff | id |
| `nota_mudar_status(p_nota, p_status)` | staff | — |
| `mural_publicar(p_tipo, p_titulo, p_texto)` | logado (`aviso` só staff; máx. 5/hora inclusive apagados) | id |
| `mural_apagar_meu(p_post)` | autor (soft delete para `'apagado'`) | — |
| `mural_moderar(p_post, p_status=null, p_fixado=null)` | staff | — |
| `minhas_missoes()` | jogador logado | lista de missões com estado e `disponivel_em` |
| `iniciar_missao(p_missao)` | jogador logado (1 missão ativa por vez) | `registro_id` |
| `entregar_missao(p_relato=null)` | jogador logado | `disponivel_em` |
| `desistir_missao()` | jogador logado | `disponivel_em` |
| `avaliar_missao(p_registro, p_aprovar, p_motivo=null)` | staff (não avalia própria missão, salvo dono) | — |
| `combate_abrir(p_missao, p_boss_nome, p_boss_imagem, p_boss_hp_max, p_recompensa)` | staff (1 aberto por missão) | id |
| `combate_fechar_inscricoes(p_combate)` | staff | — |
| `combate_participar(p_combate)` | jogador logado (só com inscrições abertas; idempotente) | `true` se entrou agora |
| `combates_abertos_para_mim()` | jogador logado | `combate_id, missao_id, status, ja_inscrito` |
| `combate_aplicar(p_combate, p_alvos, p_boss, p_recurso, p_delta)` | staff (dano no HP consome Escudo primeiro) | id do lote |
| `combate_desfazer(p_combate)` | staff (recusa se o alvo mudou depois) | id do lote desfeito |
| `combate_encerrar(p_combate, p_pagar)` | staff (paga uma vez; admin não paga a si mesmo) | resumo `jsonb` |
| `item_reordenar(p_tabela, p_item_id, p_ids)` | staff | linhas reordenadas |
| `definir_cargo(p_jogador, p_cargo)` | dono (trava donos antes de contar) | — |
| `anonimizar_minha_conta()` | jogador logado (LGPD) | — |
| `midias_orfas(p_horas=24)` / `retratos_orfaos(p_horas=24)` | **só `service_role`** | caminhos órfãos no Storage |
| `bot_ajustar_ryo(p_discord_id, p_valor, p_motivo)` | **só `service_role`** | novo saldo |
| `bot_perfil(p_discord_id)` | **só `service_role`** | `{nome_ninja, ryo, rank, vila, cla, atributos, missoes, inventario[]}` |

## Erros padronizados

Todas as RPCs disparam `raise exception '<codigo>' using detail = '<frase em pt-BR>'`. O frontend exibe `error.details` ao usuário.

## Rodar os testes localmente

São duas rodadas, cada uma num banco novo:

```bash
# 1) Contrato da ponte original, com a opção de pagamento em S Token da 0022
createdb sw3_ponte
psql -d sw3_ponte -v ON_ERROR_STOP=1 -f tests/00_supabase_stub.sql -f tests/00b_iro_stub.sql
for f in migrations/202611280000*.sql migrations/202611290000{09,10,11,12}_*.sql; do
  psql -d sw3_ponte -v ON_ERROR_STOP=1 -f "$f" || exit 1
done
psql -d sw3_ponte -v ON_ERROR_STOP=1 -f migrations/20261206000022_moeda_compra.sql
psql -d sw3_ponte -v ON_ERROR_STOP=1 -f tests/08_ponte_iro.sql

# 2) Funcionalidades das migrations 0001–0011 (mural, notas, cargos, ficha, missões, combate)
createdb sw3_legado
psql -d sw3_legado -v ON_ERROR_STOP=1 -f tests/00_supabase_stub.sql -f tests/00b_iro_stub.sql
for f in migrations/202611280000*.sql migrations/202611290000{09,10,11}_*.sql; do
  psql -d sw3_legado -v ON_ERROR_STOP=1 -f "$f" || exit 1
done
for t in tests/0[1-7]_*.sql; do psql -d sw3_legado -v ON_ERROR_STOP=1 -f "$t"; done
```

Falhas já conhecidas na rodada 2 (vêm da 0010, não da ponte): `perfis_publicos` e `fichas_publicas` só mostram o
próprio perfil ao jogador (01 e 04), e o limite de cupom do 06 (corrigido na 0012 e testado no 08).

### Cartão do Player

O Cartão consulta os cargos verificados em `user_roles` e usa `role_unlocks` para abrir recursos. Os sete atributos são calculados no servidor e compartilhados com a ficha pública. O histórico de giros usa `giros_jogador` e `giro_opcoes`, criadas pela migração 0014. Um resultado de giro segue o fluxo de registro da staff.

- Configure `discord_roles.metadata.natural_points` com a equivalência oficial de patentes especiais. Sem equivalência, os atributos sem especialização aparecem como indefinidos.
- Configure `discord_roles.metadata.character_priority` com prioridades distintas para resolver conflitos de patente, clã, vila ou raça. Entre as patentes comuns, vale a sequência oficial da academia até Jounnin de elite.
- O Unlimited usa o nível configurado em `src/lib/discord/roles/progressao.ts`, com teto de 5. As políticas de HP e Chakra vêm de `role_system_config`.
- As associações das fichas de técnicas já publicadas ficam em `src/lib/discord/roles/recursos.ts`. Os dados de técnicas continuam nas fichas originais em `public/estilos`.
