# Auditoria — Loja SW3 · branch `otimizacao-total` (07/12/2026)

> Documento vivo desta rodada. Gravidade: **crítico / alto / médio / baixo**.
> "Testado" = verificado de verdade nesta máquina (Linux, Chromium 159 headless e Firefox via
> Playwright, Lighthouse 12). "Emulado" = viewport/toque emulados. "Não testado" = sem acesso
> (login de player/staff pelo Discord, WebKit/iOS, Discord real).

## 0. Escopo real e limites desta rodada

- O site **não é HTML/CSS solto**: é Next.js 16 (App Router) + React 19 + OpenNext na Cloudflare
  Workers. A estrutura de pastas da seção 12 do prompt (`/css`, `/js`, `/functions`) não se aplica;
  a organização segue o padrão do Next (`src/app`, `src/components`, `src/lib`).
- Tamanho: ~51 mil linhas de TS/TSX e ~24 mil de CSS em 20 arquivos. Uma migração completa para
  "um componente de cada" (§3.3) e a troca de todas as cores soltas por tokens é trabalho de
  semanas, com alto risco de regressão visual. Nesta rodada: base de tokens + componentes que
  estavam quebrados. O resto está listado em **Propostas**.
- **Sem login de player/staff**: o login é só Discord OAuth e o `.env.local` não tem
  `SESSION_SECRET`/`DISCORD_*`. Telas de staff foram verificadas com uma página de QA local
  (`/dev-vitrine`, fora do git e bloqueada em produção) que monta o componente real.
- **Outra IA está editando a mesma pasta ao mesmo tempo** (Codex + outra sessão Claude: refazendo
  `FendaViva`, `SombraEntidade`, `CenaFenda`, `hero-fenda.css`, e o painel de cupons). Esses
  arquivos NÃO entraram nos meus commits; os trechos que eu mudei em arquivos compartilhados foram
  montados sobre o `HEAD`, sem levar o trabalho pela metade deles.

## 1. Medição ANTES (produção, `loja-sw3.matheushs1a.workers.dev`, Lighthouse 12)

| Página | Disp. | Perf | A11y | BP | SEO | LCP | CLS | TBT | FCP | TTFB | Peso |
|---|---|---|---|---|---|---|---|---|---|---|---|
| /loja | mobile | 99 | 96 | 100 | 100 | 2.0 s | 0 | 20 ms | 1.4 s | 240 ms | 483 KiB |
| /loja | desktop | 100 | 96 | 100 | 100 | 0.6 s | 0 | 0 ms | 0.4 s | 380 ms | 2570 KiB |
| /loja/024-katon-ryu | mobile | 99 | 97 | 96 | 100 | 1.8 s | 0.001 | 80 ms | 1.6 s | 280 ms | 2488 KiB |
| /eventos | mobile | 96 | 96 | 100 | 100 | 1.6 s | **0.101** | 20 ms | 1.6 s | 161 ms | 448 KiB |
| /missoes | mobile | 99 | 96 | 100 | 66* | 1.7 s | 0.001 | 20 ms | 1.4 s | 308 ms | 416 KiB |
| /mural | mobile | 99 | 96 | 100 | 100 | 1.7 s | 0 | 20 ms | 1.4 s | 234 ms | 425 KiB |
| /spin | mobile | 97 | 96 | 100 | 66* | 1.9 s | 0 | 140 ms | 1.7 s | 156 ms | 460 KiB |
| /combate | mobile | 99 | 96 | 100 | 100 | 1.7 s | 0 | 30 ms | 1.6 s | 226 ms | 433 KiB |
| /ajustes | mobile | 99 | **90** | 100 | 66* | 1.7 s | 0 | 30 ms | 1.4 s | 212 ms | 396 KiB |
| /perfil | mobile | 99 | 96 | 100 | 66* | 1.7 s | 0 | 30 ms | 1.6 s | 355 ms | 425 KiB |
| /ajuda | mobile | 99 | 96 | 100 | 100 | 1.7 s | 0.001 | 40 ms | 1.4 s | 236 ms | 400 KiB |
| /status | mobile | 99 | 96 | 100 | 66* | 1.6 s | 0.001 | 20 ms | 1.4 s | 218 ms | 404 KiB |
| /privacidade | mobile | 99 | 96 | 100 | 100 | 1.6 s | 0 | 20 ms | 1.4 s | 268 ms | 384 KiB |
| /termos | mobile | 99 | 96 | 100 | 100 | 1.7 s | 0 | 30 ms | 1.4 s | 308 ms | 383 KiB |

Desktop: Performance 97–100 em todas; A11y 96 (90 em /ajustes). Tabela completa e JSONs em
`medicoes/` não versionados (scratchpad da sessão).

\* SEO 66 = `noindex` **intencional** em páginas pessoais (perfil, ajustes, missões, spin, status).

Achados da medição:
- **CLS 0,10 em /eventos (mobile)**: o rodapé subia dentro da tela antes do conteúdo chegar.
- **/loja e item no desktop com ~2,5 MB**: PNGs originais sem redimensionar (um de 1,3 MB em
  `i.ibb.co`, três de 130–270 KB no Storage). Ver Propostas (transformação de imagem).
- **Contraste**: rótulos da barra inferior (4,05:1 sobre o coral) e subtítulo da marca.
- **/ajustes**: `aria-pressed` num `<span>` (atributo não permitido) e selo de contraste com
  contraste baixo.
- Console: sem erros próprios do site nas páginas públicas (só GIFs externos que não resolvem
  no ambiente de teste).
- Rolagem horizontal: **nenhuma** em 360/768/1440 nas 12 rotas.

## 1b. Medição DEPOIS (produção, 08/12/2026, `main` 0414f41, mesmo Lighthouse e mesmas rotas)

| Página | Disp. | Perf | A11y | BP | SEO | LCP | CLS | TBT | FCP | TTFB | Peso |
|---|---|---|---|---|---|---|---|---|---|---|---|
| /loja | mobile | 98–99† | **100** | 100 | 100 | 2.1 s | 0.001 | 104 ms | 1.4 s | 166–388 ms† | 492 KiB |
| /loja | desktop | 100 | **100** | 100 | 100 | 0.7 s | 0 | 0 ms | 0.4 s | 206 ms | 2579 KiB |
| /loja/024-katon-ryu | mobile | 99 | 96‡ | 96 | 100 | 1.7 s | 0 | 82 ms | 1.6 s | 653 ms | 2497 KiB |
| /eventos | mobile | **99** | **100** | 100 | 100 | 1.7 s | **0.001** | 74 ms | 1.6 s | 244 ms | 448 KiB |
| /missoes | mobile | 99 | **100** | 100 | 92* | 1.6 s | 0 | 14 ms | 1.4 s | 645 ms | 425 KiB |
| /mural | mobile | 99 | **100** | 100 | 100 | 1.7 s | 0 | 40 ms | 1.4 s | 783 ms | 434 KiB |
| /spin | mobile | 98 | **100** | 100 | 92* | 1.9 s | 0 | 92 ms | 1.7 s | 159 ms | 462 KiB |
| /combate | mobile | 99 | **100** | 100 | 100 | 1.7 s | 0 | 13 ms | 1.6 s | 194 ms | 430 KiB |
| /ajustes | mobile | 99 | **100** | 100 | 92* | 1.7 s | 0.001 | 76 ms | 1.4 s | 338 ms | 405 KiB |
| /perfil | mobile | 99 | **100** | 100 | 92* | 1.7 s | 0.001 | 16 ms | 1.6 s | 209 ms | 425 KiB |
| /ajuda | mobile | 99 | **100** | 100 | 100 | 1.7 s | 0.001 | 18 ms | 1.4 s | 345 ms | 409 KiB |
| /status | mobile | 99 | **100** | 100 | 92* | 1.6 s | 0.001 | 16 ms | 1.4 s | 186 ms | 401 KiB |
| /privacidade | mobile | 99 | **100** | 100 | 100 | 1.6 s | 0 | 16 ms | 1.4 s | 195 ms | 392 KiB |
| /termos | mobile | 99 | **100** | 100 | 100 | 1.7 s | 0.001 | 16 ms | 1.4 s | 310 ms | 392 KiB |

Resumo ANTES → DEPOIS:
- **Acessibilidade**: 96 → **100** em todas as páginas (90 → 100 em /ajustes), menos a do item.
- **CLS de /eventos**: 0,101 → 0,001 (V8 resolvido).
- **SEO 66 → 92** nas páginas pessoais: continuam `noindex` de propósito; o resto do SEO passou.
- Performance igual (98–100). O peso de /loja desktop e da página do item continua ~2,5 MB:
  são as imagens grandes que dependem da proposta de transformação de imagem.
- TTFB varia entre execuções (160–780 ms): é o Worker do plano Free, não o código.

† A 1ª execução em /loja pegou o Worker frio (TTFB 1,57 s, Perf 93); as duas seguintes deram 98 e 99.
‡ Único item de A11y restante: o rótulo "Falhando" (GIF de técnica que não carrega) tinha
contraste de 4,2:1. Corrigido depois desta medição em `item-wiki.css` (texto ~6:1).

## 2. Inconsistências visuais

| # | Onde | Gravidade | Achado | Feito | Prova |
|---|---|---|---|---|---|
| V1 | Fonte Ninja Naruto, site todo | alto | Espaço da fonte tem 0,19em (390/2048): "ADICIONARNOTA", "USARCÓDIGO", "CUPONS E" quase grudado | `@font-face "SW3 Espaco"` com `unicode-range: U+0020, U+00A0` apontando para fontes do sistema, antes da Ninja Naruto em `--display` (`globals.css`). A licença da fonte **proíbe modificá-la** ("This software may not be modified"), então o arquivo não foi alterado | captura do modal antes/depois |
| V2 | Modal "Adicionar nota" + 6 outros formulários (técnicas, evento, recompensa, Arkham, Carteirinha, Garganta staff) | alto | Classes `.tform`, `.row2`, `.presets` existiam só no protótipo `loja-sw3.html` e nunca foram portadas: cores grudadas ("Verde●Azul●Roxo"), espaçamento irregular | Formulário padrão em `globals.css`: rótulo acima (6px), 16px entre campos, opções com bolinha + 8px + rótulo, 10px entre opções, 44px de alvo, selecionado com anel | idem |
| V3 | Modal sobre "Informações" (celular) | médio | No celular o blur do fundo foi desligado (desempenho) e o scrim de 48% deixava o título de trás nítido, parecendo parte do modal | Scrim 72% no celular, sem custo de GPU | captura 360px |
| V4 | Botão "Adicionar nota" a 360px | baixo | Quebrava em 2 linhas | Ação principal `flex: 1.5` + `nowrap` | captura |
| V5 | Spin de Clãs | baixo | Nomes longos sem controle de quebra | `line-height 1.1`, `text-wrap: balance`, quebra em até 2 linhas dentro dos 76px | código |
| V6 | Mercado Negro, barra do topo | — | Conferido de 320 a 1280px: **não corta nem sobrepõe** no código atual | Só ajustes: botões em monoespaçada (estética da Garganta) e "PADRAO" → "PADRÃO" | capturas 320/360/768/1280 |
| V7 | Rodapé riscado | — | **Intencional**: dentro da Garganta as saídas ficam "trancadas" (cabeçalho e rodapé). Opacidade 0,32 deixava ilegível | Opacidade 0,6, mantido riscado e sem clique. **Pendência P1** | código |
| V8 | /eventos | médio | CLS 0,10 (rodapé) | `main` com altura mínima da tela | CLS 0,001 em produção (seção 1b) |

### Spin de Clãs — conferência da mecânica (código, sem login)
- Célula = 76px com `border-box`; fita parada em `(PASSOS−1)·76px`; mira em `top: 76px`: a célula
  de índice `PASSOS` (o resultado) fica **exatamente** sob o marcador. ✔
- O resultado mostrado é o **mesmo** devolvido pelo servidor (`girar_cla`, sorteio no banco com
  chave de idempotência), salvo antes da animação. ✔
- Freada `cubic-bezier(0.12, 0.75, 0.16, 1)` por 4,2 s, sem salto no fim. ✔ Há um pequeno
  "pulo" no **início** da freada (troca do laço contínuo para a transição), não no fim.
- `prefers-reduced-motion`: pula direto ao resultado. ✔

## 3. Erros de funcionamento

| # | Onde | Gravidade | Achado | Feito |
|---|---|---|---|---|
| F1 | `lib/supabase/bootstrap.ts` | alto | "Vendas de hoje" da staff começava às 21h da véspera (Worker em UTC + `setHours`) | `inicioDoDiaBrasilia()` em `lib/format.ts` (testado: 22h de 07/12 BRT → dia 07) |
| F2 | Editores de evento, lootbox, item da Garganta, prazo de missão | médio | Datas no fuso do navegador: staff fora de Brasília salvaria horários deslocados | `lib/campo-data.ts` único (Brasília fixo). Cupons ficou de fora: arquivo com edição não commitada de outra pessoa (**P4**) |
| F3 | Garganta: comprar | médio | Trava só por estado: dois toques no mesmo frame passavam | Trava síncrona por `ref` |
| F4 | Garganta: ocultar/arquivar/restaurar (staff) | médio | Erro de rede deixava os botões travados para sempre | `try/finally` + aviso |
| F5 | Painel do jogador: "Remover" linha do extrato | médio | Sem trava de clique duplo | `ref` + `disabled` |
| F6 | /admin/itens: visibilidade | baixo | Checkbox clicável durante a chamada | Desabilita por item enquanto salva |
| F7 | Áudio da Garganta / equipe na carteirinha | baixo | Falha de download virava erro não tratado no console | `.catch` (som é opcional) e nova tentativa depois |

## 4. Segurança

| # | Gravidade | Achado | Status |
|---|---|---|---|
| S1 | — | Busca de `service_role`, `sb_secret_`, JWTs, webhooks do Discord e `.env` no **histórico inteiro do git** | **Nada encontrado** (só exemplos vazios em `.env.example`) |
| S2 | médio | `CardGolpe` injetava HTML raspado sem filtro (hoje inofensivo: 614 blocos só com `p/strong/em/code/h4/li/ul/u/pre`) | Filtro por lista permitida (`lib/html-seguro.ts`), testado com `script`, `img onerror`, `href=javascript:`, `on*` |
| S3 | alto | `avaliar_missao(bigint,boolean,text)` e `combate_encerrar(bigint,uuid[])` antigas seguem vivas por sobrecarga (checam staff, mas pulam regras novas) | SQL **0052** escrito, **não aplicado** (DROP → precisa da sua permissão) |
| S4 | alto (verificar) | Tabelas do bot `player_status`, `player_vars`, `leth_shop_stock`, `leth_shop_log` não têm RLS em nenhuma migration do site | **Verificar no banco** (consulta abaixo). Se não tiverem RLS, qualquer pessoa com a chave anon lê/escreve saldo |
| S5 | médio | RPCs sem idempotência: `garganta_comprar`, `ajustar_ryo`, `inventario_ajustar`, `staff_ajustar_xp`, `staff_spin_dar_extra`; `comprar_item` aceita `p_chave` nulo | Proposta (mudar assinatura de RPC muda o contrato com o bot) |
| S6 | baixo | `concluir_missao_codigo`: código de 5 dígitos, 5 tentativas e troca o código, sem limite por tempo | Proposta |
| S7 | baixo | Bucket `boss-midia` público ainda tem política SELECT (permite listar arquivos) | Proposta (remoção de política = sua permissão) |
| S8 | — | Todas as 47 tabelas do site têm RLS; nenhuma função SECURITY DEFINER sem `search_path`; toda RPC de staff confere o cargo dentro da função | OK |

Consulta somente leitura para S4:
```sql
select c.relname, c.relrowsecurity as rls,
       has_table_privilege('anon', c.oid, 'select') as anon_le,
       has_table_privilege('anon', c.oid, 'update') as anon_altera
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('player_status','player_vars','leth_shop_stock','leth_shop_log');
```

## 5. Banco (Supabase) — SQL proposto, NADA executado

- `supabase/migrations/20261207000051_indices_chaves_estrangeiras.sql` (aditivo): 7 índices em
  FKs `on delete set null` e no histórico de lootboxes do jogador.
- `supabase/migrations/20261207000052_remover_rpcs_antigas.sql` (**destrutivo**: DROP FUNCTION).
- Já estava bom: RLS com `(select auth.uid())` em quase tudo (sobram `config: dono altera` e a view
  `combate_passivas_publicas`), Realtime só em combate e Garganta, idempotência em compra/spin/
  lootbox/entrega em lote.
- Região do Supabase: **não verificada** (precisa de acesso ao painel/API de gestão).

## 6. Removido / unificado
- Removidos: alias `SheetNovaNota` e `valorRank` (zero importadores, conferido com grep).
- Mantidos de propósito: `/admin/spin` e `/admin/cupons` (redirecionam para Moderação),
  `entregarMissaoAction` (fluxo de "relato" sem tela hoje, **P3**),
  `listarItensGargantaRecompensaAction` (recente, parece preparada para os editores de prêmio).
- Unificados: conversão de data dos editores (`lib/campo-data.ts`), meia-noite de Brasília.

## 7. Pendências que precisam de decisão sua
- **P1** Rodapé/cabeçalho trancados dentro da Garganta: manter sem clique (atual) ou deixar
  clicável? O prompt pede "legíveis e clicáveis", mas isso quebra o "preso no abismo".
- **P2** Aplicar o SQL 0051 (índices)? Aplicar o 0052 (DROP das RPCs antigas)? Confirme antes se
  o bot Iro chama as versões antigas.
- **P3** "Enviar relato" da missão: a action existe mas nenhuma tela usa (hoje a conclusão é por
  código). Remover ou religar?
- **P4** `admin/moderacao/cupons` tem edição não commitada (20:04) que não é minha. Quando ela
  entrar, trocar as datas para `lib/campo-data.ts`.
- **P5** Outra IA está removendo a criatura que varia no fundo do banner e as gotas de tinta da
  Garganta (`LojaNegraView.tsx`, não commitado). Regra 1 do prompt: confirme se foi pedido.
- **P6** Imagens grandes dos itens: ligar redimensionamento (Cloudflare Images ou transformação
  do Supabase, pago) e parar de usar `i.ibb.co`.

## 8. Propostas maiores (não implementadas)
| Proposta | Esforço |
|---|---|
| Migrar ~950 cores soltas e ~200 `:hover` sem `@media (hover: hover)` para tokens/consulta de hover | 3–5 dias, por página, com capturas |
| Unificar 9 implementações de modal no `BottomSheet` (ModalGiro, Pergaminho, Garganta, Lootbox…) | 2–3 dias |
| Unificar sons (`garganta-audio` + `lootbox/som`) num `tocar('nome')` com um AudioContext | 1 dia |
| Idempotência nas RPCs da staff e da Garganta (S5) | 1 dia + teste com o bot |
| Cache na borda do catálogo/clãs/frases com invalidação ao editar | 2 dias, muda arquitetura |
| PWA com Service Worker (só assets versionados + página offline) | 1 dia |
| `window.confirm` (21 usos) → confirmação própria (alguns WebViews bloqueiam `confirm`) | 1 dia |
| Botão voltar do Android fechando modal/lootbox (History API) | 0,5 dia |

## 9. Plataformas
| Ambiente | Como | Resultado |
|---|---|---|
| Chromium 159 (Linux) 360/768/1440 | real (headless) | sem rolagem horizontal, axe limpo exceto contraste dos GIFs "falhando" no item |
| Firefox (Linux) 360/1440 | real (headless) | idem |
| Mobile 360 com toque | emulado (Chromium) | ok |
| WebKit / Safari iOS | **não testado** (faltam bibliotecas do sistema: `libevent`, `gstreamer-plugins-bad`, precisa de `sudo`) | — |
| Navegador interno do Discord, Samsung Internet, Opera | **não testado** (sem aparelho) | — |
