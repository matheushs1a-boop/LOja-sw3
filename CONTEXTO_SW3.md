# Contexto do Projeto — Loja SW3 (Shinobi World 3)

> Leia este arquivo inteiro antes de escrever qualquer código.

## 1. O que é
Site de **loja** para o **SW3 (Shinobi World 3)**, um RPG de tema ninja jogado num **servidor de Discord**.
Os jogadores compram itens com **Ryō**, a moeda fictícia do RPG. **Não existe pagamento com dinheiro real.**

## 2. Equipe e papéis
| Quem | Papel |
|---|---|
| **Matheus** | Dono do projeto, decide tudo |
| **Claude** | Coordenador: arquitetura, banco de dados, segurança e revisão final |
| **Codex** | Backend: rotas, painel de admin e integração com o bot do Discord |
| **Antigravity (Gemini)** | Frontend: identidade visual, telas e animações |

**Regras de trabalho:**
- Cada IA trabalha em **sua própria branch** (`feat/codex-...` ou `feat/antigravity-...`). Nada vai direto para a `main`.
- **Não mude o schema do banco** (tabelas, colunas, funções SQL) sem que o Claude aprove.
- Se algo neste documento parecer errado ou faltar, **pergunte ao Matheus** em vez de inventar.

## 3. Stack (obrigatória)
- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**
- **Supabase**: Postgres, Auth (login com **Discord OAuth**), Storage (imagens dos itens) e RLS ligado em **todas** as tabelas
- **Vercel** para hospedagem
- O bot do Discord usa o **mesmo banco Supabase**, com a service key, **somente no servidor**

## 4. Funcionalidades
1. **Loja**: vitrine com filtros por **categoria** (armas, pergaminhos, jutsus...) e por **raridade**, mais a página de cada item.
2. **Perfil do ninja**: saldo de Ryō, inventário e histórico de compras.
3. **Eventos e promoções**: itens por tempo limitado, cupons e descontos.
4. **Mural**: lugar para anunciar itens e publicar avisos. *(Quem pode postar ainda não foi definido.)*
5. **Painel de admin**: CRUD de itens, preços, estoque, categorias e eventos; dar ou tirar Ryō; moderar o mural.
6. **Notas por player**: os ADMs deixam notas no perfil de um jogador, cada uma com status:
   `pendente` → `feito` → `gerado`. A nota mostra **quem** mudou o status e **quando**, para que outro ADM não repita a tarefa.
7. **Log de auditoria**: toda ação da staff fica registrada (quem fez, o quê, quando, valor anterior e valor novo).

## 5. Tabelas do banco (rascunho, feito pelo Claude)
`profiles` (discord_id, nome_ninja, ryo, cargo), `categories`, `items` (preço, raridade, estoque, imagem, ativo),
`inventory`, `purchases`, `ryo_transactions` (registro de toda entrada e saída de Ryō),
`events`, `coupons`, `player_notes` (status, autor, resolvido_por), `mural_posts`, `audit_log`.

Cargos: `jogador`, `admin`, `dono`.

## 6. Regras de segurança (não negociáveis)
- **A compra acontece numa única função SQL (RPC) transacional.** Ela confere o saldo, cobra o Ryō, baixa o estoque, coloca o item no inventário e grava o histórico, tudo de uma vez.
  O frontend **apenas chama essa função**: ele nunca envia o preço e nunca altera o saldo.
- O saldo de Ryō **só muda** por meio dessa função ou de ações de admin, e as duas gravam em `ryo_transactions`.
- A **service key** do Supabase nunca vai para o navegador nem para o repositório. Use `.env` e guarde o `.env` fora do git.
- Toda rota de admin confere o cargo **no servidor**. Esconder um botão na tela não é proteção.

## 7. Identidade visual
- Tema **shinobi**: pergaminhos, tinta, aldeias e cores escuras com destaques em laranja e vermelho. A raridade aparece pela cor (comum, raro, épico, lendário).
- **Proibido usar logos, imagens ou personagens oficiais de Naruto** (marca registrada). Toda a arte deve ser própria ou genérica do universo ninja.
- Todo o texto do site fica em **português do Brasil**.
- O site precisa ser **responsivo**, porque muitos jogadores acessam pelo celular.

## 8. Pendências (ainda não decidido)
- Notas: o que significa "feito" e "gerado" (item entregue no RP? ficha criada?) e se a nota terá um campo de tipo.
- Mural: só a staff posta, ou os jogadores também? Se os jogadores postarem, haverá aprovação e denúncia.
