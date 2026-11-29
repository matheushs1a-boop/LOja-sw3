# Banco de dados da Loja SW3 (Supabase)

Esquema completo em PostgreSQL + RLS para o **Shinobi World 3 (Ninja Trinity)**, com 10 migrations versionadas e 6 suítes de testes em `tests/`.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `migrations/20261128000001_schema.sql` | Tabelas principais, enums e view inicial `perfis_publicos` |
| `migrations/20261128000002_seguranca.sql` | RLS em todas as tabelas, permissões de coluna e auditoria automática do catálogo |
| `migrations/20261128000003_funcoes.sql` | RPCs de compra, cupom, ajuste de Ryō, notas, mural, cargos e bot |
| `migrations/20261128000004_seed.sql` | Seed inicial legado (novos dados de exemplo ficam em `supabase/seed.sql` só para ambiente local) |
| `migrations/20261128000005_pagina_do_item.sql` | Página do item: `itens.descricao_longa`, `item_notas`, `item_tecnicas`, `item_reordenar`, bucket `item-midia` e `midias_orfas` |
| `migrations/20261128000006_tema_livre.sql` | Cor de tema livre `#RRGGBB` em `profiles.tema_cor` + normalização em maiúsculas |
| `migrations/20261128000007_tema_trinity_padrao.sql` | Padrão Ninja Trinity (`tema_modo = 'claro'`, `tema_cor = '#F4641E'`) |
| `migrations/20261128000008_ficha_ninja.sql` | `ninja_fichas`, view `fichas_publicas`, bucket `retratos`, `retratos_orfaos` e `bot_perfil` atualizado com vila, clã, atributos e missões |
| `migrations/20261129000009_missoes.sql` | `missoes`, `missoes_jogador`, `missao_recarga` e RPCs `minhas_missoes`, `iniciar_missao`, `entregar_missao`, `desistir_missao`, `avaliar_missao` |
| `migrations/20261129000010_correcoes.sql` | Correções da auditoria: `inventario_ajustar`, `compra_estornar`, idempotência (`p_chave`), `mural_apagar_meu`, `perfis_publicos` privada para `authenticated`, validação de `nome_ninja`, índices de FKs, RLS otimizada, teto diário da staff, rate limit de cupom, `anonimizar_minha_conta` |
| `seed.sql` | Dados de exemplo idempotentes **apenas para ambiente local** (produção começa vazia) |
| `tests/00_supabase_stub.sql` até `06_correcoes.sql` | Suíte de verificação local (60+ verificações). **Não rodar em produção.** |

## Como aplicar

1. No Supabase, ative **Authentication → Providers → Discord**.
2. Aplique as migrations em ordem (`supabase db push`).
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
| `comprar_item(p_item_id, p_quantidade=1, p_cupom=null, p_chave=null)` | jogador logado | `{compra_id, preco_unit, total, saldo, idempotente?}` |
| `validar_cupom(p_codigo)` | jogador logado (máx. 10 tentativas / 10 min) | `{codigo, desconto_pct, fim}` |
| `ajustar_ryo(p_jogador, p_valor, p_motivo)` | staff (admin não ajusta staff; teto diário em `loja_config`) | novo saldo |
| `inventario_ajustar(p_jogador, p_item, p_delta, p_motivo)` | staff | nova quantidade |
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
| `item_reordenar(p_tabela, p_item_id, p_ids)` | staff | linhas reordenadas |
| `definir_cargo(p_jogador, p_cargo)` | dono (trava donos antes de contar) | — |
| `anonimizar_minha_conta()` | jogador logado (LGPD) | — |
| `midias_orfas(p_horas=24)` / `retratos_orfaos(p_horas=24)` | **só `service_role`** | caminhos órfãos no Storage |
| `bot_ajustar_ryo(p_discord_id, p_valor, p_motivo)` | **só `service_role`** | novo saldo |
| `bot_perfil(p_discord_id)` | **só `service_role`** | `{nome_ninja, ryo, rank, vila, cla, atributos, missoes, inventario[]}` |

## Erros padronizados

Todas as RPCs disparam `raise exception '<codigo>' using detail = '<frase em pt-BR>'`. O frontend exibe `error.details` ao usuário.

## Rodar os testes localmente

```bash
createdb sw3_teste
psql -d sw3_teste -v ON_ERROR_STOP=1 -f tests/00_supabase_stub.sql
for f in migrations/*.sql; do psql -d sw3_teste -v ON_ERROR_STOP=1 -f "$f"; done
for t in tests/01_*.sql tests/02_*.sql tests/03_*.sql tests/04_*.sql tests/05_*.sql tests/06_*.sql; do
  psql -d sw3_teste -v ON_ERROR_STOP=1 -f "$t"
done
```
