# Medições DEPOIS: 11/12/2026, por volta das 19h10 (horário de Brasília)

Versão no ar: Worker `b0118c93` = `main` `6090499` (branch `otimizacao/autonoma`). Rollback: `92c66441`.

## Lighthouse mobile (site publicado)
| Página | Antes: performance / peso | Depois: performance / peso |
|---|---|---|
| /loja | 93 / 9.037 KiB | 98 / 503 KiB (duas rodadas: 98 e 98; uma terceira deu 79, variação) |
| /perfil (visitante) | 96 / 8.977 KiB | 99 / 443 KiB |
| /missoes | 99 / 8.973 KiB | 99 / 439 KiB |

A música de fundo não é mais baixada ao abrir a página.

## Teste no ar (visitante)
- Todas as páginas respondem 200 (`/` e `/admin` redirecionam, como antes).
- O catálogo traz 103 itens.
- `financeiro` sem login dá 401.
- Com os cabeçalhos de login forjados, o visitante continua visitante.

## Egress e banco
**Pendente:** o print do Supabase depois de 24 h (o Matheus) e o acesso da CLI (403 desde as 18h).
Regra: acima de 100 MB por dia, investigar; acima de 150 MB por dia, voltar a versão.
