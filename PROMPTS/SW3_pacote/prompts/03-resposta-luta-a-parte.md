# Resposta às perguntas da IA (luta à parte)

```text
Está tudo certo no seu diagnóstico. Respostas:

1. Participar: luta à parte. O combate fica em tabelas próprias e não mexe no fluxo atual de missão individual (relato, aprovação, recarga). O fluxo é este:
   - A staff abre um combate ligado a uma missão, define o Boss (nome, imagem e HP máximo) e a recompensa em S Ryō por participante.
   - Enquanto o combate está aberto, aparece o botão "Participar" na página dessa missão. O jogador entra uma vez só, e a staff pode fechar as inscrições quando a luta começar.
   - Em "Encerrar missão", a recompensa sai direto para os participantes, sem relato e sem recarga. Quem ficou Inconsciente também recebe, mas a staff pode desmarcar alguém no resumo antes de confirmar.
   - Tudo (abrir, entrar, cada alteração de valor, desfazer, encerrar e pagar) vai para a auditoria.

2. Ficha (HP, Chakra, Escudo): o arquivo sw3-ficha.html existe, mas não está no repositório. Vou te mandar agora. Use como referência visual e transforme em componente no padrão do projeto. Se ele não chegar, crie do zero seguindo a descrição do pedido.
   - Adicione hp_max, chakra_max e escudo_max na ninja_fichas, editáveis só pela staff. Padrão: 100 / 100 / 0.
   - Os valores atuais da luta ficam na tabela do combate, não na ficha. Cada combate começa com todos cheios e o Escudo no máximo da ficha.

3. Fila de missões de teste: sim, corrija e ligue aos dados reais.

4. Tempo real: pode usar o Realtime do Supabase com o pacote atual.

5. Mudanças não salvas do modal em pergaminho: mantenha e construa em cima delas.

Pode seguir com o plano. Antes de escrever código, me mostre as tabelas novas e as regras de acesso (RLS).
```
