# Banco de dados da Loja SW3 (Supabase)

Feito pelo Claude, testado num Postgres 16 local com 50+ verificações (`tests/`).
**Codex: não altere o schema nem as funções.** Se precisar de algo novo, peça ao Matheus, que repassa ao Claude.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `migrations/..._schema.sql` | Tabelas, tipos e a view `perfis_publicos` |
| `migrations/..._seguranca.sql` | RLS em todas as tabelas, permissões de coluna e auditoria automática do catálogo |
| `migrations/..._funcoes.sql` | Funções RPC (compra, Ryō, notas, mural, cargos, bot) e o trigger que cria o perfil no 1º login |
| `migrations/..._seed.sql` | Categorias, os 10 itens do protótipo, 2 eventos e os cupons `LUARUBRA` e `NOVATO` |
| `migrations/..._pagina_do_item.sql` | Página do item: `itens.descricao_longa`, `item_notas`, `item_tecnicas`, RPC `item_reordenar`, bucket `item-midia` e o exemplo da Lâmina da lua rubra |
| `tests/` | Testes locais. **Não rodar no Supabase.** |

## Como aplicar

1. No Supabase, ative **Authentication → Providers → Discord**, usando o Client ID e o Secret de um app do Discord Developer Portal.
2. Aplique as migrations em ordem, com `supabase db push` ou colando cada arquivo no SQL Editor.
3. O Matheus entra no site pelo Discord uma vez. Depois disso, rode:
   `update public.profiles set cargo = 'dono' where discord_id = 'ID_DO_DISCORD_DELE';`

## Regras para o front (Next.js)

- **Leitura** é feita direto nas tabelas, com a chave anon e o usuário logado. A RLS já filtra o que cada um pode ver.
- **Escrita** de saldo, compras, inventário, extrato, notas e mural só acontece pelas **funções RPC** abaixo. Inserir direto nessas tabelas é bloqueado.
- No perfil, o jogador só pode alterar `nome_ninja`, `tema_modo` e `tema_cor`.
- O catálogo (itens, categorias, eventos e cupons) a staff edita **direto nas tabelas**. A RLS confere o cargo e um trigger grava tudo em `audit_log`.
- A `service_role key` **nunca** vai para o navegador. Ela só é usada no `/api/bot`.

## Funções RPC

| Função | Quem pode | Retorna |
|---|---|---|
| `comprar_item(p_item_id, p_quantidade=1, p_cupom=null)` | jogador logado | `{compra_id, preco_unit, total, saldo}` |
| `validar_cupom(p_codigo)` | jogador logado | `{codigo, desconto_pct, fim}` |
| `ajustar_ryo(p_jogador, p_valor, p_motivo)` | staff (admin não ajusta o próprio saldo) | novo saldo |
| `nota_criar(p_jogador, p_texto, p_tipo=null)` | staff | id |
| `nota_mudar_status(p_nota, p_status)` | staff | — |
| `mural_publicar(p_tipo, p_titulo, p_texto)` | logado (`aviso` só a staff; no máximo 5 por hora) | id |
| `mural_moderar(p_post, p_status=null, p_fixado=null)` | staff | — |
| `definir_cargo(p_jogador, p_cargo)` | dono | — |
| `item_reordenar(p_tabela, p_item_id, p_ids)` | staff (lista completa de uma aba ou de todas as notas) | linhas reordenadas |
| `midias_orfas(p_horas=24)` | **só service_role** (cron de limpeza) | caminhos órfãos no bucket `item-midia` |
| `bot_ajustar_ryo(p_discord_id, p_valor, p_motivo)` | **só service_role** | novo saldo |
| `bot_perfil(p_discord_id)` | **só service_role** | `{nome_ninja, ryo, rank, inventario[]}` |

Para o "Desfazer" do protótipo, chame `ajustar_ryo` com o valor oposto e o motivo `Desfeito: ...`. Na nota, chame `nota_mudar_status` com o status anterior.

### Comportamento da compra
Tudo acontece numa só transação, com o perfil, o item e o cupom travados. Ela:
1. confere o estoque, o limite por jogador, o evento e o cupom;
2. calcula o preço no servidor: `preço × (1 − maior desconto entre item e evento) × (1 − cupom)`;
3. desconta o Ryō e baixa o estoque;
4. grava a compra, o inventário e o extrato;
5. **cria uma nota "Entregar X no RP" pendente** para a staff.

### Erros
`error.message` traz o **código** e `error.details` traz a **frase pronta em pt-BR** para mostrar embaixo do campo ou do botão.

```ts
const { data, error } = await supabase.rpc('comprar_item', { p_item_id: id, p_quantidade: 1, p_cupom: cupom || null })
if (error) mostrarErro(error.details ?? 'Não foi possível concluir a compra.') // error.message === 'saldo_insuficiente' etc.
```

Códigos possíveis: `nao_autenticado`, `perfil_nao_encontrado`, `quantidade_invalida`, `item_indisponivel`, `fora_do_evento`, `sem_estoque`, `limite_atingido`, `cupom_invalido`, `cupom_ja_usado`, `saldo_insuficiente`, `sem_permissao`, `valor_invalido`, `motivo_obrigatorio`, `jogador_nao_encontrado`, `texto_obrigatorio`, `titulo_obrigatorio`, `nota_nao_encontrada`, `limite_de_posts`, `post_nao_encontrado`, `ultimo_dono`.

Gere os tipos com `supabase gen types typescript --linked > types/supabase.ts`.

## Decisões pendentes (já preparadas no banco)
- **Notas:** a coluna `player_notes.tipo` é texto livre. As compras usam `'entrega'`. Falta o Matheus definir os outros tipos e o significado de "feito" e "gerado".
- **Mural:** em `loja_config.mural_requer_aprovacao`, o padrão é `false`, então os anúncios de jogadores saem publicados na hora. Com `true`, eles entram como `pendente` até a staff aprovar.

## Rodar os testes localmente (opcional)
```bash
createdb sw3_teste
psql -d sw3_teste -f tests/00_supabase_stub.sql
for f in migrations/*.sql; do psql -d sw3_teste -v ON_ERROR_STOP=1 -f "$f"; done
psql -d sw3_teste -f tests/01_testes.sql   # termina com TODOS_OS_TESTES_PASSARAM
```
