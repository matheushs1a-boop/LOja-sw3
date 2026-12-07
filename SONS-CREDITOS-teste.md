# Créditos e Origem dos Sons — Loja SW3 (Shinobi World 3)

Todos os novos efeitos sonoros do site são **100% originais**, gerados em tempo real no navegador com a **Web Audio API** (osciladores, ruído branco/rosa filtrado por formantes/bandpass e envelopes), sem nenhum áudio extraído de jogos, animes ou bibliotecas com direitos autorais.

- **Módulo único (teste):** `src/lib/sons-teste.ts` (função `tocar('nome')`)
- **Peso de arquivos novos de áudio:** **0 KB** (orçamento: < 300 KB; nenhum arquivo de áudio é baixado no carregamento inicial)
- **Licença dos sons sintetizados:** Domínio público / código próprio do projeto SW3 (livre para uso comercial e não comercial)

## Lista completa de sons criados

| Som (`tocar('...')`) | Categoria | Estilo / Síntese Web Audio API | Onde toca | Origem / Licença |
|---|---|---|---|---|
| `aba` | Interface | Ruído rosa bandpass (1900→3200 Hz), papel virando | Troca de abas de navegação | Síntese própria Web Audio API (Original / CC0) |
| `modal-abrir` | Interface | Ruído rosa lowpass + subgrave curto, "puf" de fumaça | Abertura de modais e painéis | Síntese própria Web Audio API (Original / CC0) |
| `modal-fechar` | Interface | Ruído rosa bandpass descendente, papel dobrando | Fechamento de modais e painéis | Síntese própria Web Audio API (Original / CC0) |
| `hover` | Interface | Oscilador triângulo + bandpass (hyōshigi), só desktop | Hover em botões importantes (nunca no toque) | Síntese própria Web Audio API (Original / CC0) |
| `sucesso` | Interface | Seno + parcial 2.756× (sino japonês suave) | Toasts e confirmações de sucesso | Síntese própria Web Audio API (Original / CC0) |
| `erro` | Interface | Madeira grave + triângulo descendente | Erros (saldo insuficiente, cupom inválido) | Síntese própria Web Audio API (Original / CC0) |
| `pergaminho-abrir` | Efeitos | Ruído de papel + 3 micro-cliques de rolo de madeira | Abertura do pergaminho da missão | Síntese própria Web Audio API (Original / CC0) |
| `pergaminho-fechar` | Efeitos | Papel enrolando mais curto + 2 cliques de rolo | Fechamento do pergaminho da missão | Síntese própria Web Audio API (Original / CC0) |
| `carimbo` | Efeitos | Golpe grave + impacto de papel (selo hanko) | Enviar relato, entregar ou aprovar missão | Síntese própria Web Audio API (Original / CC0) |
| `combate-turno` | Efeitos | Membrana de taiko + ataque de baqueta | Troca de turno no Combate | Síntese própria Web Audio API (Original / CC0) |
| `combate-boss` | Efeitos | Taiko grave (odaiko) + ronco sawtooth lowpass | Turno do Boss no Combate | Síntese própria Web Audio API (Original / CC0) |
| `combate-dano` | Efeitos | Impacto seco triângulo + rajada bandpass | Dano aplicado no Combate | Síntese própria Web Audio API (Original / CC0) |
| `combate-cura` | Efeitos | Acorde senoidal ascendente (energia/chakra) | Cura ou recarga de chakra no Combate | Síntese própria Web Audio API (Original / CC0) |
| `compra` | Efeitos | 3 moedas de Ryō tilintando + carimbo hanko | Compra confirmada na Loja | Síntese própria Web Audio API (Original / CC0) |
| `inventario` | Efeitos | Ruído metálico ressonante + trava de bainha (kunai) | Item guardado/adicionado ao inventário | Síntese própria Web Audio API (Original / CC0) |
| `cupom` | Efeitos | 3 pulsos de papel rasgando + acorde de sino | Resgate de cupom/código | Síntese própria Web Audio API (Original / CC0) |
| `spin-clique` | Efeitos | Clique rítmico de madeira sincronizado a cada célula | Roleta do Spin de Clãs desacelerando | Síntese própria Web Audio API (Original / CC0) |
| `spin-vento` | Efeitos | Sopro bandpass de shuriken girando | Início/aceleração do Spin de Clãs | Síntese própria Web Audio API (Original / CC0) |
| `spin-resultado` | Efeitos | Taiko forte + sino brilhante | Resultado comum/raro no Spin de Clãs | Síntese própria Web Audio API (Original / CC0) |
| `spin-resultado-raro` | Efeitos | Taiko grave + gongo + acorde longo de sino | Clã raro/épico/lendário no Spin de Clãs | Síntese própria Web Audio API (Original / CC0) |
| `lootbox-orbita` (loop) | Efeitos | Zumbido de chakra (triângulo+seno) subindo e descendo | Esferas em órbita na abertura da Lootbox | Síntese própria Web Audio API (Original / CC0) |
| `lootbox-flutua` (loop) | Efeitos | Zumbido contínuo bem baixo com LFO lento | Esferas flutuando prontas para toque | Síntese própria Web Audio API (Original / CC0) |
| `lootbox-rachar` | Efeitos | Estalo de pedra/vidro escalando por toque (1..3) | Toque para rachar esfera da Lootbox | Síntese própria Web Audio API (Original / CC0) |
| `lootbox-carregar` | Efeitos | Tom crescente proporcional à carga (0..1) | Segurar dedo/mouse na esfera da Lootbox | Síntese própria Web Audio API (Original / CC0) |
| `lootbox-romper` | Efeitos | Estouro subgrave + vento | Rompimento de esfera comum/rara | Síntese própria Web Audio API (Original / CC0) |
| `lootbox-romper-raro` | Efeitos | Estouro + taiko + gongo + brilho longo | Rompimento de esfera épica/lendária | Síntese própria Web Audio API (Original / CC0) |
| `garganta-ambiente` (loop) | Ambiente | Drone binaural grave (39/41.2 Hz) + ar frio + sussurros | Fundo contínuo do Mercado Negro ("A Garganta") | Síntese própria Web Audio API (Original / CC0) |
| `garganta-fenda` | Efeitos | Estalos de fratura + rangido grave | Fenda dimensional crescendo/abrindo | Síntese própria Web Audio API (Original / CC0) |
| `garganta-compra` | Efeitos | Moedas graves + sussurro filtrado distorcido | Compra selada no Mercado Negro | Síntese própria Web Audio API (Original / CC0) |
| `garganta-aba` | Interface | Papel velho/úmido (bandpass grave) | Troca de seção dentro do Mercado Negro | Síntese própria Web Audio API (Original / CC0) |
| `garganta-tentaculo` | Efeitos | Sopro viscoso grave curto | Reação sombria dos tentáculos | Síntese própria Web Audio API (Original / CC0) |
| `garganta-sussurro` | Ambiente | Formantes vocálicos filtrados em ruído rosa | Sussurros sutis periódicos no Mercado Negro | Síntese própria Web Audio API (Original / CC0) |

## Áudios pré-existentes no repositório (inalterados)
Os arquivos em `public/audio/garganta/` já faziam parte do projeto original e estão documentados em `public/audio/garganta/CREDITOS.md` sob licença **CC0 1.0 (Domínio Público)**. O novo módulo de sons não depende deles para funcionar e não adiciona peso extra ao site.
