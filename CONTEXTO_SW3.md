# Contexto do Projeto — Loja SW3 (Shinobi World 3: Ninja Trinity)

> Fonte de contexto atualizada do projeto. Quando houver conflito entre documentos e banco, valem `supabase/migrations/*.sql` e `docs/iro-contexto-site-loja.md` (contrato com o bot Iro).

## 1. O que é
Site de **loja, ficha ninja, missões e mural** para o **SW3 (Shinobi World 3: Ninja Trinity)**, um RPG de tema ninja jogado em um **servidor de Discord**.
Os jogadores ganham e gastam **S Ryō** e **S Token** no site e **Ryō** (moeda do bot, `player_vars.vars->>'ryo'`) — três moedas fictícias separadas (REGRAS E2). **Não existe pagamento com dinheiro real.** Projeto independente de fãs, sem vínculo oficial com marcas registradas.

## 2. Equipe e papéis
| Quem | Papel |
|---|---|
| **Matheus** | Dono do projeto, decisões finais |
| **Claude** | Arquitetura, banco de dados, segurança e revisão |
| **Codex** | Backend, painel administrativo e integração com o bot |
| **Antigravity (Gemini)** | Frontend, identidade visual, responsividade e experiência |

## 3. Stack
- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS** + **Zod**
- **Supabase**: PostgreSQL, Auth (**Discord OAuth**), Storage (`item-midia`, `retratos`) e RLS em todas as tabelas
- **Cloudflare Workers** (via `@opennextjs/cloudflare`) para hospedagem, com deploy automático no push da `main`
- Bot do Discord integrado via `/api/bot` com `service_role` exclusivamente no servidor
- O protótipo `loja-sw3.html` fica na raiz só como referência visual; o site é o app Next em `src/`.

## 4. Funcionalidades
1. **Loja (`/loja` e `/loja/[slug]`)**: vitrine com filtros por categoria e raridade, selos de estado (Esgotado em carimbo hanko, Novo, Restam X), página do item com trilha de navegação, descrição em Markdown seguro, notas coloridas, abas de técnicas/moveset e recibo de pergaminho com idempotência.
   - **Loja de Ryo (`/loja?loja=ryo`)**: aba separada da de S-Ryo, com os itens do bot Iro (`leth_shop_stock.moeda = 'ryo'`, só ID 1000+) pagos em Ryo (`player_vars.vars->>'ryo'`). Mesmo visual da S-Ryo (cartões ofuda, chips, seções por categoria com cor própria); item sem imagem ganha ilustração gerada pelo nome e pela descrição (`ArteItemRyo.tsx`). Compra por `comprar_item_ryo` (0068), histórico em `compras_ryo`, fora do extrato de S-Ryo.
2. **Missões com recarga (`/missoes`)**: uma missão em andamento por vez, recarga por tipo (`diaria` 1 dia, `intermediaria` 3 dias, `avancada` 7 dias) iniciada ao entregar ou desistir, contador regressivo baseado no horário do servidor e fila de avaliação da staff.
3. **Ficha Ninja e Perfil (`/perfil` e `/ninja/[id-curto]`)**: cartão shinobi com atributos (0–5 em passos de 0,5), contagem de missões por rank (S–D), equipe com links entre colegas, saldo de Ryō, inventário com status de entrega no RP e extrato. Clã e especialidade são opcionais.
4. **Eventos e Cupons (`/eventos`)**: promoções por período e cupons aplicáveis **na próxima compra** (`usos_por_jogador`).
5. **Mural (`/mural`)**: avisos fixados pela staff e anúncios entre shinobis (`venda`, `troca`, `procura`), com soft delete (`mural_apagar_meu`), limite anti-spam e imagens adaptadas ao formato original sem recorte.
6. **Painel da Staff (`/admin`)**: gestão de itens, eventos, cupons, jogadores, notas, fila de aprovação de missões, moderação do mural, cargos (dono) e auditoria legível.
7. **Personalização e Conforto (`/ajustes`)**: tema claro/escuro/sistema, cor livre `#RRGGBB` com motor de contraste automático (`SW3Paleta`), interruptor **Letras no fundo** (`.kana-fundo`) salvo no cookie `sw3-tema` sem FOUC.
8. **Transparência, LGPD e Operação**: `/privacidade`, `/termos`, `/ajuda`, `/status`, `robots.txt`, `sitemap.xml`, `manifest.webmanifest` e imagem OG mangá por item.

## 5. Tabelas do banco (nomes oficiais em português)
`profiles`, `categorias`, `itens`, `item_notas`, `item_tecnicas`, `inventario`, `compras`, `ryo_transacoes`, `eventos`, `cupons`, `cupom_usos`, `cupom_tentativas`, `player_notes`, `mural_posts`, `loja_config`, `audit_log`, `ninja_fichas`, `missoes`, `missoes_jogador`.

Views: `perfis_publicos` (restrita a `authenticated`, `security_invoker = true`) e `fichas_publicas`.
Cargos: `jogador`, `admin`, `dono`.

## 6. Regras de segurança (não negociáveis)
- Toda movimentação de Ryō, compra, estorno, ajuste de inventário, nota, publicação/exclusão do mural e ciclo de missões passa por **RPCs transacionais** no Postgres (`security definer` com `search_path = public`).
- O frontend **nunca** grava em `audit_log` diretamente: apenas triggers e RPCs escrevem auditoria.
- Compra protegida por idempotência (`p_chave uuid`), ordem fixa de travas (`profiles → itens → cupons`) e cálculo de preço no servidor.
- `service_role` nunca vai para o bundle do navegador.
- Toda rota/ação de staff valida o cargo no servidor a cada acesso.

## 7. Identidade visual (Ninja Trinity)
- **Padrão**: modo **claro** com papel creme `#FEE8B1`, superfícies `#FFF6DE` / `#FFF8E6`, tinta `#2B1505`, topo coral `#F26954` e destaque laranja `#F4641E`.
- **Tipografia**: `Ninja Naruto` (local via `next/font/local`, com camada visual `aria-hidden` + `user-select: none` no `NarutoText` e texto puro acessível em `.sr-only`) + fonte de interface legível.
- **Motor de paleta (`lib/tema/paleta.ts`)**: mede contraste contra `#FEE8B1` (claro) e `#3A2210` / `#1A0C03` (escuro), garantindo ≥ 4,5:1 em textos/botões e ≥ 3:1 em bordas/foco.
- **Raridades (tabela única com nome escrito na faixa)**: Comum `#8E7766` (常), Raro `#0A64C3` (稀), Épico `#6B3FA0` (極), Lendário `#F4A21E` (伝, com contorno de 2px).
- **Letras japonesas no fundo**: 3 linhas lentas em `translateX` com opacidade 0,04–0,07, pausadas fora de foco e desligáveis por `prefers-reduced-motion`, impressão ou Ajustes › Conforto.
- **Proibido** usar marcas ou símbolos oficiais de Naruto; aviso de projeto de fãs no rodapé.

## 8. Definições fechadas (Notas e Mural)
- **Legenda das notas da staff (`player_notes.status`)**:
  - `pendente`: aguardando ação da staff.
  - `feito`: **entregue no RP**.
  - `gerado`: **ficha ou recompensa registrada**.
- **Mural**: jogadores podem publicar `venda`, `troca` e `procura`; `aviso` é exclusivo da staff. A aprovação prévia é controlada por `loja_config.mural_requer_aprovacao` (padrão `false`).

## 9. Mapa de decisões
| Data | Decisão | Motivo | Onde está |
|---|---|---|---|
| 2026-11-28 | Tema padrão claro Ninja Trinity (`#FEE8B1` + `#F4641E`) | Identidade mangá vibrante com alto contraste | `0007_tema_trinity_padrao.sql`, `src/lib/tema.ts` |
| 2026-11-28 | Ficha ninja separada em `ninja_fichas` | Desacoplar dados de RP do perfil de conta e saldo | `0008_ficha_ninja.sql` |
| 2026-11-29 | Missões com recarga (1d / 3d / 7d) ao entregar ou desistir | Evitar troca/farm de missões e automatizar recompensa | `0009_missoes.sql`, `/missoes` |
| 2026-11-29 | Raridade Épico em roxo-tinta `#6B3FA0` | Evitar confusão visual com vermelho das notas/rodapé | `src/lib/tema.ts`, `src/app/globals.css`, `loja-sw3.html` |
| 2026-11-29 | Teto diário de ajuste de Ryō por admin em `50.000` | Mitigar abuso de conta admin mantendo autonomia | `0010_correcoes.sql` (`loja_config.teto_ajuste_ryo_diario`) |
| 2026-11-29 | Cookie único `sw3-tema` com `{ modo, cor, kana }` | Sem FOUC em tema e letras de fundo, sem `data-accent` | `src/lib/tema.ts`, `src/app/layout.tsx` |
| 2026-11-29 | Regras avançadas de desconto de evento (`evento_regras`) | Mantido pendente de confirmação do dono do projeto | decisão pendente (o antigo PROMPT_MELHORIA_GERAL.md saiu do repositório) |
| 2026-12-14 | Loja de Ryo em aba própria, sem misturar com S-Ryo; só ID 1000+ | Moedas diferentes (1 S-Ryo = 100 Ryo); a importação automática pegava IDs de 3 dígitos | `20261214000068_loja_ryo.sql`, `src/components/LojaRyoView.tsx` |
| 2026-12-15 | Loja de Ryō em 3 seções: Item, Substância, Suporte | Decisão do dono; só exibição, o bot mantém as categorias | `src/components/LojaRyoView.tsx` |
| 2026-12-15 | Saldo de Ryō visível a todos (topo ≥ 560 px e perfil); Loja de Ryō segue só staff | Decisão do dono | `0072`, `Header.tsx`, `perfil/page.tsx` |
| 2026-12-14 | Itens de Ryo sem imagem ganham thumb desenhada (objeto + detalhe + cor da categoria) | Visual igual ao da loja de S-Ryo sem depender de arte manual | `src/components/ArteItemRyo.tsx` |

## 10. Varredura de 15/12/2026 (Claude, branch `claude/varredura-ryo`, base `origin/main` 7bb83db)

### Plano (ordem pedida pelo Matheus)
1. Segurança, saldo e perda de dados → 2. Consumo do Supabase → 3. Moeda Ryō → 4. Funções quebradas → 5. Visual e desempenho.

### Problemas encontrados, por gravidade
| # | Gravidade | Problema | Estado |
|---|---|---|---|
| 1 | **Crítica** | `perfis_publicos` (view atualizável, dona `postgres` que ignora RLS) aceitava INSERT/UPDATE/DELETE de qualquer player logado: dava para **apagar perfis de outros** (cascata em compras, extrato, fichas, inventário) e renomear/trocar avatar | **Corrigido**: 0070 aplicada; DELETE pela API agora dá 401. Sem sinal de abuso (15 contas = 15 perfis, nenhum avatar estranho) |
| 2 | Alta | `combate_passivas_publicas` idem: participante revelava/editava passivas ocultas do Boss | Corrigido (0070) |
| 3 | Alta | 0064 nunca rodou: player lia `missoes_jogador.codigo_conclusao` e concluía missão sem fazer | Corrigido: 0064 aplicada |
| 4 | Alta | 0065 nunca rodou e o cadastro público do Auth está aberto (`disable_signup=false`): conta nova com o Discord ID de outro player | 0065 aplicada (o cadastro não confia mais no metadata). **Falta o Matheus desligar o cadastro no painel** |
| 5 | Média | `cc_arsenal_bak_imgbb` (backup do bot) sem RLS e com escrita para visitante | Corrigido (0070) |
| 6 | Média | Imagens de item/avatar no Supabase Storage, PNG de até 2,5 MB para thumbs de 94 px | Script pronto (`scripts/migrar-imagens-r2.mjs`): 40 imagens, 9,2 MB → 0,72 MB. **Aguarda R2 ativado** |
| 7 | Baixa | Topo do computador quebrava o menu em 2 linhas para quem tem o botão Modo Staff | Corrigido (`paridade-prototipo.css`) |
| 8 | Baixa | `/mural`: avatares/anexo do Discord expirados dão 404 no console (a tela já usa reserva) | Não corrigido (origem externa) |

Conferido e **sem problema**: funções de dinheiro (`comprar_item`, `abrir_lootbox`, `executar_giro`, `girar_cla`, `resgatar_cupom`, `garganta_comprar`, `combate_encerrar` via `combate_travar`) travam linha e/ou têm chave; extrato de S Ryō só do próprio player (política restritiva); nenhuma imagem em base64 no banco; polling já ≥ 60 s e pausado com aba oculta.

### O que mudou (commits, um por item)
- `70d550b` 0070 views só leitura + backup do bot fechado (aplicada com 0064 e 0065). Backup do estado anterior: `~/backups-irobrain/20261215-antes-seguranca/estado.json`.
- `e8b77ac` ícone da moeda Ryō (`public/arte/ryo.webp`, 64 px, 2,4 KB, transparente, de `IMAGENS/sem_fundo.png` sem redesenho) + `MoedaRyoBot` + mácron no `NarutoText`.
- `9013c2a` Loja de Ryō em Item / Substância / Suporte (Naruto nos títulos e chips).
- `0c1477c` 0071 `staff_ajustar_ryo` (lote até 50, tudo ou nada, chave contra clique duplo, teto diário = teto do S Ryō × 100, recusa remover mais que o saldo) + `ryo_ajustes` + `staff_saldos_ryo`. Aplicada.
- `2187fc9` 0072 `saldos()` com a coluna `ryo` (aplicada) + `usuarioAtual.ryoBot` + saldo de Ryō no topo e no perfil + topo que não quebra.
- `b5a70fb` painel "Dar ou tirar Ryō" e coluna Ryō em `/admin/jogadores`.
- `2c7b517` histórico de Ryō no Extrato do perfil (sob demanda).
- `0a7bd41` script de migração para o R2. `478b08b` `REGRAS.md` + `CLAUDE.md`/`GEMINI.md`/`AGENTS.md`.

### Testes feitos
- Banco (PGlite com as funções reais da produção + 0071): 16 casos passam — compra normal, saldo insuficiente, clique duplo, falha no meio (nada cobrado/entregue/baixado), visitante e player barrados, lote, remoção acima do saldo, sem Discord, permissões de Mod, teto, lote reaproveitado.
- Produção: grants conferidos por SQL; `DELETE /rest/v1/perfis_publicos` como visitante → 401; `saldos` reconhecida pelo PostgREST.
- Telas (dev local + Chromium headless, 390–1920 px, claro e escuro): Loja de Ryō com os 25 itens reais, modal de compra, topo, cartões do perfil, painel da staff, histórico (estado de erro).
- Site no ar como visitante (14 rotas × celular/computador): sem erro de JS nem rolagem lateral.
- `npm run test:consumo` (19/19), `tsc`, `eslint` (0 erros), `npm run build` (Worker 2,23 MiB gzip).
- **Não testado** (precisa de login real): compra e ajuste de Ryō de ponta a ponta logado como staff, histórico com dados, topo logado no celular real.

### Estimativas de consumo das consultas novas (REGRAS §3)
- `saldos()` +1 coluna: ~10 bytes por player por página logada (sem chamada nova).
- Histórico de Ryō do player: ≤ 40 linhas (~4 KB) só ao clicar. Histórico da staff: 30 linhas (~6 KB) só ao clicar.
- Ajuste em lote: 1 chamada por ajuste.

### O que falta / depende do Matheus
1. Desligar "Allow new users to sign up" no Auth (Supabase → Authentication → Sign In / Providers).
2. Ativar o R2 → rodar `node scripts/migrar-imagens-r2.mjs --executar` (com `R2_BUCKET` e `R2_PUBLICO`), conferir e só então aplicar `r2-trocar-urls.sql`; depois mudar os uploads do site (item, avatar, boss, mural) para o R2 e mover `ryo.webp`/`s-ryo.webp`/`s-token.webp`.
3. Publicar a branch na `main` (deploy). As migrations já estão no banco e o site atual é compatível com elas.
4. Recompensas, cupons e lootbox não pagam Ryō (só S Ryō/S Token). Incluir Ryō como prêmio muda regra do RPG: decisão do Matheus.
5. Mandar o print de Egress do painel (Organization → Usage) para fechar o antes/depois.

## 11. Página completa e edição dos itens da Loja de Ryō (16/12/2026, Claude, branch `claude/ryo-pagina-item`)

### O que mudou e por quê
A loja de S Ryō tinha página do item (descrição longa, notas, técnicas, edição da staff); a de Ryō só tinha o modal de compra. Os itens de Ryō ficam em `leth_shop_stock` (do bot), e as ferramentas da staff dependiam de `itens.id`. **Nada foi copiado para `itens`** (0068 e o gatilho `itens_sem_item_ryo` intactos).

- **Banco (0073, aplicada):**
  - Tabelas `ryo_item_detalhes`, `ryo_item_notas` e `ryo_item_tecnicas`, ligadas ao `item_id` do bot com `on update cascade` (acompanham o `leth_trocar_item_id`). RLS ligada, leitura só `is_moderador()`, sem escrita direta.
  - Funções `ryo_item_detalhe`, `staff_ryo_item_salvar`/`_situacao`/`_descricao`/`_nota_salvar`/`_nota_remover`/`_tecnica_salvar`/`_tecnica_remover`/`_tecnicas_ordem` e `staff_ryo_proximo_id`. Cada uma confere staff e grava em `audit_log`.
  - **Versão do item** (md5 dos campos editáveis + estoque): se uma compra ou uma edição pelo Discord mudou o item, a gravação é recusada e a página recarrega.
  - `loja_ryo()` passa a mostrar à staff os itens com prazo vencido (sem venda), para reabrir; a compra continua recusando.
- **Regras do bot respeitadas** (lidas em `IRO MAN/Iro-main/loja_admin.py` e `leth_shop.py`):
  - nome com até 60 caracteres, sem `|`, crase ou `@`, não só números, e único sem acento/maiúscula entre os não excluídos das duas lojas;
  - descrição curta até 500; categoria até 50; preço inteiro de até 9 dígitos (0 = não vende);
  - usos 0 (infinito) a 1.000.000; requisitos `level:N,cargo:ID`; imagem http(s);
  - estoque 80–99 = infinito (o formulário tem "Estoque infinito", grava 99 e recusa 80–99 digitado);
  - ID nunca reaproveitado; `editado = true` e `atualizado_por` = Discord ID da staff, como o `!edititem`.
- **Cache do bot:** ele relê `leth_shop_stock` do Supabase ao abrir a loja, trocar de página, comprar e usar (`_stock_rows`). A edição do site vale no Discord na interação seguinte.
- **Site:**
  - `/loja/ryo/[id]`, no visual da página de S Ryō (só staff, conferido no servidor e no banco).
  - O cartão da vitrine vira link; "Comprar" na página abre o modal de sempre. O modal mostra "Ver mais" quando não foi aberto pela página.
  - "Voltar para a loja" volta com busca/categoria/ordem (na URL: `rq`, `rcat`, `rord`) e a mesma rolagem.
  - Staff: Editar item, Novo item (sugere o próximo ID ≥ 1000), Retirar da venda / Reativar, Excluir (confirmação; compras e inventários ficam).
  - Descrição longa, notas e técnicas usam os **mesmos componentes** da loja de S Ryō (`FerramentasItemStaff` com a prop `acoes`).
- **Consumo:**
  - a vitrine continua sem descrição longa, notas e técnicas: só a página do item carrega (1 RPC + saldo);
  - a vitrine fica 60 s em memória na aba, então voltar de um item não refaz a consulta; compra e edição apagam esse cache;
  - imagens e mídia de técnica **só por link** (R2 ainda inativo; nenhum upload novo no Supabase, REGRAS L3).

### Arquivos
- `supabase/migrations/20261216000073_loja_ryo_pagina_item.sql` + `supabase/desfazer/…_desfazer.sql` (backup em `~/backups-irobrain/20261216-antes-0073/`).
- `src/app/loja/ryo/[id]/page.tsx`, `LojaRyoItemCliente.tsx`, `src/app/loja/ryo-item-actions.ts`, `src/components/staff/EditorItemRyo.tsx`.
- `src/components/CompraRyo.tsx` (modal + thumb, saídos da vitrine), `src/components/DescricaoMarkdown.tsx`, `src/lib/loja-ryo.ts`, `src/lib/loja-ryo-cache.ts`.
- Alterados: `LojaRyoView.tsx`, `FerramentasItemStaff.tsx`, `LojaItemCliente.tsx` (só passou a importar o `DescricaoMarkdown`), `ryo-actions.ts`, `loja-ryo.css`.

### Testes feitos
- PGlite, com as funções reais da produção + 0073 (15 casos):
  - player e visitante barrados; criar; ID e nome repetidos recusados; validações do bot; editar;
  - "item mudou" recusado; preço 0 desativa; retirar/reativar; prazo vencido;
  - descrição, notas e técnicas; troca de ID leva os detalhes junto; excluir preserva compras;
  - compra normal continua igual.
  Também desfazer → reaplicar.
- **Produção, em transação desfeita no fim** (nada gravado; conferido 0 linhas depois):
  - player recusado, vitrine vazia para ele;
  - criar, editar, versão velha recusada, nome repetido recusado, retirar/reativar;
  - descrição, nota e 2 técnicas reordenadas;
  - linha no formato do bot (`moeda=ryo`, `editado`, autor = Discord ID); excluir some da vitrine; 9 registros em `audit_log`.
- API como visitante: as RPCs nem aparecem (404) e a tabela de notas recusa leitura.
- Telas (dados reais do item 1017/1002 + notas/técnicas de exemplo, Modo Staff forçado num teste local): 390 px e 1280 px, claro e escuro, staff e player, formulário de edição, aviso 80–99.
- Vitrine: filtros da URL, botão Novo item, abrir item → voltar (rolagem 1400 → 1400, filtros mantidos, nenhuma consulta nova).
- Página de S Ryō comparada pixel a pixel com a do ar: igual (só o selo do modo dev difere).
- `tsc`, `eslint` (0 erros), `npm run test:consumo` 19/19, build ok (Worker 2,26 MiB gzip).

### O que falta / depende do Matheus
1. Publicar (merge na `main`). A 0073 já está no banco e é compatível com o site atual.
2. Testar logado como staff: criar um item de teste, editar cada campo, retirar/reativar, excluir; conferir no Discord (`!loja` → Loja de Ryo).
3. "Retirar da venda" no site = `ativo = false`. Se alguém editar esse item pelo `!edititem` do bot, o bot volta a ativá-lo (o bot liga `ativo` sempre que o preço é maior que 0).
4. Upload de imagem da Loja de Ryō: só depois do R2.
5. Regra sugerida para aprovação: *"Recurso que existe na loja de S Ryō (página, descrição, edição) deve existir também na Loja de Ryō, salvo decisão do Matheus."*

## 12. Seções editáveis e textos mais curtos na Loja de Ryō (16/12/2026, Claude, branch `claude/ryo-categorias`)

- **O que mudou:** a staff cria, renomeia, troca a cor, reordena e remove as seções da vitrine (ex.: "Armas Ninja"), pelo botão **Seções** ao lado dos chips (só no Modo Staff), e escolhe quais categorias do bot entram em cada uma. Uma categoria fica numa seção só. Categoria sem seção vai para a seção padrão, ou para "Outros" se não houver padrão. **Só muda o site:** o bot e a categoria de cada item ficam iguais.
- **Banco (0074, aplicada):** tabela `ryo_secoes` (RLS, leitura só staff), `ryo_secoes_lista`, `staff_ryo_secao_salvar` / `_remover` / `staff_ryo_secoes_ordem`, `ryo_categoria_chave` (tira acento, maiúsculas e o "s" final de cada palavra, igual ao site). Semente = as 3 seções de antes. Desfazer: `supabase/desfazer/20261216000074_ryo_secoes_desfazer.sql`.
- **Textos:** a pedido do Matheus, saíram as explicações longas da Loja de Ryō (linha do `!converter` na vitrine, avisos do formulário, rodapé do Comprar, toasts e textos de seção vazia). O aviso do `!converter` só aparece no modal quando falta saldo.
- **Arquivos:** `src/components/staff/SecoesRyoStaff.tsx` (novo), `src/lib/loja-ryo.ts`, `LojaRyoView.tsx`, `ryo-actions.ts`, `ryo-item-actions.ts`, página do item, `CompraRyo.tsx`, `EditorItemRyo.tsx`, `loja-ryo.css`.
- **Testes:** PGlite com 6 casos + desfazer/reaplicar; banco real em transação desfeita (player barrado, criar "Armas Ninja" tira a categoria de Item, remover, 2 registros de auditoria, nada gravado); telas a 390 px e 1280 px, claro e escuro (vitrine, lista, formulário e confirmação de remover); tsc, test:consumo 19/19, build ok (2,26 MiB gzip).
- **Falta:** publicar e testar logado como staff (criar seção, mover categoria, reordenar, remover).

## 13. Curva nova de XP/nível (19/12/2026, Claude, branch `claude/xp-curva-nova`)

- **Problema:** em 18/12 o bot trocou a curva e migrou o XP. O site seguia com a antiga: `iro_definir_xp` cortava o XP em 1.899.250 e gravava `nivel = 100`. Valia para todo prêmio de XP (cupom, lootbox, missão, ajuste da staff). O cupom XISPE (10.000 XP) teve 8 resgates, todos cortados.
- **Banco (0075, aplicada em 19/12):** curva nova em `iro_xp_para_nivel`/`iro_nivel_por_xp`; `iro_definir_xp` grava só `xp`, sem teto (quem grava `nivel` é o bot); `xp_niveis` devolve `sem_teto` (Unlimited = `quebroulimite3`); `staff_ajustar_xp` aceita até 5.050.000 / nível 100, ou nível 1000 com Unlimited. Não altera XP de ninguém. Desfazer: `supabase/desfazer/20261219000075_xp_curva_nova_desfazer.sql`.
- **Site:** `src/lib/nivel.ts` com a mesma curva; barra de nível, RG, perfil e painéis da staff passam do 100 para quem tem Unlimited; as actions da staff aceitavam no máximo 2.000.000 ao definir XP.
- **Testes:** PGlite com as funções reais da produção (reproduz o corte, confirma a correção, compara banco e site nos níveis 0–1000, desfaz e reaplica); ensaio no banco real com rollback: nível calculado igual ao do bot nos 24 jogadores com XP.
- **Devolução:** os 10.000 XP dos 8 resgates foram creditados em 19/12 (entregas 49–56).
- **Falta:** conferir logado.

## 14. Organização da pasta e consumo da Garganta (19/12/2026, Claude, branch `trabalho/atual`)

- **Pasta principal:** "TRABALHO LOJA" saiu da `otimizacao-total` (07/12) e agora acompanha a `origin/main`. O trabalho solto (Codex e outras sessões) está na branch local `backup/pasta-antiga-2026-12-19`, sem revisão e fora do GitHub, com cópia em `~/backups-loja/20261219-antes-organizacao/`.
- **Consumo (C2):** a leitura de `garganta_itens` trocou o `select("*")` pelas 18 colunas usadas (`GARGANTA_ITEM_COLS`, em `src/lib/garganta.ts`). O ganho é pequeno (2 itens hoje); o teste agora não aceita `select("*")` em nenhum arquivo.
- **Teste:** `npm run test:consumo` falhava em pasta com acento ou espaço no caminho; corrigido.
- **Medição:** banco com 22 MB; Storage com 9,2 MB, sendo 21 PNGs acima de 150 KB (item 30 = 2,5 MB). Foto do `pg_stat_statements` em `~/backups-loja/20261219-consumo/`, para comparar depois de 24 h (C6).
- **Testes:** `test:consumo`, `eslint` e build com Node 22. Não testado: Garganta no navegador, logado.
- **Falta:** R2 (Matheus), print de Egress, instalar o Node 22 no computador (o do sistema é o 18).

## 15. Escolha direta de Kekkei Fanmade no inventário (19/12/2026, Antigravity, branch `feat/fanmade-escolha`)

- **O que mudou e por quê:** a pedido do Matheus, o item `004` (*Fanmade à Escolha*) deixou de ser um sorteio aleatório (`ModalGiro` / `executar_giro`) e passou a abrir uma **janela de escolha** com todas as 10 Kekkei Fanmade atuais (*Dharma, Getsuga, Ikuchi, Kakura, Kure, Mikazushi, Nogyo, Raiju, Tabiki e Yamazaki*). Ao escolher, consome 1 unidade de `leth_shop_004`, impede escolher uma fanmade que o jogador já possui, salva permanentemente no inventário do perfil e continua abrindo a nota para a staff registrar na ficha.
- **Banco (0076, aplicada; funções e permissões conferidas no banco em 19/12):**
  - `supabase/migrations/20261219000076_fanmade_escolha.sql` + desfazer em `supabase/desfazer/20261219000076_fanmade_escolha_desfazer.sql`.
  - RPC `escolher_fanmade(p_codigo text, p_chave uuid)`: `security definer`, trava `for update` em `profiles` e `player_vars`, chave de idempotência `p_chave` (sem gasto duplo), bloqueia fanmade repetida, grava em `giros_jogador` (`tipo = 'fanmade'`), abre nota em `player_notes` e registra em `audit_log`.
  - RPC `fanmades_jogador(p_jogador uuid default null)`: devolve as fanmades salvas do próprio jogador (ou de qualquer jogador para staff), deduplicadas e com `limit 50`.
  - `executar_giro` passa a recusar `p_tipo = 'fanmade'` no banco (evita burlar a janela pela API).
- **Site:**
  - `ModalEscolhaFanmade.tsx` + `fanmade-escolha.css`: janela em estilo pergaminho Ninja Trinity (claro e escuro, grade 2×5 no celular e 5×2 no computador), exibe todas as 10 Kekkei Fanmade com selo "No inventário" nas já obtidas, barra de confirmação antes de gastar e aviso de sucesso sem `location.reload()`.
  - `src/app/perfil/page.tsx`: botão **Escolher** no item `004`, seção **Kekkei Fanmade** com as escolhidas salvas no inventário (contadas no resumo de itens) e suporte a `/perfil?escolher=fanmade` (e `/perfil?girar=fanmade`).
  - `src/app/perfil/giros-actions.ts`: `minhasFanmadesAction`, `escolherFanmadeAction` (com fallback limpo enquanto a 0076 não for aplicada) e bloqueio de `fanmade` em `girarAction`.
  - `src/lib/giros.ts`, `src/data/giros.json`, `src/data/golpes/complementos-iro.json`, `ModalCompra.tsx`, `LojaItemCliente.tsx`, `ModalGiro.tsx`: textos e redirecionamento pós-compra atualizados de "girar/sortear" para "escolher".
- **Testes feitos:** `npm run typecheck` (0 erros), `eslint` nos arquivos alterados (0 erros, 0 avisos novos), `scripts/testar-egress.mjs` (5/5), verificações estáticas de `scripts/testar-consumo.mjs` (sem `location.reload()`, sem `select("*")`, etc.), conferência automatizada das 10 imagens WebP em `public/giros/` e consistência com `0014` e `0076`.
- **Não testado / falta:**
  1. Revisão do Claude (O2) e teste da migration `0076` (e desfazer) em PGlite antes de aplicar no banco de produção (B1, B2, B5).
  2. Rodar `npm run test:consumo` completo e `npm run build` com Node 22 (máquina ainda está com Node 18.19.1).
  3. Teste visual ao vivo no navegador (390 px e desktop, claro e escuro) e fluxo completo logado com um item `004` real após aplicar a migration `0076`.

## 16. Escolha direta de Clã no inventário — item 002 (19/12/2026, Antigravity, branch `feat/cla-escolha`)

- **O que mudou e por quê:** a pedido do Matheus, o item `002` (*Escolher Clã*) também deixou de ser sorteio aleatório e passou a usar a janela de escolha direta com os **54 clãs** (todos os 53 clãs do Spin de Clãs + Hoshigaki, cada um com seu brasão em `public/giros/cla-*.webp`). O **Spin de Clãs** (item `005` / Tubo de Células / `spin_clas` / `girar_cla`) permanece intacto (regra E4).
- **Banco (0077, aplicada; 54 clãs conferidos no banco em 19/12):**
  - `supabase/migrations/20261219000077_cla_escolha.sql` + desfazer em `supabase/desfazer/20261219000077_cla_escolha_desfazer.sql`.
  - Insere os 22 clãs adicionais em `giro_opcoes` (`tipo = 'cla'`, `on conflict do nothing`), somando 54 clãs sem alterar nenhum registro existente.
  - RPC `escolher_cla(p_codigo text, p_chave uuid)`: transacional (`for update` em `profiles` e `player_vars`), idempotente por `p_chave`, bloqueia clã repetido (`cla_ja_obtido`), consome 1 unidade de `leth_shop_002`, salva em `giros_jogador` (`tipo = 'cla'`), abre nota para a staff em `player_notes` e grava em `audit_log`.
  - RPC `clas_escolhidos_jogador(p_jogador uuid default null)`: devolve os clãs salvos do próprio jogador (ou de qualquer jogador para staff), deduplicados, `limit 60`.
  - `executar_giro` passa a recusar também `p_tipo = 'cla'` no banco (mantendo apenas `kekkei` / item `072` no sorteio).
- **Site:**
  - `ModalEscolhaFanmade.tsx` + `fanmade-escolha.css`: reaproveitados para `tipo = "fanmade" | "cla"`, agora com campo de busca sem acento/maiúscula e rolagem interna para os 54 clãs.
  - `src/app/perfil/page.tsx`: botão **Escolher** no item `002`, seção **Clãs no inventário** (`X/54`) e suporte a `/perfil?escolher=cla` (e `/perfil?girar=cla`).
  - `src/app/perfil/giros-actions.ts`: `meusClasEscolhidosAction`, `escolherClaAction` (com fallback seguro enquanto a 0077 não rodar) e bloqueio de `cla` em `girarAction`.
  - `src/lib/giros.ts`, `src/data/giros.json`, `src/data/golpes/complementos-iro.json`, `ModalCompra.tsx`, `LojaItemCliente.tsx`: catálogo dos 54 clãs e textos da loja/pós-compra atualizados para "Escolha de Clã" / "Escolher agora".
- **Testes feitos:** `npm run typecheck` (0 erros), `eslint` nos arquivos alterados (0 erros, 0 avisos novos), `scripts/testar-egress.mjs` (5/5), verificações estáticas de consumo e conferência automatizada dos 54 clãs (JSON, imagens WebP e SQL 0014 + 0077).
- **Não testado / falta:**
  1. Revisão do Claude (O2), teste em PGlite e aplicação das migrations `0076` e `0077` no Supabase (B1, B2, B5).
  2. Rodar `npm run test:consumo` completo e `npm run build` com Node 22.
  3. Teste visual ao vivo (390 px e desktop, claro e escuro) e escolha real de item `002` após aplicar a `0077`.
  4. O texto curto `"Roll de Clã Aleatório"` que aparece no cartão do item `002` na vitrine vem da descrição salva no banco (`public.itens`); a staff pode ajustar pelo editor do item na loja/painel.

## 17. Varredura geral (19/12/2026, Claude, branch `claude/varredura-1912`)

- **Banco (0078):**
  - estoque de 80 a 99 é infinito, como no bot: compra, entrega, ajuste e estorno não mexem nele;
  - edição da staff marca `leth_shop_stock.editado`, senão o catálogo do bot desfaz nome, preço e venda;
  - `staff_salvar_item_completo(p_manter)`: preço e estoque que a staff não mexeu não são regravados;
  - edição rápida (`staff_atualizar_item_rapido`) muda preço e estoque também em `leth_shop_stock`, que é quem cobra; o interruptor da lista continua só no site;
  - item retirado ou excluído no bot aparece como fora de venda e só volta se a staff religar no editor (`foraDeVenda`, `ligadoNaVenda`);
  - `leth_shop_log` aceita os tipos do bot (`consumo`, `devolucao`, `conversao`, `catalogo`) e linha sem item;
  - Loja de Ryō confere o nível pelo `xp`, não pela coluna `nivel`;
  - "marcar todas as notas como entregues" funciona (gravava colunas inexistentes);
  - extrato da Garganta registra a moeda certa.
- **Chave única (S4):** `operacao_unica(chave, operacao, args)` envolve `ajustar_ryo`, `staff_ajustar_xp`, `inventario_ajustar` e `garganta_comprar`. Na tela, `useChaveOperacao()`; no servidor, `rpcUnica()`. A Garganta manda também a moeda escolhida (vale com a 0048 + 0079).
- **Site:** redirecionamento aberto no login fechado; erros de rede tratados nos botões da staff e das missões; datas no fuso de Brasília; falha de leitura não aparece mais como saldo, nota ou venda vazia.
- **Desfazer:** `supabase/desfazer/20261219000078_varredura_paridade_bot_desfazer.sql`, publicando antes a versão anterior do site.
- **Aplicada em 19/12:** 0078 (pelo dono, conferida). Item 002 religado no site, como no bot.
- **Pacote aplicado pelo dono (0079 conferida no banco em 19/12):** 0046, 0048, 0050, 0059, 0066 e 0079 em uma transação só. A 0079 remove a `garganta_comprar` de 2 parâmetros e leva a moeda em `operacao_unica`. Desfazer: `20261219000079_pacote_pendentes_desfazer.sql`. Conferir no banco antes de contar com elas.
- **Esperando o dono:** preços divergentes de 8 itens (072, 073, 074, 087, 088, 089, 090, 093) e o nome do cargo `1582187496593428531` (item 1022): fora de `discord_roles`, a sincronização o ignora e ninguém compra pelo site.

## 18. Melhoria da Auditoria da Staff (19/12/2026, Antigravity)

- **O que mudou e por quê:** a tela `/admin/auditoria` exibia ações cruas do banco (`update em itens #14`), horário curto sem ano/segundos e `JSON.stringify` bruto dentro de uma célula estreita. Agora a auditoria traduz ações e alvos para português legível (resolvendo nomes de ninjas, itens, eventos, missões e combates), mostra data e horário completos em Brasília (`DD/MM/YYYY` + `HH:mm:ss` + tempo relativo, D1), respeita estritamente as três moedas (S Ryō, S Token e Ryō do bot, E2), destaca compras (quem comprou, item, quantidade, valor pago, cupom, recibo) e ajustes de saldo/XP/inventário, e abre um painel completo **Antes (como era) → Depois (como ficou)** campo a campo com deltas numéricos, opção de ver campos inalterados ("como era completo"), JSON técnico recolhível e botão **Copiar resumo**.
- **Consumo e segurança (C2, C3, S2, S5):** a lista principal segue leve via `auditoria_pagina` (30 linhas, sem `dados_antes`/`dados_depois`); os detalhes completos continuam carregando sob demanda ao abrir a linha (1 leitura da linha + lookup enxuto de perfis relacionados por UUID), com permissão conferida no servidor e no banco, e texto sanitizado via React. CSV exportado atualizado com data/horário completos, ação legível, alvo e resumo.
- **Arquivos:** `src/lib/auditoria.ts`, `src/app/api/admin/auditoria/route.ts`, `src/app/admin/auditoria/page.tsx`, `src/components/staff/AuditoriaDetalhe.tsx` (novo), `src/components/staff-combate.css`, `src/app/admin/AdminLayoutContent.tsx`, `src/types/index.ts`, `scripts/testar-auditoria.mjs` (novo).
- **Testes:** `tsc --noEmit` (0 erros), `eslint` nos arquivos alterados (0 erros), `scripts/testar-auditoria.mjs` (7/7), `test:consumo` + `testar-egress` com Node 22 (19/19), `next build` com Node 22 (ok).
- **Não testado:** abertura real no navegador logado como staff (390 px e desktop, claro e escuro), expansão de registros reais do banco e download real do CSV.

## 19. XP do site apagado pelo bot e integração das branches (19/12/2026, Claude, branch `claude/integracao-1912`)

- **Causa:** o bot guarda o XP de cada jogador na memória (30 min, renovados a cada uso) e regravava o total por cima do banco. O XP dado pelo site (cupom, lootbox, missão, ajuste da staff) não aparecia no `!level` e sumia na mensagem seguinte no RP. Reproduzido com o código do bot; o site e a 0075 gravam certo.
- **Correção (repositório do bot, branch `claude/xp-externo`):** antes de gravar, o bot lê o `xp` do banco e soma a diferença; `!level`, `!rs` e os comandos de XP leem na hora. Custo: 1 leitura pequena por gravação em lote (no máximo 1 por minuto). Só vale depois de publicar e reiniciar o bot.
- **Site:** esta branch junta `claude/varredura-1912` e `feat/auditoria-clara` à `main`. Rótulos de auditoria para fanmade, clã e convites do bot.
- **Numeração:** havia duas 0076 e duas 0077. As da varredura viraram **0078** e **0079** (já aplicadas; só mudou o nome do arquivo).
- **Testes:** bot: 89/89 em `test_levels.py` (7 novos). Site, com Node 22: `tsc`, `eslint` (0 erros), `test:consumo` 19/19, auditoria 7/7, build.
- **Não testado:** telas logadas (auditoria, escolhas, painel da staff) e o bot no ar.

## 20. Auditoria completa com retroceder (19/12/2026, Claude, branch `claude/auditoria-cartoes`)

- **Banco (0080 a 0082), aplicadas pelo dono e conferidas em 19/12:**
  - `0080` completa autor, estado anterior e motivo em 23 funções que gravam em `audit_log`. Vale só daqui para frente.
  - `0081` cria `auditoria_previa` (mostra agora → volta), `auditoria_retroceder` e `auditoria_estornar`. As duas últimas só rodam por `operacao_unica`. Tabelas novas: `audit_reversoes` (original → registro novo) e `compras_estornos` (unidades e valores por moeda).
  - `0082` cria `auditoria_lista` (local, motivo, situação da compra, retrocedidos). `auditoria_pagina` continua existindo.
- **Regras:** só `admin`/`dono`; motivo obrigatório; recusa se o dado mudou depois; saldo, inventário e estoque voltam pela diferença e nunca ficam negativos; teto diário vale; o registro original não é alterado.
- **Pode voltar:** itens, eventos, cupons, missões, fichas e nome do ninja, itens da Loja de Ryō e da Garganta, ajuste de saldo e de inventário; compras, por estorno. A lista fechada é `auditoria_reversivel(acao, tabela)`.
- **Só consulta:** giro, spin, lootbox, combate, cargo, XP, ajuste feito pelo bot e ficha mexida por missão, combate ou sorteio.
- **Estorno:** só unidades que o player ainda tem (unidade parcialmente usada não conta), valor proporcional por moeda. `compra_estornar` antiga segue a mesma regra. O limite de compra por jogador continua contando compra estornada em parte, e a nota de entrega pendente não é cancelada.
- **Decisões:** estoque em edição de item vem desmarcado (pode ter mudado por venda); cupom já usado volta desligado; `conta_anonimizada` não guarda o nome antigo.
- **Site:** `AuditoriaCartao.tsx`, `AuditoriaReverter.tsx` e `src/app/admin/auditoria/actions.ts` novos; `montarCartaoAuditoria` e `linhaCsvAuditoria` em `src/lib/auditoria.ts`. Sem a 0082 a tela usa a lista antiga, sem local nem botões.
- **Ordem de publicação:** banco (0080, 0081, 0082) e depois o site. Desfazer na ordem inversa, com os arquivos em `supabase/desfazer/`.
- **Testes:** PGlite com as funções da produção, 16 grupos (permissão, conflito, clique duplo, três moedas, teto, falha no meio, desfazer e reaplicar); navegação real no Firefox contra esse banco, com admin e dono, em 390 px e computador, claro e escuro; auditoria, `test:consumo`, `tsc`, `eslint` e build.
- **Não testado:** contra o banco de produção e na Cloudflare; com avatar real do Discord; disputa entre duas conexões ao mesmo tempo (o PGlite tem uma só).

## 21. Imagem da moeda Ryō (19/12/2026, Claude, branch `claude/moeda-ryo`)

- `/arte/ryo.webp` agora é a moeda dourada com furo quadrado (pedido do dono); a nota verde ficou em `/arte/ryo-nota.webp`. S Ryō e S Token não mudaram (E2).
- Loja de Ryō, Modo Staff: botão **Moeda** (`EditorMoedaRyo.tsx`) troca a imagem no site inteiro: Moeda, Nota ou imagem enviada (`item-midia`).
- **Migration `0083` (aplicada pelo dono e conferida em 19/12):** coluna `loja_config.ryo_imagem_url` e `staff_ryo_imagem_salvar` (admin, dono e Mod, como o resto da Loja de Ryō). Sem ela o site mostra a moeda nova, mas o botão não salva. Não depende das 0080 a 0082.
- A imagem vem junto do catálogo (mesmo cache): uma leitura pequena a mais por renovação.
- **Testado:** 0083 em PGlite (permissão, endereço inválido, auditoria, desfazer), troca real no Firefox com duas contas, 390 px e computador, claro e escuro. **Não testado:** envio de arquivo ao Storage real.
