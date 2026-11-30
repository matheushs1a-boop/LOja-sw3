# Pacote SW3 (Shinobi World 3)

Tudo que foi feito em 29/11/2026, pronto para abrir no navegador ou mandar para outra IA.

## Como testar em 1 minuto
1. Abra `paginas/sw3-staff.html` no navegador.
2. Clique em **Visão dos jogadores** (no topo). A tela pública abre em outra aba.
3. Na staff, vá em **Combate → Abrir combate → Começar luta**.
4. Mexa à vontade: dê dano, gire a roda, revele uma passiva. A aba dos jogadores atualiza sozinha.
5. Na aba dos jogadores, escolha "Você é" para ver o destaque e o aviso "Sua vez!".

Os dados ficam salvos só no seu navegador. "Restaurar dados de exemplo", no rodapé da staff, volta tudo ao início.

## paginas/
| Arquivo | O que é |
| --- | --- |
| `sw3-staff.html` | Painel completo da staff: visão geral, jogadores (painel lateral, saldo, ficha base, anotações), notas, missões, itens (edição direto na tabela), auditoria (CSV), busca Ctrl K, desfazer e **Combate**: Boss editável, passivas ocultáveis, roda estilo seleção de personagem, sequência editável, ações em lote, efeitos, registro e encerrar e pagar. |
| `sw3-combate-jogador.html` | **Visão dos jogadores**, só leitura: Boss, roda, sequência, fichas, passivas reveladas (as ocultas aparecem como "Passiva oculta"), acontecimentos públicos, destaque "Você" e aviso "Sua vez!". |
| `sw3-ficha.html` | Card "Principal" avulso (HP, Chakra, Escudo). |
| `sw3-laterais.html` | Decoração das laterais do site (lanternas e pergaminhos). |

Mantenha `sw3-staff.html` e `sw3-combate-jogador.html` na mesma pasta: o botão "Visão dos jogadores" depende disso.

## previas/
Capturas de tela de cada página, inclusive a versão de celular dos jogadores.

## prompts/
| Arquivo | Quando usar |
| --- | --- |
| `01-pedido-final-integrar-staff.md` | **Use este.** Leva os dois protótipos para o projeto real (Supabase, RLS, Realtime, Storage). Já tem todas as decisões. |
| `02-pedido-reorganizar-staff.md` | O primeiro pedido, antes do protótipo. Só histórico. |
| `03-resposta-luta-a-parte.md` | As respostas às perguntas da IA (luta à parte, ficha, valores padrão). Mande antes do 01 se a IA ainda não conhece o projeto. |
| `04-prompt-melhorar-ficha.md` | Prompt para polir a ficha avulsa. |

## Importante para o site real
No protótipo, a tela do jogador lê os mesmos dados da staff, então dá para "espiar" as passivas ocultas pelo localStorage. No site real isso não pode acontecer: o pedido 01 exige que o banco nunca envie as passivas ocultas para o navegador do jogador.
