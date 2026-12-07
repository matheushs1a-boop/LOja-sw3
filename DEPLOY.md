# Como colocar a Loja SW3 no ar (Cloudflare + Supabase)

Guia passo a passo para quem nunca publicou um site. Siga na ordem.

**Como o site funciona:**
- O site é um app **Next.js 16**. Ele roda na **Cloudflare Workers** (com o adaptador OpenNext) porque precisa de servidor para o login com Discord, as compras e a rota `/api/bot`.
- Os dados ficam no **Supabase `irobrain`**, o mesmo banco do bot Iro. O bot é quem manda no saldo, no inventário, no preço e no estoque.
- Cada `git push` na branch **`main`** publica o site sozinho. Você não precisa rodar nada no seu PC para publicar.

> O endereço gratuito da Cloudflare Workers termina em **`.workers.dev`** (ex.: `https://loja-sw3.SEU-USUARIO.workers.dev`). Nos passos abaixo ele aparece como **`SEU-LINK`**. O `.pages.dev` é só do Cloudflare Pages, que não roda este tipo de site.

---

## 1. Enviar o código para o GitHub

O projeto já está ligado ao repositório `LOja-sw3` no GitHub (`git remote -v` mostra o endereço).

1. Confira se nada secreto vai junto. O `.gitignore` já bloqueia `.env`, `.env.local`, `.dev.vars`, `node_modules`, `.next`, `.open-next` e `.wrangler`.
2. Envie sua branch de trabalho para o GitHub. Exemplo para a branch atual `feat/staff-crud`:
   ```bash
   git add -A
   git commit -m "Atualiza painel da staff e fluxos da loja"
   git push -u origin feat/staff-crud
   ```
3. No GitHub, abra um **Pull Request** da branch enviada para `main` e faça o merge. O push em `main` publica o site.

As imagens enviadas pelo editor da Staff vão para o bucket público `item-midia` no Supabase Storage. O upload não grava imagens no repositório GitHub. Para usar esse editor, aplique a migration `20261128000005_pagina_do_item.sql` e mantenha o bucket e as políticas de Storage habilitados.

**Se um dia precisar criar o repositório do zero:** no GitHub clique em **New repository**, dê um nome (ex.: `loja-sw3`), deixe **Private** e crie sem README. Depois, na pasta do projeto, rode:
```bash
git init
git add -A
git commit -m "Primeira versão"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/loja-sw3.git
git push -u origin main
```

---

## 2. Preparar o banco (Supabase → SQL Editor)

No banco `irobrain`, confira quais migrations já foram aplicadas e execute as pendentes em ordem até a **0044**. Em 07/12/2026 estavam aplicadas no `irobrain` até a 0043; a 0044 é a próxima.

1. **Faça um backup antes:** Supabase → **Database → Backups**, ou peça para eu rodar um `pg_dump`.
2. Abra **SQL Editor → New query**.
3. Para cada arquivo abaixo, **nesta ordem**: abra o arquivo no seu computador, copie **todo** o conteúdo, cole no editor e clique em **Run**. Só passe para o próximo se aparecer `Success`.

   | Ordem | Arquivo em `supabase/migrations/` | O que faz |
   |---|---|---|
   | 1 | `20261129000013_combate_pacote.sql` | Combate completo: passivas visíveis/ocultas, ordem de turnos, Boss, desfazer, ficha 100 HP / 100 Chakra / 0 Escudo |
   | 2 | `20261129000014_giros.sql` | Giros de Kekkei Genkai e afins |
   | 3 | `20261202000015_garganta.sql` | Mercado Negro (Garganta), sem itens de exemplo |
   | 4 | `20261202000016_loja_tempo_real.sql` | Avisos em tempo real quando a loja muda |
   | 5 | `20261202000017_importar_item_novo.sql` | Itens novos do bot entram no site sozinhos |
   | 6 | `20261206000018_cadastro_inicial.sql` | Cadastro do ninja no primeiro acesso (jogador escolhe o nome) |
   | 7 | `20261206000019_estilo_de_luta.sql` | Renomeia a categoria "Taijutsu" para "Estilo de Luta", como no bot |
   | 8 | `20261206000020_quadro_missoes_publico.sql` | Visitantes veem as missões ativas na loja (só leitura) |
   | 9 | `20261206000021_discord_roles_sistema.sql` | Integração de cargos do Discord |
   | 10 | `20261206000022_moeda_compra.sql` | Atualiza `comprar_item` para calcular e cobrar o total em S Token quando essa moeda é selecionada |
   | 11 | `20261206000023_nome_no_cartao.sql` | Guarda o apelido do servidor e o nome do Discord para o nome no Cartão do Player |
   | 12 | `20261206000024_rls_desempenho.sql` | Deixa duas regras de acesso (RLS) mais rápidas, sem mudar o que cada pessoa pode ver |
   | 13 | `20261206000025_mural_staff.sql` | Gestão de mural pela Staff |
   | 14 | `20261206000026_gestao_staff.sql` | Ferramentas adicionais de gestão da Staff |
   | 15 | `20261206000027_staff_crud_completo.sql` | CRUD de conteúdo e jogadores |
   | 16 | `20261206000028_otimizacao_perf.sql` | Otimizações de desempenho |
   | 17 | `20261206000029_missoes_novas.sql` | Novas missões |
   | 18 | `20261206000030_missao_codigo_recompensas.sql` | Recompensas em XP, S Ryō ou S Token e conclusão por código da Staff |
   | 19 | `20261206000031_avatares_perfil.sql` | Foto de perfil enviada pelo jogador |
   | 20 | `20261206000032_cargo_staff_site.sql` | Cargo **staff** (MOD do Discord): edita itens, eventos, mural e fichas e dá recompensas, sem acesso ao painel `/admin`. **Aplique antes de publicar o código**, senão a sincronização de quem tem MOD falha |
   | 21 | `20261206000033_xp_nivel.sql` | XP e nível do bot no site: nível calculado pelo `xp` (regra do bot), ajuste de XP/nível pela staff no painel do jogador e recompensa de missão em XP acertando também o `nivel`. HP/Chakra continuam pelo `!rs` |
   | 22 | `20261206000035_missao_recompensas_extras.sql` | Missões com várias recompensas (S Ryō, S Token, XP e itens do catálogo) entregues juntas na conclusão por código. Aplicar depois da 0033 (e da 0034, se for usada) |
   | 23 | `20261206000036_eventos_autor_capa.sql` | Eventos guardam quem criou e a staff pode enviar a capa do evento (pasta `eventos/` no Storage) |
   | 24 | `20261206000037_timer_individual_missoes.sql` | Timers individuais de missão (era a segunda `0028`; renomeada para não repetir versão) |
   | 25 | `20261206000038_mod_staff_limitado.sql` | Desfaz o "Mod = ADM" da 0034: `is_staff()` volta a ser só ADM/DONO. O Mod edita o site pelo Modo Staff (`is_moderador()`), sem o painel `/admin` |
   | 26 | `20261206000039_visualizador_cargo_mod.sql` | Visualização dos cargos do Mod no site |
   | 27 | `20261206000040_reparar_esquema_tecnicas.sql` | Repara o esquema das técnicas dos estilos |
   | 28 | `20261206000041_ajustes_capacidades_jogador.sql` | Ajustes de capacidades da loja por jogador |
   | 29 | `20261206000042_doguinho_staff_dono.sql` | Permissões de DONO para a conta Doguinho da Staff |
   | 30 | `20261206000043_staff_edicao_completa_ficha.sql` | Edição completa da ficha pelo Modo Staff (`staff_overrides` + `staff_salvar_ficha_completa`) |
   | 31 | `20261207000044_garganta_extrato_moeda.sql` | Compra da Garganta em S Token passa a aparecer como S Token no extrato |

4. (Opcional) Rode o `supabase/seed.sql`. Ele só garante que as 8 categorias reais do bot existam e não cria jogador, item, compra, evento nem anúncio.

> **Banco novo:** aplique todas as migrations em ordem. A `0012` exige as tabelas do bot Iro.

As migrations já cobrem tudo o que o site usa:
- perfis e fichas (HP, Chakra, Escudo)
- categorias, raridades e itens
- inventário, compras e o extrato de Ryō (`ryo_transacoes` + `leth_shop_log` do bot)
- eventos com desconto e cupons
- mural e notas da staff (pendente/feito)
- missões, recompensas em XP/S Ryō/S Token e conclusão por código da Staff (após aplicar a migration 0030)
- combates, participantes, passivas e eventos de turno
- RLS em todas as tabelas, a função `is_staff()` e as RPCs `security definer` para comprar, pagar recompensa e ajustar Ryō

O navegador nunca altera saldo direto.

---

## 3. Login com Discord (Discord Developer Portal)

Os botões "Entrar" usam o login próprio do site com o Discord (`/auth/discord`), que também lê os seus cargos no servidor do RPG.

1. Abra <https://discord.com/developers/applications>, escolha o app da loja e vá em **OAuth2**.
2. Copie o **Client ID** e o **Client Secret**. Eles entram como `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET` no passo 4.
3. Em **Redirects**, adicione:
   - `SEU-LINK/auth/discord/callback` (produção)
   - `http://localhost:3000/auth/discord/callback` (para testar no seu PC)
   - o link de cada preview que você for testar, com o mesmo `/auth/discord/callback` no fim
4. O ID do servidor do RPG (botão direito no servidor → **Copiar ID**, com o modo desenvolvedor ligado) entra como `DISCORD_GUILD_ID`.

**Supabase → Authentication → URL Configuration** (usado pelo login antigo, `/auth/login`, que continua no código):
- **Site URL:** `SEU-LINK`
- **Redirect URLs:** `SEU-LINK/auth/callback` e `http://localhost:3000/auth/callback`

Você só vai saber o `SEU-LINK` depois do primeiro deploy (passo 4). Volte aqui e preencha quando tiver o endereço.

---

## 4. Publicar na Cloudflare (Workers & Pages)

1. Crie uma conta em <https://dash.cloudflare.com> e abra **Workers & Pages → Create → Import a repository**.
2. Conecte o GitHub e escolha o repositório da loja.
3. Preencha a configuração do build:

   | Campo | Valor |
   |---|---|
   | Project name | `loja-sw3` (precisa ser igual ao `name` do `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `npm run build` (gera o pacote da Cloudflare; `npx opennextjs-cloudflare build` também funciona) |
   | Deploy command | `npx wrangler deploy` |
   | Non-production branch deploy command | `npx wrangler versions upload` |
   | Root directory | `/` (deixe vazio) |

4. Abra **Settings → Build → Variables** (usadas na hora de montar o site) e cadastre:

   | Nome | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → API → chave `anon` / publishable |
   | `NEXT_PUBLIC_APP_URL` | `SEU-LINK` |
   | `NODE_VERSION` | `22` |

5. Abra **Settings → Variables and Secrets** (usadas com o site já no ar) e cadastre:

   | Nome | Tipo | Valor |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Text | o mesmo do passo 4 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Text | o mesmo do passo 4 |
   | `APP_ORIGIN` | Text | `SEU-LINK`, sem barra no fim |
   | `NEXT_PUBLIC_APP_URL` | Text | `SEU-LINK` |
   | `SUPABASE_SERVICE_ROLE_KEY` | **Secret** | Supabase → API → `service_role` |
   | `DISCORD_CLIENT_ID` | Text | Discord Developer Portal → OAuth2 |
   | `DISCORD_CLIENT_SECRET` | **Secret** | Discord Developer Portal → OAuth2 |
   | `DISCORD_GUILD_ID` | Text | ID do servidor do RPG |
   | `SESSION_SECRET` | **Secret** | texto aleatório com 32 caracteres ou mais (ex.: `openssl rand -base64 48`) |
   | `BOT_API_SECRET` | **Secret** | o mesmo segredo configurado no bot Iro |
   | `DISCORD_STAFF_WEBHOOK_URL` | **Secret** (opcional) | webhook do canal da staff |

   A `service_role` só fica aqui, como segredo. Ela nunca aparece no código do site.

6. Clique em **Save and Deploy**. O endereço `SEU-LINK` aparece na tela do projeto quando o deploy terminar.
7. Volte ao passo 3 (URL Configuration) e confira se `APP_ORIGIN` e `NEXT_PUBLIC_APP_URL` estão com o link certo. Se mudar alguma variável, use **Deployments → Retry deployment** para publicar de novo.

**Limites da Cloudflare** (documentação oficial, conferida em 06/12/2026):

| | Workers Free | Workers Paid (US$ 5/mês) |
|---|---|---|
| CPU por acesso | 10 ms | 30 s (padrão), até 5 min |
| Acessos por dia | 100.000 | sem limite |
| Tamanho do Worker | 64 MiB descompactado (o site usa ~12,6 MiB) | 64 MiB |
| Memória | 128 MB | 128 MB |

O erro **1102** ("Worker exceeded resource limits") aparece quando um acesso passa do limite de CPU ou de memória. No plano Free, os 10 ms de CPU são pouco para montar uma página Next.js, então o erro aparece de vez em quando. O Workers Paid resolve. Não existe limite de tamanho compactado.

**Domínio próprio (opcional):** em **Settings → Domains & Routes → Add → Custom domain**. Depois troque `SEU-LINK` pelo domínio novo nas variáveis e no Supabase.

---

## 5. Virar o primeiro admin

1. Abra `SEU-LINK`, clique em **Entrar com Discord** e faça o login. A sua conta e o seu perfil são criados sozinhos.
2. Descubra o seu ID do Discord: no Discord, vá em **Configurações → Avançado → Modo desenvolvedor**, depois clique com o botão direito no seu nome → **Copiar ID do usuário**.
3. No Supabase → **SQL Editor**, rode trocando o número pelo seu ID:
   ```sql
   update public.profiles set cargo = 'dono' where discord_id = '123456789012345678';
   ```
   Os cargos são `jogador` (padrão), `admin` (staff) e `dono` (pode promover outros).
4. Atualize o site. A aba **Staff** aparece no menu. Para alterar o cargo de um jogador, abra **Staff → Jogadores**, selecione a pessoa e use a opção de cargo. A ação só fica disponível para quem tem permissão de dono.

---

## 6. Testar antes de avisar os jogadores

- [ ] **Criar conta:** numa janela anônima, abra **Meu ninja** → **Criar cadastro com Discord**. No primeiro acesso aparece "Complete seu cadastro": escolha o nome do ninja. A ficha começa sem elementos e com 0 missões, e o saldo vem do bot.
- [ ] **Loja vazia ou cheia:** `/loja` lista os itens importados do bot. Sem itens, aparece "Nenhum item na loja ainda".
- [ ] **Comprar item:** com a staff, dê S Ryō ao jogador de teste em **Staff → Jogadores → Dar S Ryō**. Depois compre um item com ele. Confira que o saldo caiu, que o item entrou no inventário, que a compra aparece no extrato e que a staff recebeu a nota de entrega. No Discord, `!rs` deve mostrar o mesmo saldo.
- [ ] **Área da staff:** a aba Staff abre para você e não abre para o jogador. Tente acessar `/admin` deslogado: o site deve mandar para o login.
- [ ] **Combate:** em **Staff → Missões**, crie uma missão. Em **Staff → Combate → Abrir combate**, defina Boss, HP e recompensa. Inscreva o jogador pela página da missão, aplique dano, revele uma passiva e gire o turno. Por fim, encerre o combate desmarcando alguém e confira que só quem ficou marcado recebeu a recompensa.
- [ ] **Celular:** abra o site no celular. Confira o tema claro/escuro e o seletor de cor em **Ajustes**.

---

## Testar no seu PC (opcional)

Precisa do **Node 22** ou mais novo.
```bash
cp .env.example .env.local      # preencha as chaves
npm install
npm run dev                     # http://localhost:3000
npm run preview                 # simula a Cloudflare no seu PC (precisa de um .dev.vars com as mesmas chaves)
```

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Faixa "A loja está sem conexão com o banco" | Variáveis `NEXT_PUBLIC_SUPABASE_*` faltando ou erradas, ou o Supabase está pausado |
| Login volta com erro | `APP_ORIGIN` diferente do link real, ou o link não está em **Redirect URLs** |
| Aviso "A Garganta ainda não existe no banco" na staff | Falta rodar a migration `0015` |
| Missões ou combate dão erro de função inexistente | Falta rodar a `0013` |

### Sincronização dos cargos do Discord

Cadastre `DISCORD_BOT_TOKEN` como Secret do Worker `loja-sw3` e configure `DISCORD_GUILD_ID` com o servidor SW3. Convide o bot com **Gerenciar Cargos** e posicione seu cargo acima dos cargos de RPG administrados pela loja. O editor usa a conta do bot para adicionar ou remover o cargo no Discord e só confirma a operação após atualizar o Supabase.

A sincronização no login e ao consultar o perfil continua disponível. Para sincronizar também quando o jogador estiver fora da loja, habilite o intent **Server Members** no bot e no Gateway. Ao receber `GUILD_MEMBER_UPDATE` com mudanças de cargos no servidor SW3, chame `POST /api/bot?discord_id=ID_DO_MEMBRO` com `Authorization: Bearer BOT_API_SECRET`. A loja consulta os cargos atuais pela API do Discord. O bot deve tentar novamente em falhas temporárias e respeitar os limites de requisições. A resposta 204 indica que o membro ainda não está cadastrado na loja.
