# Créditos e licença dos sons — SW3

## Origem
Todos os 62 efeitos deste álbum foram **criados do zero por síntese sonora procedural** (osciladores, ruído filtrado, ressonadores modais, corda dedilhada Karplus-Strong e reverberação gerada), usando os scripts da pasta `fonte-sintese/`.

- **Nenhuma amostra externa** foi usada: nenhum áudio de Naruto Shippuden: Ultimate Ninja Storm, Shindo Life, Bloodlines, do anime ou de bancos de sons.
- Os jogos e o anime serviram apenas como referência de **clima e estilo** (papel, madeira, metal, taiko, sinos, fumaça, energia). Nenhuma melodia, efeito ou trecho foi reproduzido.
- As partes melódicas usam a escala japonesa tradicional **In**, que é de domínio público.

## Licença
Feitos sob encomenda para o projeto **SW3 — Shinobi World 3** (loja do RPG). Podem ser usados, editados e redistribuídos livremente no site, no servidor do Discord e em materiais do projeto.

## Como regenerar ou ajustar
```bash
pip install numpy scipy        # e ffmpeg instalado
cd fonte-sintese
python3 gerar.py ../saida      # gera wav/, ogg/, mp3/ e sons-manifest.json
```
Cada som é uma função em `receitas.py` (ex.: `loja_comprar`). Altere duração, frequências ou camadas e rode de novo.
O volume-alvo de cada som fica na lista `CAT` em `gerar.py`.
