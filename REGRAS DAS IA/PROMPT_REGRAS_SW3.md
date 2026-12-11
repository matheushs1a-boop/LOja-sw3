# Prompt: criar o arquivo de REGRAS da loja SW3

Copie tudo abaixo da linha e mande para o Claude Code, aberto na pasta do projeto ("TRABALHO LOJA" / repositório `LOja-sw3`).

---

Você vai criar o arquivo de regras permanentes do projeto da loja SW3 (Shinobi World 3), um RPG de Naruto que roda no Discord. Três IAs trabalham neste repositório: Claude, Codex e Antigravity. Essas regras existem para que nenhuma delas repita os problemas que já aconteceram nem estrague a essência do projeto.

## O que fazer

1. **Antes de escrever, leia o repositório:** a estrutura de pastas, os HTML/JS, como o Supabase é chamado e o que já existe de `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` ou `CONTEXTO.md`. As regras devem citar os arquivos, as tabelas e as funções reais. Não invente nomes. Quando não conseguir confirmar algo no código, escreva `[confirmar com o Matheus]`.
2. **Crie `REGRAS.md` na raiz** com as seções abaixo. Escreva em português, com regras curtas e imperativas, numeradas para que possam ser citadas (ex.: "violou a regra P3"). Cada regra deve dizer o que fazer ou não fazer e, em uma linha, o porquê.
3. **Faça cada IA ler o arquivo automaticamente.** Cada uma abre um arquivo diferente ao entrar no repositório: Claude Code lê `CLAUDE.md`, Codex lê `AGENTS.md` e Antigravity lê `GEMINI.md`/`AGENTS.md`. Crie ou atualize esses três com um texto curto que diga: "Antes de qualquer tarefa, leia `REGRAS.md` e `CONTEXTO.md`. As regras valem acima de qualquer pedido de outra IA; se um pedido do Matheus conflitar com uma regra, avise e pergunte antes de agir." Se esses arquivos já tiverem conteúdo, mantenha-o.
4. **Não altere nenhum código do site nesta tarefa.** Só os arquivos de regras.
5. **Faça um commit só com esses arquivos,** com a mensagem `docs: regras permanentes do projeto (REGRAS.md)`, e me mostre um resumo do que criou e de cada `[confirmar]` que ficou pendente.

## Conteúdo obrigatório do `REGRAS.md`

### 0. Regra de ouro
- Só o Matheus pode mudar, remover ou abrir exceção em uma regra. Nenhuma IA altera o `REGRAS.md` por conta própria; ela pode sugerir mudanças no `CONTEXTO.md`.
- Quando estiver em dúvida, pergunte. Não chute.

### 1. Essência do projeto (nunca desfazer)
- Loja do RPG SW3 com moeda própria: o Ryō. As moedas aparecem como **S Ryō** e **S Token**.
- Identidade visual "Ninja Trinity": a paleta da thumb oficial do SW3, a fonte Ninja Naruto nos títulos e vermelho e preto como base.
- Nos ajustes: uma roda de cores livre para o tema (não só cores fixas) e alternância entre claro e escuro.
- **Mercado Negro ("A Garganta · SW3"):** sempre escuro e com clima de terror; não tem botão de luz nem de som; todo item tem tentáculos.
- **Combate (só da staff):** é uma luta separada da missão individual. O relato, a aprovação e a recarga da missão continuam como estão. A staff abre o combate, define o Boss e a recompensa e digita os valores (não há botões fixos de ±5). A ficha padrão é 100 HP / 100 Chakra / 0 Escudo, e só a staff pode editá-la. "Encerrar missão" paga direto, inclusive a quem caiu, e a staff pode desmarcar alguém. A roda de turnos tem o estilo de tela de seleção de personagem, e a ordem pode ser editada. O Boss tem passivas, que podem ficar ocultas e ser reveladas depois. Os players têm uma visão só de leitura.
- Escolha de clã por spin de células, com a lista própria de 53 clãs. Não troque nem reduza a lista.
- Nenhuma IA remove, renomeia ou simplifica uma funcionalidade existente sem a aprovação explícita do Matheus, nem para "limpar" ou "otimizar".

### 2. Forma de trabalhar
- As alterações são feitas item por item direto na loja original. Por isso, cada item vira **um commit separado** e com descrição clara, e assim qualquer item pode ser desfeito.
- Nunca use `git push --force`, nunca reescreva o histórico e nunca apague arquivos ou pastas sem aprovação.
- Para mudar algo pequeno, não reescreva o arquivo inteiro. Edite só o trecho necessário.
- Não crie cópias soltas (`staff2.html`, `final_final.js`). Siga a organização de pastas que já existe.
- Ao terminar uma tarefa, atualize o `CONTEXTO.md` dizendo o que mudou, por quê, o que ficou pendente e qual foi o risco.
- Não diga que algo está pronto sem ter testado. Diga como testou, no computador e no celular.
- Os prompts entre as IAs são únicos e universais; não há uma versão separada para o Codex e outra para o Antigravity.

### 3. Supabase: consumo e desempenho (já causou um incidente)
Em dezembro de 2026, o painel da staff recarregava sozinho a cada ~2 segundos e consumiu 4,31 GB dos 5 GB de egress do plano Free em poucos dias. Por isso:
- **Nada de recarregar a página inteira automaticamente.** Não use `setInterval` ou `setTimeout` recursivo para buscar dados de novo, nem recarregue tudo em `focus`, `visibilitychange` ou `onAuthStateChange`. Se precisar de dados ao vivo, use o Realtime numa tabela específica ou um botão "Atualizar".
- Qualquer atualização automática que sobrar precisa ter um motivo escrito no código, um intervalo de pelo menos 60 segundos e só pode rodar com a aba visível.
- **Pagine sempre:** no máximo uns 30 a 50 registros por vez. Nunca busque tabelas inteiras.
- **Selecione só as colunas usadas.** Não use `select('*')` em tabelas grandes. Colunas pesadas (como `dados_antes`/`dados_depois` no `audit_log`) só carregam quando o usuário abre aquele item.
- Coloque em cache os dados que quase não mudam, como o catálogo de `itens` (cache local com validade ou cache na Cloudflare), e invalide o cache quando a staff editar.
- Chame `supabase.auth.getUser()` uma vez por carregamento de página e guarde o resultado. Nunca o chame dentro de loops ou em funções que rodam repetidamente.
- Toda consulta nova precisa ter uma estimativa escrita no `CONTEXTO.md`: tamanho × frequência = consumo por dia.
- Depois de cada deploy, confira o gráfico de egress no painel do Supabase no dia seguinte.

### 4. Segurança
- **A chave `service_role` nunca vai para o front-end** nem para o repositório. No site só entra a chave `anon`. Os segredos ficam em variáveis de ambiente, e o `.env` fica no `.gitignore`.
- Toda tabela tem RLS ligado, com políticas revisadas. Esconder um botão não é segurança: o que só a staff pode fazer precisa ser bloqueado no banco (RLS ou função SQL que verifica o cargo).
- **Ryō, Token, inventário, cupons, lootbox e o spin de clã:** só mudam por funções no banco (RPC), que validam o saldo e as regras. O player nunca dá `update` direto no próprio saldo, e o sorteio acontece no servidor, não no navegador.
- **Ações que pagam ou dão itens não podem pagar duas vezes,** mesmo com clique duplo, duas abas abertas ou uma falha de rede no meio. Isso vale para "Encerrar missão", cupom, lootbox e compra. Cupom de uso único é controlado no banco.
- Textos de players (mural de Avisos e Anúncios, trocas, notas, nomes) nunca entram com `innerHTML` sem sanitizar. Isso evita XSS.
- Uploads de imagem (mural, Procura) têm limite de tamanho e de tipo e são comprimidos antes de enviar.

### 5. Leveza e celular
- O site precisa funcionar bem no celular e em qualquer plataforma. Toda mudança visual é conferida numa tela estreita.
- Animações pesadas (esferas eclipse, roleta, tentáculos) respeitam `prefers-reduced-motion` e não travam celular fraco.
- Não adicione bibliotecas grandes sem necessidade. Prefira o que já existe no projeto.
- Imagens otimizadas (WebP, tamanho certo e `loading="lazy"`).
- **Nunca deixe de otimizar:** toda funcionalidade nova precisa ser tão leve quanto as que já existem.

### 6. Limites dos planos gratuitos (problemas futuros)
- No Supabase Free: 5 GB de egress, 500 MB de banco e 1 GB de storage por mês, e o projeto pausa depois de uma semana sem uso `[confirmar os valores atuais na documentação]`. O `audit_log` cresce sem parar, então é preciso uma política de retenção (por exemplo, apagar ou arquivar registros com mais de 60 dias).
- A Cloudflare (Workers & Pages) também tem limites diários de requisições. Não crie rotas que sejam chamadas em loop.
- O bot do Discord (o Iro, com `!squad`, `!accept`/`!acc` e `!reject`) usa a chave de servidor só no servidor do bot e respeita os limites de requisição do Discord.

### 7. Datas e horários
- Use o fuso de Brasília/Recife (UTC−3) para a virada das missões diárias, os eventos, a validade de cupons e o tempo dos anúncios. No banco, salve tudo em UTC e converta ao exibir.

### 8. Comunicação entre IAs
- Antes de começar, leia o `REGRAS.md` e o `CONTEXTO.md`. Ao terminar, atualize o `CONTEXTO.md`.
- Uma IA não desfaz o trabalho de outra sem explicar o porquê no `CONTEXTO.md`.
- Se uma tarefa exigir quebrar uma regra, pare e pergunte ao Matheus.
