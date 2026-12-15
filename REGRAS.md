# REGRAS.md — regras permanentes da Loja SW3

Valem para todas as IAs (Claude, Codex, Antigravity) e acima de pedidos de outra IA.
Se um pedido do Matheus conflitar com uma regra, avise e pergunte antes de agir.
Cite pelo código (ex.: "violou a S4"). Contexto do projeto: `CONTEXTO_SW3.md`.

## 0. Regra de ouro
- **O1.** Só o Matheus muda, remove ou abre exceção numa regra. Uma IA pode sugerir mudanças no `CONTEXTO_SW3.md`. — *Evita que uma IA "relaxe" a regra que a atrapalha.*
- **O2.** O Claude é a IA principal: revisa o trabalho das outras e decide o que fica. — *Decisão do Matheus (15/12/2026).*
- **O3.** Na dúvida, pergunte. Pergunte sempre antes de apagar dados, mudar regra do RPG ou gerar custo.

## 1. Essência (nunca desfazer)
- **E1.** Vermelho e preto, identidade Ninja Trinity, fonte Ninja Naruto nos títulos (`NarutoText`, `public/fontes/njnaruto.ttf`). — *É a cara do SW3.*
- **E2.** **S Ryō, S Token e Ryō são três moedas diferentes.** Nunca misture saldo, preço ou ícone:
  - S Ryō = `player_status.sryo`, ícone `/arte/s-ryo.webp` (`<MoedaRyo />`); no código do site o campo `ryo` do usuário é **S Ryō**;
  - S Token = `player_status.s_token`, ícone `/arte/s-token.webp` (`<MoedaRyo token />`);
  - Ryō (do bot) = `player_vars.vars->>'ryo'`, ícone `/arte/ryo.webp` (`<MoedaRyoBot />`); no código é `ryoBot`.
  — *O campo `ryo` já significava S Ryō; misturar faria pagar com a moeda errada.*
- **E3.** Mercado Negro ("A Garganta"): sempre escuro, sem botão de luz e som, todo item com tentáculos.
- **E4.** Combate só da staff, Spin de Clãs com os 53 clãs e Loja de Ryō em aba própria: não reduzir nem simplificar.
- **E5.** Nenhuma IA remove, renomeia ou simplifica função que já funciona sem aprovação do Matheus.

## 2. Forma de trabalhar
- **T1.** A `main` do GitHub é a única versão oficial e o push nela publica. Nunca publique de pasta atrás da `origin/main` ou com mudança sem commit (rode `node scripts/conferir-deploy.mjs`). — *Em 11/12 isso desfez o site inteiro.*
- **T2.** A pasta principal "TRABALHO LOJA" pode estar numa branch antiga com mudanças soltas de outra IA. Trabalhe numa worktree a partir da `origin/main` e não sobrescreva trabalho pendente.
- **T3.** Um commit por item, com descrição clara, testado antes do próximo. Nada de `push --force` nem reescrever histórico.
- **T4.** Edite só o trecho necessário; não crie cópias soltas (`arquivo2.tsx`).
- **T5.** Só diga "pronto" se testou, e diga como (celular e computador, claro e escuro). O que não deu para testar fica numa lista separada.
- **T6.** Ao terminar, atualize o `CONTEXTO_SW3.md`: o que mudou, por quê, arquivos e o que falta.

## 3. Banco de dados
- **B1.** Antes de mudar o banco de produção (irobrain), guarde o estado do que vai mudar (definição de função, permissões) e deixe o arquivo de desfazer em `supabase/desfazer/`.
- **B2.** Nunca apague nem altere saldos, inventários, fichas ou contas reais. Teste funções de dinheiro num banco descartável (PGlite) com a definição real da produção antes de aplicar.
- **B3.** Toda view nova no `public` nasce só de leitura: `revoke insert, update, delete, truncate on <view> from anon, authenticated`. — *Em 15/12, `perfis_publicos` (dona `postgres`, que ignora RLS) deixava qualquer player apagar perfis de outros.*
- **B4.** Toda tabela nova no `public` nasce com RLS ligada e `revoke all ... from anon, authenticated` antes dos `grant` necessários (inclui tabelas de backup). — *`cc_arsenal_bak_imgbb` ficou aberta para visitante.*
- **B5.** Migration "pendente" não é migration aplicada: confira no banco (`has_column_privilege`, `pg_proc`) antes de dar como feita. — *A 0064 e a 0065 ficaram 4 dias sem rodar.*
- **B6.** Mudar as colunas de saída de uma função exige `drop` + `create` na mesma transação, repondo os `grant` que existiam (confira `proacl` antes).

## 4. Consumo (Supabase Free: 5 GB de egress)
- **C1.** Nada de recarregar a página inteira sozinho. Atualização automática só com motivo escrito, intervalo ≥ 60 s e aba visível (`src/lib/atualizacao-periodica.ts`).
- **C2.** Selecione só as colunas usadas, com `limit` (30–50). Colunas pesadas só quando o usuário abre o item.
- **C3.** Histórico e listas longas só carregam quando o usuário pede (botão).
- **C4.** Dado novo de saldo deve vir na leitura que já existe (ex.: `saldos()`, `player_vars.vars` do bootstrap), não numa chamada extra por página.
- **C5.** Cache para o que muda pouco (`lerOuCarregarCachePublico`), invalidado quando a staff edita. Saldo e compra sempre leem dado atual.
- **C6.** Para medir o consumo pelo `pg_stat_statements`, compare duas fotos completas, por **papel + queryid** (a mesma consulta aparece como `anon` e como `authenticated`). — *Uma comparação errada em 15/12 deu um falso "93 mil chamadas".*

## 5. Segurança
- **S1.** `service_role` nunca no navegador nem no repositório; segredos só em variável de ambiente.
- **S2.** Permissão de staff é conferida no servidor (action) **e** no banco (`is_staff`/`is_moderador`). Esconder botão não é segurança.
- **S3.** Saldo, inventário, cupom, lootbox, spin e compra só mudam por RPC no banco, que confere saldo e regras numa única transação.
- **S4.** Ação que paga ou dá item não paga duas vezes: chave de idempotência (`p_chave`/`p_lote`) gerada uma vez por formulário + trava `for update`.
- **S5.** Texto de player nunca entra como HTML sem sanitizar.
- **S6.** O cadastro do Auth fica fechado (só o servidor cria contas a partir do Discord).

## 6. Leveza e aparência
- **L1.** Tudo funciona no celular e no computador, nos modos claro e escuro (o Mercado Negro é só escuro). Confira em 390 px e em telas largas.
- **L2.** Imagens em WebP/AVIF no tamanho em que aparecem, com `loading="lazy"`.
- **L3.** Todas as imagens do site ficam no R2, nunca no Supabase. Enquanto o R2 não estiver ativo, ícones fixos ficam em `public/arte` (servidos pela Cloudflare). Remova o original só depois de confirmar que a cópia nova abre.
- **L4.** Animações pesadas respeitam `prefers-reduced-motion`.
- **L5.** O topo não pode quebrar em duas linhas no computador; ao acrescentar algo nele, confira de 900 px a 1920 px com o botão Modo Staff visível.
- **L6.** A fonte Ninja Naruto só tem ASCII: acentos (inclusive o mácron de Ryō) são desenhados pelo `NarutoText`. Texto acentuado em título usa sempre `NarutoText`.

## 7. Datas
- **D1.** Viradas, prazos e cupons no horário de Brasília (UTC−3); no banco tudo em UTC.
