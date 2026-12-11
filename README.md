# Loja SW3 · Shinobi World 3

Site da loja do RPG Shinobi World 3: loja com S Ryō e S Token, Cartão do Player,
cargos e fichas do Discord, mural, eventos, missões, painel da staff e Combate.

- **Framework:** Next.js 16 (App Router) + React 19.
- **Hospedagem:** Cloudflare Workers com static assets, pelo adaptador
  [OpenNext](https://opennext.js.org/cloudflare) (`@opennextjs/cloudflare`).
- **Banco e login:** Supabase `irobrain`, o mesmo banco do bot Iro. O bot é a
  fonte da verdade do saldo e do inventário. O login é com o Discord (OAuth2).

O passo a passo completo de publicação, com migrations e configuração do
Supabase, está no [`DEPLOY.md`](DEPLOY.md).

## Rodar no seu computador

Precisa do **Node 22.12** ou mais novo (o `wrangler` exige).

```bash
npm install
cp .env.example .env.local   # preencha os valores (nunca faça commit deste arquivo)
npm run dev                  # http://localhost:3000, modo de desenvolvimento
```

Para testar como na Cloudflare (o mesmo pacote que vai para produção):

```bash
cp .env.local .dev.vars      # o wrangler lê os segredos locais daqui
npm run preview              # gera o pacote e abre com o wrangler dev
```

`.env.local` e `.dev.vars` estão no `.gitignore`.

## Variáveis

Só os nomes. Os valores ficam no painel da Cloudflare e nos arquivos locais acima.

| Nome | Tipo | Onde é usada |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | pública | navegador e servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | pública (chave `anon`, protegida pela RLS) | navegador e servidor |
| `NEXT_PUBLIC_APP_URL` | pública | links absolutos |
| `APP_ORIGIN` | pública | origem do site (login e proteção contra CSRF) |
| `SUPABASE_SERVICE_ROLE_KEY` | **segredo** | só no servidor |
| `DISCORD_CLIENT_ID` | pública | login com Discord |
| `DISCORD_CLIENT_SECRET` | **segredo** | login com Discord |
| `DISCORD_GUILD_ID` | pública | leitura dos cargos do servidor do RPG |
| `DISCORD_REDIRECT_URI` | opcional | padrão: `APP_ORIGIN` + `/auth/discord/callback` |
| `SESSION_SECRET` | **segredo** | cifra o cookie de sessão (32 bytes ou mais) |
| `BOT_API_SECRET` | **segredo** | rota `/api/bot`, usada pelo bot Iro |
| `DISCORD_STAFF_WEBHOOK_URL` | **segredo** (opcional) | avisos para o canal da staff |

As variáveis `NEXT_PUBLIC_*` entram no pacote do navegador na hora do build.
Por isso precisam estar também em **Settings → Build → Variables**.

## Publicar

**Antes de todo deploy:** `npm run test:consumo` precisa passar. É o orçamento de consumo do
Supabase: ele falha se voltar algum padrão do alarme de dezembro de 2026 (4,31 de 5 GB de egress).
São eles: recarga automática, atualização com menos de 60 s ou com a aba oculta, `select("*")` novo
e o cabeçalho de login do proxy aceito do navegador.
**24 h depois de cada deploy:** olhe o egress em Supabase → Organization → Usage. Acima de 100 MB
por dia, investigue no mesmo dia; acima de 150 MB por dia, volte a versão (veja abaixo).
Relatório só de leitura: `node scripts/relatorio-consumo.mjs`.

- Push na `main`: a Cloudflare (Workers Builds) faz o build e publica em produção.
- Push em outro branch: gera uma **versão de preview** (`npx wrangler versions upload`)
  com link próprio, sem mexer na produção. Teste ali antes de levar para a `main`.

Comandos configurados no painel:

| Campo | Valor |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler versions upload` |

## Voltar para a versão anterior (rollback)

1. **Pelo painel (mais rápido):** Workers & Pages → `loja-sw3` → **Deployments**.
   Na versão que funcionava, clique em **⋯ → Rollback**. Volta na hora, sem novo build.
2. **Pela linha de comando:** `npx wrangler rollback` volta para a versão anterior.
   `npx wrangler deployments list` mostra as versões.
3. **Pelo Git:** cada ponto seguro tem uma tag `save-*` (ex.: `save-2026-12-06`).
   Para publicar uma tag de novo: `git push origin save-2026-12-06:main --force-with-lease`
   (confira antes: isso descarta da `main` o que veio depois da tag).

As migrations do banco não voltam sozinhas: elas são aditivas e não apagam dados.

## Ver erros em produção

```bash
npx wrangler tail loja-sw3     # logs ao vivo do Worker
```

Os logs também ficam em Workers & Pages → `loja-sw3` → **Logs** (observability ligada no
`wrangler.jsonc`). O site não grava tokens nem chaves nos logs.
