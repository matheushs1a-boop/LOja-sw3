# Pedido final: integrar o painel da staff e a visão dos jogadores

Mande este pedido junto com dois arquivos: `paginas/sw3-staff.html` e `paginas/sw3-combate-jogador.html`. Eles são a referência visual e de comportamento. Se a IA ainda não conhece o projeto, antes mande também o `03-resposta-luta-a-parte.md`.

````text
Anexei dois protótipos prontos, com dados de exemplo salvos no localStorage:
- sw3-staff.html: a nova área da staff, completa.
- sw3-combate-jogador.html: a tela de combate que os jogadores veem, só leitura.

Quero que os dois virem páginas reais do projeto, ligadas ao Supabase, mantendo o visual e o comportamento dos protótipos. Não redesenhe: siga os arquivos.

## Decisões já tomadas
- O combate é uma luta à parte da missão individual. A missão individual (relato, aprovação, recarga) continua igual.
- A staff abre o combate numa missão e define o Boss (nome, título, imagem, HP máximo), as passivas e a recompensa por participante.
- Com o combate aberto, aparece "Participar" na página da missão. Cada jogador entra uma vez, e a staff pode fechar as inscrições.
- "Encerrar missão" paga a recompensa direto, sem relato e sem recarga. Quem caiu também recebe, mas a staff pode desmarcar alguém antes de confirmar.
- hp_max, chakra_max e escudo_max ficam na ninja_fichas, editáveis só pela staff. Padrão: 100 / 100 / 0. Os valores da luta ficam na tabela do combate, e cada luta começa com tudo cheio.
- Não existem botões fixos de ±5. A staff sempre digita o valor.

## Painel da staff (sw3-staff.html)
1. Visão geral: o cartão da luta em andamento e "Precisa da sua atenção" (relatos, entregas, itens esgotados) com o botão que resolve cada um. Os números do dia são clicáveis.
2. Busca rápida com Ctrl K (ninjas, itens, ações). Depois de aprovar, recusar, entregar, mudar saldo ou editar um item, aparece um aviso com "Desfazer".
3. Jogadores: busca, filtros e "só com pendências". O painel lateral tem ajuste de saldo (prévia "antes → depois", motivo obrigatório, sem saldo negativo), ficha base (HP, Chakra e Escudo máximos) e anotações internas da staff.
4. Notas: entregar uma ou todas. Missões: ajustar a recompensa antes de aprovar, e recusar exige um motivo que o jogador vai ver.
5. Itens: preço e estoque editados na própria tabela, chave para mostrar ou ocultar da loja, e "Novo item".
6. Auditoria: filtros e exportação em CSV.
7. Combate:
   - Card do Boss editável (nome, título, imagem, HP atual e máximo). A barra tem marcas de 25%, 50% e 75%, e o registro avisa quando o Boss passa de cada uma.
   - Caixa de passivas: criar, editar e excluir. Cada passiva pode ficar oculta e ser revelada com um clique. A chave "Ver como os jogadores veem" mostra a prévia.
   - Roda de ataque estilo seleção de personagem: carrossel girando no arco, retrato grande na frente, placa "Vez de X" ou "Turno do Boss", e quem vem depois. Controles: Próxima vez, Voltar vez, Avançar até o Boss e clique num retrato para passar a vez direto. Atalhos: → ← B e Ctrl Z.
   - Sequência editável: arrastar, ‹ › e ×, "Inserir vez" (logo depois da vez atual ou no fim; o mesmo nome pode repetir) e os modelos "Todos, depois o Boss", "Boss ataca 2×", "Boss entre cada um" e "Boss primeiro". Também a opção "Pular quem estiver caído".
   - Fichas dos ninjas: seleção por clique, ações em lote por valor (dano consome primeiro o Escudo e depois o HP; curar; gastar e recuperar chakra; dar escudo). O lápis edita valores exatos e efeitos (etiquetas como "Envenenado"). Tirar da luta e adicionar ninja atrasado.
   - Registro da luta com Desfazer (o desfazer cobre valores, ordem, vez, rodada e passivas) e Encerrar missão.
8. Botão "Visão dos jogadores" no topo, que abre a tela pública.

## Visão dos jogadores (sw3-combate-jogador.html)
- Só leitura. Nenhum botão de editar.
- Mostra o Boss (imagem, nome, título, barra de HP), a roda com a vez atual, a sequência, os ninjas com HP, Chakra, Escudo e efeitos, as passivas reveladas e um registro público de acontecimentos.
- Passivas ocultas aparecem só como "Passiva oculta / Ainda não revelada…". O nome e a descrição delas NUNCA podem chegar ao navegador do jogador: filtre no banco (view ou RLS por coluna), não no front.
- O registro público só mostra turnos, rodadas, dano, cura, quedas e revelações. Edições internas da staff não aparecem.
- O jogador logado tem destaque ("Você"). Quando chega a vez dele, aparece o aviso "Sua vez!".
- Tudo atualiza ao vivo pelo Realtime do Supabase, sem recarregar a página.

## Banco e segurança
- Tabelas: combates (missão, status, inscrições_abertas, recompensa, rodada, vez_atual, ordem como array de ids, pular_caidos), combate_boss (nome, título, imagem_url, hp, hp_max), combate_passivas (nome, descricao, oculta, ordem), combate_participantes (hp, chakra, escudo, efeitos text[]) e combate_log (texto, tipo, publico boolean, autor, criado_em).
- A imagem do Boss vai para o Supabase Storage.
- RLS:
  - A staff lê e escreve tudo.
  - Os jogadores só leem o combate em que participam, por uma view que esconde nome e descrição das passivas ocultas e só traz log com publico = true.
  - O jogador só pode inserir a própria participação enquanto as inscrições estão abertas.
- Pagamento e ajuste de saldo em função ou transação no banco, protegidos contra clique duplo.
- Desfazer: guarde um histórico de estados do combate (ou eventos reversíveis) no banco, para funcionar entre dois membros da staff.
- Corrija a fila de missões do painel, que hoje é de teste, para usar os dados reais.
- Mantenha as mudanças ainda não salvas do modal em pergaminho da página de missões.

## Formato
1. Primeiro mostre as tabelas, a view do jogador e as regras de RLS. Espere meu ok.
2. Depois liste os arquivos que vai criar ou alterar e escreva o código.
3. No fim, um roteiro de teste:
   - Jogador: sem acesso ao painel nem à aba Combate da staff. Na tela pública, a passiva oculta não aparece nem na resposta da rede.
   - Staff: abrir um combate com 3 participantes, mudar para "Boss entre cada um", avançar, aplicar dano em lote, revelar uma passiva e conferir que a tela do jogador atualiza sozinha. Depois desfazer, derrubar um ninja e conferir que ele é pulado, encerrar e pagar, e conferir tudo na auditoria.

Não adicione bibliotecas novas sem perguntar. Se algo estiver ambíguo, pergunte em vez de adivinhar.
````
