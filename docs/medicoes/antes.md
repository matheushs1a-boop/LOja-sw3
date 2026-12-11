# Medições ANTES: 11/12/2026, por volta das 19h (horário de Brasília)

Versão no ar: Worker `92c66441` = `main` `cf570f2` (main + a correção das missões). Ela **não** tem a integração de egress do Codex.

## Egress do Supabase
**Pendente: o Matheus precisa mandar o print.** A CLI deste PC perdeu o acesso ao projeto `irobrain` por volta das 18h. Ela dá 403 "Your account does not have the necessary privileges"; talvez o projeto tenha mudado de organização ou a CLI tenha entrado com outra conta.
Referência do Contexto 1: 4,31 de 5 GB no ciclo e uns 180 MB por dia na `main`.

## pg_stat_statements e tamanho das tabelas
**Pendente, pelo mesmo motivo (403).** O inventário das 18h (só leitura, `../MIGRACAO-SW3/inventario-antigo.md`) tem a contagem de linhas. O banco tem cerca de 21 MB e o `audit_log` tem 705 linhas.

## Cloudflare: Worker `loja-sw3` (GraphQL Analytics, dias em UTC)
| dia | execuções | exceededResources | subrequests | CPU p50 ms | CPU p99 ms |
|---|---|---|---|---|---|
| 2026-12-06 | 27371 | 401 | 117785 | 15.7 | 295.5 |
| 2026-12-07 | 30975 | 147 | 133641 | 14.5 | 308.7 |
| 2026-12-08 | 20503 | 890 | 122250 | 19.5 | 310.0 |
| 2026-12-09 | 8353 | 3 | 34089 | 19.1 | 302.7 |
| 2026-12-10 | 4119 | 0 | 18973 | 22.3 | 319.7 |
| 2026-12-11 | 383 | 0 | 213 | 15.3 | 384.6 |

Leitura:
- As execuções caíram de cerca de 27–31 mil por dia (06–07/12) para 4 mil (10/12).
- Os `exceededResources` (o erro 1102) zeraram depois de 09/12.
- O dia 11/12 está parcial.
- Os subrequests são quase todos chamadas ao Supabase.

## Lighthouse mobile (site publicado, `main`)
| Página | Performance | LCP | TBT | Peso total |
|---|---|---|---|---|
| /loja | 93 | 2,9 s | 110 ms | **9.037 KiB** |
| /perfil (visitante) | 96 | 1,6 s | 200 ms | **8.977 KiB** |
| /missoes | 99 | 1,8 s | 90 ms | **8.973 KiB** |

**8.533 KiB de cada página são a música de fundo** (`/sons/musica/konoha-peace.m4a`). Ela era baixada ao abrir qualquer página, mesmo com a música pausada ou no mudo. Não conta no Supabase (vem da Cloudflare), mas pesa no plano de dados do celular.

## Bundle do Worker
A integração tem 2.278 KiB comprimidos (gzip). O limite do plano Free é 3 MiB.

## Bot Iro (leitura do zip `Iro-main-master(2).zip`)
- `load_scope("user")`: `player_status.select("*,player_vars(vars)")` por jogador. A projeção é ampla, mas o bot usa tudo.
- `list_values("user", var)` com variável fora de `STATUS_COLS` (`userleaderboard`): lê `player_vars.vars` (o jsonb inteiro) de **todos** os jogadores.
- `list_values` com variável que é coluna (ex.: `!top` de XP): lê só `user_id,<coluna>`, o que está ok.
