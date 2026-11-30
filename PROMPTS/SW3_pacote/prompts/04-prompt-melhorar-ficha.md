# Prompt: deixar a ficha avulsa mais profissional

Mande junto com `paginas/sw3-ficha.html`.

````text
Quero que você melhore a ficha de personagem "Principal" do site do meu RPG de Naruto, o Shinobi World 3 (SW3), e deixe ela com cara mais profissional e polida, sem perder a identidade visual do site. O HTML atual vai em anexo (sw3-ficha.html) e já funciona.

## Contexto
- O visual do site é de pergaminho ninja em estilo mangá: fundo creme pontilhado, contornos marrom-escuros, laranja de destaque e títulos numa fonte de traço de pincel ou quadrinho.
- A ficha tem avatar, nome, subtítulo (rank e vila), status calculado pelo HP e as barras de HP, Chakra e Escudo.
- Hoje parece amadora: contornos grossos demais, sombras duplicadas, espaçamento irregular e números desalinhados.

## Direção visual (manter)
- Paleta em variáveis CSS: creme #fdeccb, papel #fff6e2, marrom #2b1a0e, madeira #7a4a24, laranja #e8561c, vermelho #c8281c. Barras: HP #d9342a, Chakra #1f6fd1, Escudo #d9a21b.
- Bangers só no título e no nome. No resto, uma sans legível.
- Um único elemento memorável (a moldura do avatar ou o cabeçalho). O resto fica calmo.

## O que melhorar
1. Escala de espaçamento (múltiplos de 4px) e escala tipográfica consistentes.
2. Menos bordas grossas e uma única sombra coerente.
3. Barras refinadas, com marcas a cada 25%, números tabulares alinhados e um retorno breve ao mudar o valor.
4. Valores alterados por um campo de valor digitado, sem botões fixos de ±5.
5. Status (Normal, Ferido, Crítico, Inconsciente) com cor e ícone.
6. Tooltip ou aria-label nos ícones, e a ajuda num popover em vez de alert().
7. Modo edição claro, com validação.
8. Salvar no localStorage, com try/catch.

## Restrições
Um único HTML autocontido, sem frameworks, sem remover funções, responsivo até 360px, foco visível e respeito a prefers-reduced-motion. Textos em português, em sentence case.

## Formato
Primeiro um plano curto (paleta, fontes, wireframe ASCII e o elemento de destaque). Depois uma revisão do que ficou genérico. Por fim, o arquivo completo.
````
