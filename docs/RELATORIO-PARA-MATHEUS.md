# Relatório para o Matheus: otimização da loja SW3 (11/12/2026)

## Resumo
1. A versão otimizada foi **publicada** hoje (commit `6090499` na `main`; Worker `b0118c93`, testado no ar como visitante). Ela junta a integração de egress do Codex com as correções da revisão e 14 itens novos.
2. Ninguém mais recarrega a página inteira ao voltar para a aba antes de 15 min. O painel e a aba oculta param de consultar o banco, o login é conferido 1 vez por página (antes eram 2 a 3), e a Garganta só relê os itens para quem está dentro dela.
3. No celular, cada página caiu de **9 MB para cerca de 0,5 MB**: a música de fundo (8,5 MB) era baixada em toda visita, mesmo pausada.
4. A revisão independente achou e eu corrigi uma falha séria da integração (a fenda da Garganta sumia e o jogador era expulso a cada compra na loja) e um furo na minha correção S3.
5. **O egress do Supabase ainda não foi medido:** a CLI deste PC perdeu o acesso ao projeto (erro 403). O número de verdade sai do painel amanhã (item 4 da lista abaixo).

## Antes, depois e meta
| O quê | Antes (no ar até hoje) | Depois (esta versão) | Meta |
|---|---|---|---|
| Voltar à aba | página inteira depois de 30 s | nada antes de 2 min; leitura leve até 15 min | — |
| `/admin` parado e aba oculta | `/admin/missoes` a cada 15 s, mesmo oculta | 0 com a aba oculta; no máximo 1 por minuto visível | 0 |
| Atualizações automáticas | 15 s, 20 s, 45 s e 60 s | 60 s, 2 min e 5 min, só com a aba visível | ≥ 60 s |
| `/auth/v1/user` por página logada | 2 a 3 | 1 | ≤ 1 |
| Itens da Garganta | relidos por todas as abas a cada mudança | só dentro dela e no `/admin` | — |
| Peso de uma página no celular | 9.037 KiB | cerca de 500 KiB | — |
| Worker (pacote comprimido) | — | 2,23 MiB de 3 MiB (26% de folga) | ≥ 20% |
| Erros de CPU (1102) | 401–890 por dia (06–08/12) | 0 desde 10/12 | 0 |
| Egress do Supabase | ~180 MB por dia (estimativa) | **medir amanhã** | ≤ 50 MB por dia |

O Lighthouse rodou no PC sem compressão nem CDN, por isso as notas locais (73 a 84) não servem de comparação com a produção (93 a 99). O ganho de peso (9 MB para 0,5 MB) vale nos dois.

## O que só você precisa fazer (por ordem de urgência)

### 1. Rodar a 0064 (fecha o vazamento do código das missões)
- **Por quê:** hoje o jogador ainda consegue ler o código de conclusão das missões pelo banco.
- **Onde:** Supabase → projeto irobrain → SQL Editor → New query.
- **Cole e clique em Run:**
```sql
begin;
revoke select on public.missoes_jogador from anon, authenticated;
grant select (id, jogador_id, missao_id, status, relato, motivo, iniciada_em, entregue_em,
              avaliada_em, avaliada_por, disponivel_em, tentativas_codigo)
  on public.missoes_jogador to authenticated;
commit;
```
- **Deu certo se:** aparecer "Success". Depois abra Staff → Missões no site: os códigos continuam aparecendo para a staff.
- **Desfazer:** `supabase/desfazer/20261211000064_missao_codigo_ocultar_desfazer.sql`.

### 2. Fechar o cadastro público no Auth (a outra metade da falha S3)
- **Por quê:** com o cadastro aberto, alguém pode criar uma conta "fingindo" o Discord de outro jogador.
- **Onde:** Supabase → Authentication → Sign In / Providers (o nome pode variar um pouco).
  - **Allow new users to sign up:** DESLIGAR. O login do site continua funcionando, porque quem cria as contas é o próprio site, pelo servidor.
  - **Email:** deixar LIGADO (o site usa contas de e-mail por dentro).
  - **Allow anonymous sign-ins:** DESLIGAR.
- **Deu certo se:** você entrar no site pelo Discord normalmente depois disso.

### 3. Rodar a 0065 (cadastro seguro). Precisa ser DEPOIS deste deploy, que já foi feito.
- **Onde:** SQL Editor.
- **O que colar:** o arquivo inteiro `supabase/migrations/20261211000065_cadastro_discord_seguro.sql` (está no GitHub, na `main`).
- **Deu certo se:** aparecer "Success". Depois, peça para alguém que nunca entrou no site entrar pelo Discord: precisa funcionar.
- **Desfazer:** `supabase/desfazer/20261211000065_cadastro_discord_seguro_desfazer.sql`.

### 4. Mandar o print do consumo (amanhã, depois de 24 h)
- **Onde:** Supabase → Organization → Usage.
- **O que mandar:**
  - o gráfico de Egress por dia;
  - o total do ciclo;
  - a **data de renovação**.
- **O que significa:**
  - até 50 MB por dia: ótimo;
  - acima de 100 MB: me chame;
  - acima de 150 MB: volte a versão (instruções no fim).

### 5. Devolver o acesso da CLI (para eu medir o banco sozinho)
- Desde as 18h a CLI deste PC recebe "sem privilégio" no projeto irobrain. Se você mudou o projeto de organização ou de conta, me avise.
- Para entrar de novo, digite no Claude Code: `! npx supabase login`, e depois `! npx supabase link --project-ref chpdmevgnkjihwbaajkl`.

### 6. Testar logado (5 minutos)
Eu só consigo testar como visitante. Entre como jogador e como staff e confira:
- [ ] Loja: comprar um item (o saldo cai e o item vai para o inventário).
- [ ] Missões: entregar com código. Staff → Missões mostra os códigos.
- [ ] A Garganta: a staff abre e a fenda aparece. Entre, compre algo da loja normal em outra aba e **confira que você continua dentro dela**.
- [ ] Combate, cupons, lootbox, spin de clã, mural, equipes (convite) e `/admin` (auditoria e jogadores).
- [ ] Perfil: enviar uma foto nova (agora ela é comprimida antes de subir).
- [ ] A música toca depois do primeiro clique, como antes.

### 7. Bot Iro: ranking mais leve (opcional, quando der)
1. Rode no SQL Editor o arquivo `supabase/migrations/20261211000066_bot_listar_var.sql`. Ele só cria uma função.
2. Nas **duas máquinas** do bot: troque `ccpy/splitstore.py` pelo arquivo da pasta `BOT-IRO-PROPOSTA` (na sua Área de Trabalho) e reinicie o bot.
- **Seguro nas duas ordens:** o bot novo sem a função usa o caminho antigo.

### 8. Alertas gratuitos
- **Supabase:** o plano Free manda e-mail sozinho quando a cota chega perto. Confira em Organization → Settings se o e-mail da organização é o seu.
- **Cloudflare:** Notifications → Add. Veja quais alertas de Workers aparecem sem custo e ligue os de erro, se houver. Não ative nada pago.

### 9. Aprovar a limpeza (quando quiser)
Posso apagar:
- a branch `fix/mural-apagar` (o conteúdo já está na `main`);
- as branches antigas no GitHub;
- os worktrees temporários que eu usei.

A pasta `loja-spin` só apago se você disser que não usa.

## Pendências e decisões (com a minha recomendação)
| Assunto | Opções | Recomendo |
|---|---|---|
| **Cache de verdade (E4)** | (a) domínio próprio na Cloudflare: o cache da borda passa a valer; (b) KV (Free: 100 mil leituras por dia); (c) deixar como está | Decidir depois do print de amanhã. Se o egress já estiver ≤ 50 MB por dia, (c). |
| **Mods dando saldo uns aos outros (S4)** | teto diário para Mod; bloquear quando o alvo é staff; exigir admin acima de X | teto diário + bloquear alvo staff (SQL pronto em 1 dia, se você quiser) |
| **Retenção do `audit_log`** | apagar mais de 180 dias via `pg_cron`; manter tudo | Manter por enquanto (são só 705 linhas, 21 MB no banco inteiro) |
| **CSP sem `unsafe-eval` (S5)** | testar e tirar; deixar | Testar numa próxima rodada |
| **Imagens antigas** | recomprimir as 36 imagens (8,7 MB) | Só depois de o ciclo renovar (baixar tudo gasta a cota) |
| **Migração do Supabase** | migrar; não migrar | **Não migrar** se o print de amanhã mostrar ≤ 50 MB por dia |
| Estoque piscando (baixo) | aplicar o catálogo sem mexer no estoque | Próxima rodada |
| Limite de tempo nas leituras | recolocar o `comTimeout` | Próxima rodada (não afeta o consumo) |

## Se algo quebrar
- **Voltar a versão:** Cloudflare → Workers & Pages → loja-sw3 → Deployments → na versão `92c66441` → ⋯ → Rollback. Ou me peça.
- **Desfazer o código:** `git revert` do merge (eu faço).
- **SQL:** cada migration tem o `_desfazer.sql` em `supabase/desfazer/`.
