# Pedido inicial: reorganizar a área da staff (histórico)

Este foi o primeiro pedido, feito antes do protótipo. Ele fica aqui como registro. Para trabalhar de verdade, use o `01`.

````text
Quero reorganizar por completo a área da staff do site do meu RPG de Naruto, o Shinobi World 3 (SW3), e criar nela uma aba nova de combate ao vivo, exclusiva para a administração. Hoje a página joga muita informação de uma vez. Quero que ela fique organizada, fácil de escanear e com cara de painel profissional, sem perder a identidade visual do site.

<codigo_atual>
[cole aqui os arquivos da área da staff: HTML/JS/CSS ou componentes, e os da página de missões]
</codigo_atual>

<ficha_existente>
[cole aqui o sw3-ficha.html]
</ficha_existente>

Stack do projeto: [ex.: HTML/JS puro, React, Next.js] · Banco/backend: [ex.: Supabase]

## Como está hoje (problemas)
- No topo há 4 cards de números soltos (Vendas hoje, Notas pendentes, S Ryō com jogadores, Jogadores) que não levam a lugar nenhum.
- Dentro da Visão geral ficam a tabela de jogadores, as últimas ações e três botões de atalho que repetem as abas.
- Quase todo texto usa a fonte de quadrinho, até botões e abas. Os labels das tabelas ficam em caixa alta pequena e as colunas são desalinhadas.
- A coluna "Pendentes" usa uma barra laranja cheia só para mostrar o número 1.

## O que quero
1. Visão geral que responda "o que precisa da minha atenção agora?", com pendências acionáveis e números clicáveis.
2. Jogadores com busca, filtros, badge de pendência e painel lateral com ações rápidas e confirmação "antes → depois" com motivo.
3. Missões, Itens e Auditoria no mesmo padrão, com estados vazios úteis.
4. Aba Combate, exclusiva da staff: os participantes da missão (botão "Participar") com HP, Chakra e Escudo, mais o Boss com barra de HP grande. Dano e cura em lote (o dano consome primeiro o Escudo), log, desfazer, encerrar e pagar a recompensa. Tempo real se possível.
5. Restrição de acesso no backend, não só no front.

## Direção visual
Paleta do SW3: creme #fdeccb, papel #fff6e2, marrom #2b1a0e, madeira #7a4a24, laranja #e8561c, vermelho #c8281c. Fonte de quadrinho só nos títulos, uma sans legível no resto, números tabulares. Responsivo até 360px, foco visível no teclado e respeito a prefers-reduced-motion.

## Formato
Plano com wireframes, depois a lista de arquivos, o código e um roteiro de teste.
````
