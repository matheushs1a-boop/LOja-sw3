# PROMPT: Pergaminho de missão abrindo para cima, com o mesmo rolo do card e maior

> Prompt único e universal. Corrige o pergaminho que abre quando o jogador clica numa missão.
> Referência visual e de código: `modelo.html` (abra no navegador e clique num card). Siga o comportamento dele; adapte só a estrutura ao projeto (React/Next, Tailwind, tokens do Ninja Trinity).

---

## 1. O que está errado hoje

1. **Abre de lado.** O pergaminho aberto desenrola na horizontal, com dois bastões verticais nas laterais. Precisa desenrolar **na vertical, para cima**.
2. **O rolo é outro.** O modal usa bastões verdes verticais com ponteiras arredondadas, que não existem no card. O rolo do pergaminho aberto tem de ser **exatamente o mesmo do card**:
   - barra horizontal na cor do tipo, com faixa diagonal mais escura;
   - laterais mais claras;
   - placa creme com o nome do tipo na fonte Ninja Naruto;
   - pontas de madeira marrom saindo pelos dois lados;
   - contorno de tinta de 3px.
3. **É pequeno.** O conteúdo fica apertado e sobra espaço vazio. Precisa ficar bem maior e mostrar a missão inteira.

---

## 2. Uma peça só: `<RoloPergaminho>`

Crie **um** componente de rolo e use-o no card e no pergaminho aberto. Assim os dois nunca mais divergem.

```
<RoloPergaminho tipo="diaria|tridiaria|semanal" posicao="cima|baixo" titulo?="Missão diária" tamanho="card|aberto" />
```

Estrutura (o modelo usa estes nomes de classe):

| Parte | Como é |
|---|---|
| `.rolo` | Altura: 58px no card e 76px no aberto. O rolo de baixo mede 26px no card e 34px no aberto. Ultrapassa a largura do papel em 12px de cada lado no card e 16px no aberto. |
| `.rolo::before` | Pontas de madeira: retângulo arredondado (raio 8px) que atravessa todo o rolo, com degradê `#8A4E2A → #6B3A1E → #4A2712` e contorno de tinta de 3px. Aparecem só nas pontas, porque a barra fica por cima. |
| `.rolo-barra` | Barra na cor do tipo: degradê diagonal claro → cor → escuro, com faixas laterais mais claras, contorno de 3px e o conteúdo centralizado. |
| `.placa` | Só no rolo de cima: fundo creme `#FEE8B1`, contorno de 3px, cantos ovais. Título em Ninja Naruto, na cor do tipo, com traço da cor escura. Tamanho 22px no card e `clamp(24px, 3.4vw, 34px)` no aberto. |

Papel (`.papel`):
- Creme `#FFF8E6` com a espiral em marca d'água bem fraca.
- Laterais em escamas (seigaiha) na cor do tipo: 22px de largura no card, 30px no aberto.
- Contorno de 3px.

Cores por tipo (variáveis `--c`, `--c-esc`, `--c-claro`):

| Tipo | `--c` | `--c-esc` | `--c-claro` |
|---|---|---|---|
| Diária | `#3E9B4F` | `#1F5E2C` | `#7BCB6E` |
| Tridiária | `#C9962A` | `#7A5810` | `#EBC66A` |
| Semanal | `#B8322A` | `#6E1A15` | `#E06A5E` |

Se o projeto já tem essas cores em tokens, use os tokens. Não crie uma segunda paleta.

**Proibido no pergaminho aberto:** bastões verticais nas laterais e ponteiras verdes arredondadas. As laterais são só a faixa de escamas, igual à do card.

---

## 3. Abrir para cima

Ordem, de cima para baixo: **rolo de cima → papel → rolo de baixo**.

- O pergaminho fica **ancorado embaixo**: `position: fixed; bottom: max(4dvh, env(safe-area-inset-bottom) + 12px); left: 50%; transform: translateX(-50%)`.
- O rolo de baixo aparece primeiro, já na posição final. O papel cresce de altura 0 até o tamanho todo, e o rolo de cima **sobe** junto com a borda do papel. É o desenrolar para cima.
- Técnica: grid com três linhas, animando `grid-template-rows: auto 0fr auto` → `auto 1fr auto` (0,7s, `cubic-bezier(.22,.9,.24,1)`). O papel tem `min-height: 0; overflow: hidden`. Funciona com altura automática, sem medir nada em JavaScript.
- Sombra interna curta no topo e no pé do papel (`inset 0 12px 10px -10px`), como se o papel estivesse saindo de dentro do rolo.
- O conteúdo aparece com fade de 0,25s, **depois** de 0,45s, quando o papel já desenrolou quase todo. Assim o texto nunca aparece cortado no meio da animação.
- **Fechar** faz o caminho inverso: o conteúdo some, o papel enrola para baixo e o rolo de cima desce até encostar no de baixo. Só depois a camada escura sai e o foco volta para o card que abriu o pergaminho.
- **Movimento reduzido** (`prefers-reduced-motion: reduce`): abre e fecha na hora, sem desenrolar.
- Anime só `grid-template-rows` e `opacity`. Nada de `height` com valor medido, `top` ou `width`.
- **Para inverter o sentido no futuro:** se quiser que desenrole para baixo, basta ancorar em `top` em vez de `bottom`. A peça é a mesma.

---

## 4. Maior

| Tela | Largura | Altura máxima |
|---|---|---|
| PC e notebook | `min(880px, 100vw - 32px)` | 92dvh no total. O papel rola por dentro se a missão for longa. |
| Tablet | igual (cabe em 768px) | igual |
| Celular (≤ 520px) | `100vw - 20px` | igual. Rolo de 62px, laterais de 18px, pontas de 8px. |

O conteúdo no pergaminho aberto também cresce:
- título com `clamp(28px, 4vw, 42px)`;
- descrição com 17px e no máximo 62 caracteres por linha;
- rank e Ryō com 15px.

O conteúdo do pergaminho aberto **é mais completo que o do card**:
1. Rank e recompensa em Ryō.
2. Título.
3. Descrição completa.
4. **Requisitos** em lista: rank mínimo, quantos ninjas, o que o relato precisa ter.
5. Tempo para a missão voltar: "Volta 1 dia após a entrega".
6. Ações: **Aceitar missão** (principal, na cor do tipo) e **Voltar**. No celular, Aceitar fica em cima.
   - Se a missão não puder ser aceita, o botão fica desabilitado e o motivo aparece escrito ao lado ("Você já está em uma missão", "Volta em 2d 03h").
   - Siga as regras de missão do `PROMPT_MELHORIA_GERAL.md` §3.

O botão de fechar (×) é um círculo creme de 44px, preso ao canto do rolo de cima, sem sair da tela no celular (`right: 4px` abaixo de 520px). Ele aparece só quando o papel terminou de abrir.

---

## 5. Acessibilidade e comportamento

- O card é um botão (ou link) com `aria-haspopup="dialog"`.
- O pergaminho aberto é um diálogo com `role="dialog"`, `aria-modal="true"` e `aria-labelledby` apontando para o título.
  - Pode ser `<dialog>` com `showModal()`.
  - Se não for `<dialog>`, deixe tudo fora dele com `inert`.
- O foco entra no botão de fechar quando o papel termina de abrir. Tab e Shift+Tab ficam presos dentro do pergaminho. Esc fecha.
- Clicar na área escura fora do pergaminho fecha. No celular, arrastar o rolo de cima para baixo por mais de 110px também fecha, como o sheet do projeto.
- A página atrás não rola enquanto ele está aberto. Use a trava de rolagem do iOS que o projeto já tem.
- Títulos sem acento na fonte Naruto usam o `NarutoText`, ou levam `aria-label` com o texto certo ("Patrulha dos portões").
- A placa do rolo é decorativa (`aria-hidden`). O tipo da missão também aparece em texto para leitor de tela.

---

## 6. Critérios de aceite

1. Clicar num card abre o pergaminho **desenrolando de baixo para cima**: o rolo de baixo fica parado e o de cima sobe.
2. O rolo do pergaminho aberto e o do card são **o mesmo componente**, com a mesma aparência (placa creme, barra colorida, pontas de madeira). Não há bastões verticais.
3. Em 1920×841 o pergaminho tem 880px de largura e mostra a missão inteira sem rolar. Em 390×844 ocupa a largura menos 20px e não cria rolagem horizontal.
4. O texto nunca aparece cortado durante a animação.
5. Fechar enrola de volta e devolve o foco ao card.
6. Com movimento reduzido, não há animação.
7. Esc, clique fora e o botão × fecham. O Tab não escapa do pergaminho.
8. Nenhum erro no console. Os scripts de auditoria de telas e aparelhos continuam "ok" com o pergaminho aberto em cada tamanho.
