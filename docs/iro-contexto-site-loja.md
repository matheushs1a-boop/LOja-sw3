# Iro — contexto para o site (loja e status)

Atualizado em 29/11/2026.

O site e o bot Iro leem e escrevem no mesmo Supabase; o bot é a fonte das regras de status e de loja, então o site deve repeti-las exatamente e nunca gravar status por conta própria.

## Visão geral

- **Um banco só.** O bot (Python, discord.py) usa o Supabase como único banco. O site entra como um segundo cliente do mesmo banco.
- **Identidade.** O `user_id` de todo jogador é o ID do Discord, em texto (ex.: `"680157105592074285"`). O login do site deve ser por Discord OAuth.
- **Moedas.** S-Ryo (`sryo`) e S-Token (`s_token`), ambas guardadas como texto na linha do jogador.
- **Quem calcula o quê.** O status (HP, Chakra, defesa, dano, subs) é recalculado pelo comando `!rs` do bot a partir de nível, raça e limit break. O site apenas **lê** o status; não deve inventar nem editar esses valores.
- **Nomes.** Todo nome de variável é gravado em **minúsculas** (`niveisretrocedidos1`, nunca `NiveisRetrocedidos1`). Com maiúsculas o bot não encontra o valor e o status vira `NaN`.

## Acesso e segurança

- **Só o bot escreve hoje.** As tabelas têm RLS ligado e `anon` e `authenticated` não têm nenhum acesso. Apenas a chave `service_role` lê e grava.
- **A `service_role` nunca vai para o navegador.** O site precisa de um backend (rota de servidor, função edge) que guarde a chave e faça as operações.
- **Alternativa para leitura direta.** Se o site ler do navegador com Supabase Auth (provedor Discord), crie políticas RLS de `select` que liberem só a linha do próprio jogador (o `user_id` vem do ID do Discord no JWT). Escrita continua só pelo backend.
- **O jogador não escolhe o próprio `user_id`.** O backend deve usar o ID vindo da sessão, nunca de um campo enviado pelo navegador.
- **Valores sempre validados no servidor:** preço, quantidade e saldo vêm do banco, não do navegador.

## Tabelas

| Tabela | Chave | O que guarda |
| --- | --- | --- |
| `player_status` | `user_id` | Uma linha por jogador. Uma coluna `text` por variável de status (lista abaixo), mais `username`, `display_name` e `updated_at`. |
| `player_vars` | `user_id` (FK para `player_status`, apaga em cascata) | Coluna `vars` (jsonb) com **todas as outras** variáveis do jogador: cargos `cargo_*`, limit break, inventário e contadores da loja. |
| `server_vars` | `guild_id` + `name` | Variáveis do servidor. Exemplo: `xpboost` (boost de XP para todos, 1 a 100). |
| `channel_vars`, `message_vars` | `channel_id` / `message_id` + `name` | Variáveis de canal e de mensagem. O site não precisa delas. |
| `leth_shop_stock` | `item_id` | Estoque e preço de cada item da loja. `quantidade` de 80 a 99 é infinita (não baixa). Quem edita nome, preço ou venda grava `editado = true`, senão o catálogo do bot desfaz. |
| `leth_shop_log` | sem chave; ordenar por `created_at` | Histórico. `tipo`: compra, entrega, remocao, estoque, consumo, devolucao, conversao ou catalogo. `item_id` pode ser nulo na conversão. |
| `cc_arsenal`, `levelup_*`, `vazio_*` | várias | Comandos importados e embeds do bot. O site não usa. |

**Colunas de `player_status`** (todas `text`, porque o bot guarda tudo como texto, como `"-0"`, `"1.10"` ou `"nenhum"`): `nome`, `clan`, `raca`, `racadesc`, `alignment`, `alignmenttitulo`, `olho`, `sryo`, `s_token`, `essencias`, `doces`, `xp`, `nivel`, `xpboost`, `hp`, `hpextra`, `hp_maximo`, `hp_maximo_base`, `chakra`, `chakraextra`, `chakra_maximo`, `chakra_maximo_base`, `danoextra`, `defesa`, `defesamax`, `subs`, `metadechakramax`, `umquartochakramax`, `rolldef`, `rolldefadd`, `rollofe`, `rollofeadd`, `modoum`, `mododois`, `modotres`, `modogigante`, `modo1`, `modo2`, `modo3`, `modog`, as colunas de bônus `chpextra1/2/g`, `cchextra1/2/g`, `cdanextra1/2/g`, `defextra1/2/g`, e ainda `chakrasabio`, `chakraeremitaativo`, `corbarrastatus`, `fotodorgshinobi`.

**Nome da variável no bot → coluna:** `s-token` → `s_token`; `hpmaximo` → `hp_maximo` (máximo depois da raça); `hpmáximo` → `hp_maximo_base` (máximo antes da raça); `chmaximo` → `chakra_maximo`; `chakramáximo` → `chakra_maximo_base`. As demais têm o mesmo nome.

**Ler um jogador em uma consulta:** `select=*,player_vars(vars)&user_id=eq.<id>`. O resultado traz as colunas de status e o jsonb `vars`. Variável que não é coluna fica no jsonb, e variável nova de um comando importado cai nele sozinha, sem migração.

**Atenção:** o SQL de `leth_shop_stock` e `leth_shop_log` não está nos arquivos `schema*.sql` do repositório. As colunas abaixo foram lidas do código do bot; confirme no painel do Supabase.

## Status do jogador

### XP e nível

- `xp` é o XP total e `nivel` é derivado dele (0 a 100). Se divergirem, vale o `xp`.
- Curva desde 18/12/2026: sair do nível L custa `(L+1)×1.000` XP (0 a 99) e `10×L²` do 100 em diante. O nível N (até 100) começa em `1.000×N×(N+1)/2`; o 100 começa em 5.050.000. Só passa do 100 quem tem `quebroulimite3 = "true"` (Unlimited).
- Cada mensagem no Discord dá 15 a 40 XP, com recarga de 30 segundos. O ganho sobe com o boost do jogador (`xpboost`), o boost do servidor (`server_vars.xpboost`) e o tamanho da mensagem (+10% a cada 500 caracteres, até +40%). No nível 100 não ganha mais XP.
- **Desde 06/12/2026 (migration 0033) o site mexe em XP**, a pedido do dono: a staff adiciona, remove ou define XP/nível no painel do jogador (`staff_ajustar_xp`, com motivo e auditoria) e missões podem dar XP (`concluir_missao_codigo`). Desde a 0075 o site grava **só `xp`**, sem teto; quem grava `nivel` é o bot. Ele **não** recalcula HP e Chakra: quando a faixa muda, o site avisa para o jogador usar `!rs`.

### HP e Chakra base por nível

| Nível inicial da faixa | HP | Chakra |
| --- | --- | --- |
| 1 (nível 0 usa esta) | 2000 | 1000 |
| 10 | 3200 | 1600 |
| 20 | 4000 | 2000 |
| 25 | 7200 | 3600 |
| 30 | 8000 | 4000 |
| 35 | 11200 | 5600 |
| 40, 45 e 50 | 12000 | 6000 |
| 55 | 19200 | 9600 |
| 60 | 20000 | 10000 |
| 65 | 23200 | 11600 |
| 70 | 24000 | 12000 |
| 75 | 27200 | 13600 |
| 80 | 28000 | 14000 |
| 85 | 31200 | 15600 |
| 90 a 100 | 32000 | 16000 |

`hp` e `chakra` são os valores **atuais** (mudam em combate). Os tetos ficam em `hp_maximo` e `chakra_maximo`.

### Como o `!rs` (Reset Status) calcula

O jogador usa `!rs` e o bot recalcula tudo nesta ordem:

1. HP e Chakra começam na faixa do nível (tabela acima). `subs = 3` e `danoextra = 1`.
2. **Limit break**, se houver: define defesa, dano e subs e soma HP e Chakra (tabela abaixo).
3. **Raça**, se houver: `defesa = arredondar((defesa + defesa inata) × mult)`, `chakra = chakra + chakra inato`, depois `hp = arredondar(hp × mult)` e `chakra = arredondar(chakra × mult)`. O multiplicador é limitado a 0,90 e 1,50 e todo resultado é inteiro.
4. Zera modos, bônus extras e medidores, e grava `hp_maximo` e `chakra_maximo` com o valor final.

| Raça (`cargo_...`) | Defesa | HP | Chakra | Defesa inata | Extra |
| --- | --- | --- | --- | --- | --- |
| `humano` | ×1,10 | ×1,10 | ×1,10 | +500 | não tem |
| `homemcobra` | ×1,25 | ×1,05 | ×1,05 | +1000 | não tem |
| `homempeixe` | ×1,05 | ×1,05 | ×1,25 | +500 | +5000 Chakra antes do multiplicador |
| `mecha` | ×1,05 | ×0,90 | ×1,35 | +500 | não tem |
| `marionete` | ×1,05 | ×1,35 | ×0,90 | +500 | não tem |
| `wendigo` | ×1,10 | ×1,10 | ×1,10 | +500 | +0,15 de `danoextra` |
| `otsutsuki` | ×1,10 | ×1,10 | ×1,50 | +500 | não tem |

### Limit break

Acontece no nível 100. O jogador retrocede de 1 a 33 níveis e ganha buffs permanentes. São no máximo 3 limites, sempre na ordem.

| Limite | Cargo do Discord exigido (ou um mais alto) | Defesa | Dano extra | Subs |
| --- | --- | --- | --- | --- |
| 1 | Chunnin ou Renegado | 500 | ×1,10 | 3 |
| 2 | Jounnin ou Nukenin | 1500 | ×1,20 | 4 |
| 3 (Unlimited) | Anbu, Capitão Anbu, Akatsuki ou Kamakuri | 2500 | ×1,35 | 5 |

- Em todos, HP e Chakra ganham **+100 por nível retrocedido**, somando os níveis dos limites já quebrados. A defesa, o dano e os subs da tabela **substituem** os valores base (não se somam entre limites).
- **Custo:** 10 S-Ryo por nível (máximo 330), pago em S-Ryo, S-Token ou os dois. Sem o cargo exigido o custo sobe 50%.
- **Variáveis (jsonb `vars`):** `quebroulimite1`, `quebroulimite2`, `quebroulimite3` (`"true"` quando quebrou), `niveisretrocedidos1`, `niveisretrocedidos2`, `niveisretrocedidos3` e `limiteatual` (`"1"`, `"2"` ou `"3"`). Ao quebrar o limite o bot também reduz o nível do jogador.
- O site não deve quebrar limite por conta própria. Use o `!limitebreak` do bot ou replique a regra inteira (validações e cobrança) numa função única no banco.

### Cargos do bot

Os cargos de raça, bijuu, especialidade, Sannin, Kekkei Genkai e Upgrade não são cargos do Discord: ficam no jsonb `vars` como `cargo_<chave>` = `"1"` (tem) ou `"0"` (não tem). Exemplos: `cargo_humano`, `cargo_kurama`, `cargo_taijutsu`, `cargo_limitbroken1`, `cargo_unlimited`. Uma pessoa tem **uma raça só**. A lista completa de chaves está na tabela `ROLES` do arquivo `natives.py`. Cargos de staff (testers, donos, adms) continuam no Discord.

## Loja

### Catálogo e estoque

- O catálogo nasce no arquivo `leth_stock.py` do bot: cada item tem ID de 3 dígitos (`"001"` a `"093"`), `nome`, `quantidade` e `valor` em moeda (S-Ryo ou S-Token valem 1 para 1).
- Ao iniciar, o bot cria uma linha em `leth_shop_stock` para cada item novo e **reescreve `nome`, `valor` e `ativo`** das linhas existentes se o catálogo mudou. A `quantidade` do banco prevalece sobre a do arquivo.
- Categorias da loja, na ordem: Genética, Arte Marcial (Espada e Taijutsu), Armas Ninjas, Elementais, Arte Sábia, Arte Inane, Bijuus e Upgrades. A loja de técnicas foi removida.
- Os nomes mostrados no Discord são os do dicionário `NOMES` em `leth_shop.py` (ex.: `"089"` aparece como "Pílula da Especialidade"). O `nome` do banco é o técnico.
- Upgrades hoje: `087` Prodígio (300), `088` Colírio (30), `089` Pílula da Especialidade (400), `090` Soro da Especialidade (750), `091` Pílula de Troca Equivalente (100), `092` Slot de Arte Ninja (200) e `093` UP de Arte Ninja (50).

**Colunas de `leth_shop_stock`:** `item_id` (chave, texto como `"005"`), `nome`, `quantidade`, `valor`, `ativo`, `vendidos`, `entregues`, `atualizado_em`, `atualizado_por`.

- `valor` 0 ou menos: item **indisponível** (não está à venda).
- `quantidade` 0 ou menos: item **esgotado**.

### Regras de compra

1. O jogador escolhe o item e a quantidade `q`. O total é `valor × q`.
2. Só compra se `valor > 0`, `quantidade > 0` e `q ≤ quantidade`.
3. Pode pagar com S-Ryo, S-Token ou os dois, mas `pago_sryo + pago_stoken` precisa ser **exatamente** o total e cada saldo precisa cobrir sua parte.
4. O bot grava nesta ordem, para o jogador nunca pagar sem receber: **estoque** (diminui `quantidade`, soma `vendidos`), depois **item** no inventário, depois **cobrança** (`sryo` e `s_token`), depois contadores e por fim o **histórico**. Se uma etapa falha antes da cobrança, as anteriores são desfeitas.
5. A compra só registra o item e avisa a staff por comprovante no Discord. Pelo código não há efeito automático no status do jogador.

### Onde ficam os dados do jogador

- **Inventário:** jsonb `vars`, chave `leth_shop_<id>` com a quantidade (ex.: `leth_shop_005` = `"2"`).
- **Contadores:** `leth_shop_compras`, `leth_shop_gasto_sryo`, `leth_shop_gasto_stoken` e `leth_shop_entregas` (entregas feitas pela staff).
- **Saldo:** colunas `sryo` e `s_token` de `player_status`, em texto. Valores inteiros não levam casas decimais (`"900"`, não `"900.0"`).

### Histórico (`leth_shop_log`)

Uma linha por operação: `codigo` (6 caracteres hexadecimais, ex.: `A1B2C3`), `tipo` (`compra`, `entrega` ou `remocao`), `user_id`, `staff_id` (só em entrega e remoção), `item_id`, `item_nome`, `quantidade`, `valor_total`, `pago_sryo`, `pago_stoken`, `estoque_antes`, `estoque_depois`, `obs` e `created_at`. Compras que falham e são desfeitas **não** entram no histórico. Se o site comprar, deve gravar a mesma linha.

## Escrever sem quebrar o bot

O bot e o site são processos separados no mesmo banco. As travas do bot (uma por jogador e uma do estoque) existem só na memória dele, então **o site não as enxerga**. O risco principal é a leitura-modificação-gravação: o bot lê o saldo, calcula e grava o novo valor; se o site mudar o saldo no meio, uma das duas alterações se perde.

- **Compra do site = uma função SQL única (RPC).** Ela deve bloquear a linha do jogador e a do item (`select ... for update`), validar tudo, converter os textos para números, descontar saldo e estoque, somar o inventário, gravar o histórico e só então confirmar. Tudo na mesma transação. O backend chama só essa função.
- **Nunca sobrescreva o jsonb `vars` inteiro.** Para gravar variáveis fora das colunas use a função `cc_merge_player_vars(p_patches)`, que junta (`vars || novo`) sem apagar o resto. Ex.: `{"<user_id>": {"leth_shop_005": "2"}}`.
- **Em `player_status`, grave só as colunas que mudaram.** Um upsert em lote do PostgREST preenche coluna ausente com `NULL` e apaga o valor.
- **Jogador novo não tem linha.** Crie com `insert into player_status (user_id) values (...) on conflict do nothing`; `cc_merge_player_vars` já faz isso.
- **Formato dos números:** texto, inteiro sem casas decimais (`"900"`). Nunca grave vazio, `"NaN"` ou `"undefined"`: o bot trata saldo não numérico como 0 e o status quebra.
- **Nomes de variável em minúsculas**, sempre.
- **O bot não guarda cache** de saldo, status nem inventário (lê do banco a cada comando), então o que o site grava aparece no Discord na hora. A exceção é a recarga de XP, que fica na memória.
- **O bot não é avisado de mudanças feitas pelo site.** Se o site alterar `xp` ou o nível, o bot não recalcula HP e Chakra; o jogador precisa usar `!rs`.
- **Antes de ligar o site em produção:** faça um backup (`python3 tools/backup.py`) e teste a compra num projeto Supabase temporário.

## Decisões em aberto

- [ ] **Quem manda no catálogo?** Hoje é o `leth_stock.py` e o bot reescreve nome e preço ao iniciar. Se o site for editar preços, o bot precisa parar de sincronizar ou os valores do site voltam ao do arquivo.
- [ ] **O site vai vender ou só mostrar?** Vender exige a função SQL atômica da seção anterior.
- [ ] **Aviso à staff.** O comprovante no Discord é enviado pelo bot. Compra feita no site não gera comprovante, a menos que o site chame um webhook ou o bot passe a ler `leth_shop_log`.
- [ ] **Efeito dos itens.** Confirmar se algum item (ex.: Slot de Arte Ninja, UP de Arte Ninja) deve alterar o status do jogador sozinho ou continua sendo aplicado pela staff.
- [ ] **Autenticação.** Escolher entre backend com `service_role` (mais simples) ou Supabase Auth com Discord e políticas RLS de leitura.
- [ ] **Confirmar as tabelas da loja.** Conferir no painel do Supabase as colunas de `leth_shop_stock` e `leth_shop_log`, já que o SQL delas não está no repositório.

Fontes no código do bot: `ccpy/splitstore.py` e `schema_v3.sql` (tabelas), `ccpy/levels.py` (XP e faixas), `ccpy/racas.py` e `reset_status.py` (raças e `!rs`), `limitbreak.py` (limit break), `leth_shop.py` e `leth_stock.py` (loja), `natives.py` (cargos).
