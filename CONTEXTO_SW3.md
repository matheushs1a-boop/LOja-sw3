# Contexto do Projeto — Loja SW3 (Shinobi World 3: Ninja Trinity)

> Fonte de contexto atualizada do projeto. Quando houver conflito entre documentos e banco, valem `supabase/migrations/*.sql` e `docs/iro-contexto-site-loja.md` (contrato com o bot Iro).

## 1. O que é
Site de **loja, ficha ninja, missões e mural** para o **SW3 (Shinobi World 3: Ninja Trinity)**, um RPG de tema ninja jogado em um **servidor de Discord**.
Os jogadores ganham e gastam **S Ryō**, a moeda fictícia do RPG. **Não existe pagamento com dinheiro real.** Projeto independente de fãs, sem vínculo oficial com marcas registradas.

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
| 2026-12-14 | Itens de Ryo sem imagem ganham thumb desenhada (objeto + detalhe + cor da categoria) | Visual igual ao da loja de S-Ryo sem depender de arte manual | `src/components/ArteItemRyo.tsx` |
