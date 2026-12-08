# Changelog

## [otimizacao-total] — 07/12/2026 (publicado na `main` em e6fd0c5; medição DEPOIS em 08/12)

### Corrigido
- Espaço entre palavras nos títulos e botões com a fonte Ninja Naruto ("ADICIONARNOTA").
- Modal "Adicionar nota" e outros 6 formulários da staff: estilos do formulário que nunca tinham
  sido trazidos do protótipo (opções de cor grudadas, espaçamento irregular).
- Fundo do modal no celular escuro o bastante para o conteúdo de trás não parecer parte dele.
- CLS de 0,10 em /eventos (rodapé subindo dentro da tela).
- Contraste AA dos rótulos da barra inferior, do subtítulo da marca e do selo de contraste em Ajustes.
- "Vendas de hoje" da staff começando às 21h da véspera.
- Datas dos editores da staff (evento, lootbox, Garganta, prazo de missão) sempre em Brasília.
- Clique duplo: compra na Garganta, remover linha do extrato, visibilidade do item.
- Ações da staff na Garganta destravam depois de erro de rede.
- "PADRÃO" com acento no botão do Abismo; botões do topo da Garganta em monoespaçada.
- Falha ao baixar o áudio da Garganta não gera mais erro no console.
- Contraste AA do rótulo "Falhando" dos GIFs de técnica (4,2:1 → ~6:1), visto na medição DEPOIS.

### Adicionado
- Prévia do link no Discord (Open Graph e Twitter Card), com a arte do item na página do item.
- `apple-touch-icon` e metadados de app no iPhone.
- Tokens de espaçamento, raio, camadas (z-index) e movimento em `globals.css`.
- `lib/campo-data.ts` e `inicioDoDiaBrasilia()` para datas em Brasília.
- Filtro de HTML por lista permitida nas descrições dos golpes.
- SQL proposto (não aplicado): `0051` índices, `0052` remoção das RPCs antigas.

### Removido
- `SheetNovaNota` e `valorRank` (sem uso).
