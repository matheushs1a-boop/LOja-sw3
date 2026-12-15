"use client";

import { memo, useId, type ReactNode } from "react";

/**
 * Thumb desenhada para itens da Loja de Ryo que não têm imagem.
 *
 * Lê o nome, a descrição e a categoria do item e escolhe:
 *   - o OBJETO (bomba, frasco, selo, adaga, arco, leque, pergaminho, corrente...)
 *   - o DETALHE (fogo, luz, veneno, vento, raio, água, cura, alvorada, aço...)
 *   - a COR de fundo (pela categoria ou pelo detalhe)
 * e desenha no mesmo traço das thumbs da loja de S Ryō: contorno de tinta grosso,
 * cores chapadas com um brilho, fundo radial com raios de mangá.
 *
 * Fica dentro da moldura octogonal (.tb > .tb-in), que já recorta o formato.
 * Item novo cadastrado no bot ganha ícone sozinho, sem ninguém desenhar.
 */

export type ObjetoRyo =
  | "bomba"
  | "frasco"
  | "selo"
  | "adaga"
  | "kunai"
  | "shuriken"
  | "espada"
  | "arco"
  | "leque"
  | "pergaminho"
  | "corrente"
  | "ferrao"
  | "armadura"
  | "pilula"
  | "punho"
  | "tecnica"
  | "upgrade"
  | "bolsa";

export type DetalheRyo =
  | "fogo"
  | "luz"
  | "veneno"
  | "vento"
  | "raio"
  | "agua"
  | "gelo"
  | "cura"
  | "sol"
  | "aco"
  | "sombra"
  | null;

export interface EscolhaArteRyo {
  objeto: ObjetoRyo;
  detalhe: DetalheRyo;
  /** Desenha em dupla (adagas gêmeas) ou em grupo (bombas). */
  multiplo: boolean;
}

const INK = "#2B1505";

function normalizar(t: string | null | undefined) {
  return (t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// Ordem importa: o primeiro que casar vence. O nome é lido antes da descrição.
const REGRAS_OBJETO: [RegExp, ObjetoRyo][] = [
  [/\b(bomba|bombas|polvora|granada|kibaku)/, "bomba"],
  [/\b(frasco|pocao|elixir|ampola|vidro|garrafa|liquido|tonico|substancia|antidoto)/, "frasco"],
  [/\b(pilula|pilulas|comprimido|capsula|hyorogan|racao)/, "pilula"],
  [/\b(pergaminho|makimono|rolo|manuscrito)/, "pergaminho"],
  [/\b(selo|fuda|talisma|etiqueta|papel explosivo|amuleto)/, "selo"],
  [/\b(leque|abano|sensu)/, "leque"],
  [/\b(arco|flecha|flechas|besta)\b/, "arco"],
  [/\b(corrente|correntes|grilhao|grilhoes|kusarigama|amarra|amarras)/, "corrente"],
  [/\b(ferrao|agulha|agulhas|senbon|presa|presas|espinho|dardo)/, "ferrao"],
  [/\b(shuriken|estrela ninja|fuuma)/, "shuriken"],
  [/\b(kunai)/, "kunai"],
  [/\b(adaga|adagas|punhal|faca|facas|tanto|lamina curta)/, "adaga"],
  [/\b(espada|katana|lamina|sabre|nodachi|kenjutsu|wakizashi)/, "espada"],
  [/\b(armadura|armaduras|colete|peitoral|escudo|elmo|capacete|bandana|protetor|manto|vestimenta)/, "armadura"],
  [/\b(taijutsu|soco|punho|chute|luva|luvas|manopla|faixa|bandagem)/, "punho"],
  [/\b(upgrade|aprimor|melhoria|evolu|nivel|refor)/, "upgrade"],
  [/\b(tecnica|tecnicas|jutsu|ninjutsu|genjutsu|chakra|estilo)/, "tecnica"],
  [/\b(bolsa|sacola|kit|pacote|caixa|bau)/, "bolsa"],
  [/\b(explosiv|estouro|detona)/, "bomba"],
];

const REGRAS_DETALHE: [RegExp, Exclude<DetalheRyo, null>][] = [
  [/\b(fogo|chama|chamas|ardente|ardentes|brasa|brasas|cinza|cinzas|katon|incendi|queima|inflamavel|explos)/, "fogo"],
  [/\b(lumin|luz|clarao|brilh|flash|cegante|ofusc)/, "luz"],
  [/\b(venen|serpente|cobra|toxin|toxic|peconh|hebi)/, "veneno"],
  [/\b(vento|vendaval|vendavais|futon|furacao|tufao|rajada|ventania)/, "vento"],
  [/\b(raio|eletric|trovao|raiton|relampago|choque)/, "raio"],
  [/\b(agua|suiton|mare|onda|chuva)/, "agua"],
  [/\b(gelo|hyoton|neve|congel)/, "gelo"],
  [/\b(cura|curar|medic|estabiliz|regener|vital|saude)/, "cura"],
  [/\b(alvorada|sol|amanhecer|aurora|solar)\b/, "sol"],
  [/\b(sombra|trevas|sangue|carrasco|morte|maldi)/, "sombra"],
  [/\b(aco|metal|metalic\w*|ferro|blindad\w*)\b/, "aco"],
];

export function escolherArteRyo(nome: string, descricao?: string | null, categoria?: string | null): EscolhaArteRyo {
  const n = normalizar(nome);
  const d = normalizar(descricao);
  const c = normalizar(categoria);
  let objeto: ObjetoRyo | null = null;
  for (const fonte of [n, c, d]) {
    const achou = REGRAS_OBJETO.find(([re]) => re.test(fonte));
    if (achou) {
      objeto = achou[1];
      break;
    }
  }
  let detalhe: DetalheRyo = null;
  for (const fonte of [n, d]) {
    const achou = REGRAS_DETALHE.find(([re]) => re.test(fonte));
    if (achou) {
      detalhe = achou[1];
      break;
    }
  }
  const multiplo =
    /\b(gemeas|gemeos|duplas|duplo|par de|pares|irmas)\b/.test(n) ||
    /\b(bombas|kunais|shurikens|agulhas|senbons|pilulas)\b/.test(n);
  return { objeto: objeto ?? "bolsa", detalhe, multiplo };
}

/** Cor da categoria: faixa do cartão, chip e fundo da thumb. */
export function corCategoriaRyo(categoria: string | null | undefined): string {
  const c = normalizar(categoria);
  if (/armadura|defesa|protec/.test(c)) return "#3F6E9E";
  if (/arma/.test(c)) return "#D9402B";
  if (/consum|substan|suporte/.test(c)) return "#2F8F6B";
  if (/taijutsu/.test(c)) return "#F4641E";
  if (/tecnica|jutsu/.test(c)) return "#6B3FA0";
  if (/upgrade|melhoria/.test(c)) return "#E0A020";
  return "#8E7766";
}

// Fundo (claro no centro → borda) por detalhe; sem detalhe, usa a cor da categoria.
const FUNDO_DETALHE: Record<Exclude<DetalheRyo, null>, [string, string]> = {
  fogo: ["#FFD27A", "#E8431E"],
  luz: ["#FFFBE0", "#F2C53D"],
  veneno: ["#D9F59A", "#3E8E2E"],
  vento: ["#E4FAF0", "#58B894"],
  raio: ["#FFF6B0", "#E0A51A"],
  agua: ["#D6F0FF", "#2E7FC9"],
  gelo: ["#F2FBFF", "#7CC3E6"],
  cura: ["#E6FFE9", "#3FAF6A"],
  sol: ["#FFF0B8", "#F08A24"],
  sombra: ["#C9A6A0", "#4A1C1C"],
  aco: ["#F1F3F5", "#7D8894"],
};

function clarear(hex: string, p: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const m = (v: number) => Math.round(v + (255 - v) * p);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

// Cor principal do objeto quando o detalhe pede (lâmina envenenada, líquido em brasa...).
const TINTA_DETALHE: Record<Exclude<DetalheRyo, null>, string> = {
  fogo: "#F4641E",
  luz: "#FFE15A",
  veneno: "#6CC53A",
  vento: "#7ED9B5",
  raio: "#FFD21E",
  agua: "#3C9BE8",
  gelo: "#A9E2F7",
  cura: "#4CC77A",
  sol: "#FFB02E",
  sombra: "#7A1E2A",
  aco: "#B9C2CC",
};

const S = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/* ------------------------------------------------------------------ */
/* Objetos                                                             */
/* ------------------------------------------------------------------ */

function Bomba({ x, y, r, tinta }: { x: number; y: number; r: number; tinta?: string }) {
  const k = r / 22;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <path d="M10 -18 Q 22 -32 30 -24" fill="none" {...S} strokeWidth={3 / k} />
      <rect x="2" y="-27" width="14" height="10" rx="2" transform="rotate(40 9 -22)" fill="#6B6B78" {...S} strokeWidth={3 / k} />
      <circle r="22" fill="#2F2F3A" {...S} strokeWidth={3 / k} />
      <ellipse cx="-8" cy="-9" rx="7" ry="4.5" transform="rotate(-35 -8 -9)" fill="#FFFFFF" opacity="0.45" />
      {tinta ? <path d="M-15 10 Q 0 18 15 10" fill="none" stroke={tinta} strokeWidth={3.5 / k} strokeLinecap="round" /> : null}
      <g transform="translate(31 -25)">
        <path d="M0 -8 L2 -2 L8 0 L2 2 L0 8 L-2 2 L-8 0 L-2 -2 Z" fill="#FFE15A" {...S} strokeWidth={2 / k} />
      </g>
    </g>
  );
}

function Frasco({ liquido, id }: { liquido: string; id: string }) {
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <path d="M42 18 H58 V40 Q78 48 76 68 Q73 88 50 88 Q27 88 24 68 Q22 48 42 40 Z" />
        </clipPath>
      </defs>
      <path d="M42 18 H58 V40 Q78 48 76 68 Q73 88 50 88 Q27 88 24 68 Q22 48 42 40 Z" fill="#EAF6FA" />
      <g clipPath={`url(#${id})`}>
        <rect x="20" y="58" width="60" height="34" fill={liquido} />
        <path d="M20 58 Q35 53 50 58 T80 58" fill={clarear(liquido.startsWith("#") ? liquido : "#888888", 0.35)} />
        <circle cx="40" cy="72" r="3" fill="#FFFFFF" opacity="0.7" />
        <circle cx="56" cy="79" r="2" fill="#FFFFFF" opacity="0.7" />
        <circle cx="61" cy="67" r="2.5" fill="#FFFFFF" opacity="0.6" />
      </g>
      <path d="M42 18 H58 V40 Q78 48 76 68 Q73 88 50 88 Q27 88 24 68 Q22 48 42 40 Z" fill="none" {...S} />
      <path d="M31 56 Q28 66 32 76" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
      <rect x="39" y="10" width="22" height="10" rx="3" fill="#A0703C" {...S} />
      <path d="M44 13 H56" stroke="#7A4E22" strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

function Selo({ marca }: { marca: "cura" | "fogo" | "padrao" }) {
  return (
    <g transform="rotate(-8 50 50)">
      <rect x="33" y="12" width="34" height="76" rx="2" fill="#FFF6DE" {...S} />
      <rect x="33" y="12" width="34" height="10" fill="#D9402B" {...S} />
      <circle cx="50" cy="50" r="12" fill="none" stroke="#B3261E" strokeWidth="2.5" />
      {marca === "cura" ? (
        <path d="M46 41 H54 V46 H59 V54 H54 V59 H46 V54 H41 V46 H46 Z" fill="#3FAF6A" {...S} strokeWidth={2} />
      ) : marca === "fogo" ? (
        <path d="M50 40 Q57 48 53 52 Q58 52 56 58 Q53 62 50 62 Q44 62 43 56 Q42 50 48 47 Q47 52 50 52 Q47 46 50 40 Z" fill="#F4641E" {...S} strokeWidth={2} />
      ) : (
        <path d="M50 40 V60 M42 46 H58 M44 55 H56" stroke="#B3261E" strokeWidth="2.5" strokeLinecap="round" />
      )}
      <path d="M39 68 H61 M39 74 H57 M39 80 H60" stroke={INK} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
    </g>
  );
}

function Adaga({ lamina }: { lamina: string }) {
  // Adaga em pé, centrada em (0,0); quem chama posiciona e gira.
  return (
    <g>
      <path d="M0 -40 L7 -8 L0 -4 L-7 -8 Z" fill={lamina} {...S} />
      <path d="M0 -38 L0 -8" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.7" />
      <rect x="-12" y="-8" width="24" height="6" rx="3" fill="#C99A2E" {...S} />
      <rect x="-4" y="-2" width="8" height="22" rx="2" fill="#5A2E1A" {...S} />
      <path d="M-4 4 L4 8 M-4 11 L4 15" stroke="#C99A2E" strokeWidth="2" />
      <circle cx="0" cy="24" r="4.5" fill="#C99A2E" {...S} />
    </g>
  );
}

function Kunai({ lamina }: { lamina: string }) {
  return (
    <g>
      <path d="M0 -40 L9 -12 L0 -6 L-9 -12 Z" fill={lamina} {...S} />
      <path d="M0 -36 L0 -10" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.7" />
      <rect x="-3.5" y="-6" width="7" height="24" fill="#3A2A20" {...S} />
      <path d="M-3.5 0 L3.5 4 M-3.5 7 L3.5 11 M-3.5 14 L3.5 18" stroke="#E9D8B5" strokeWidth="1.6" />
      <circle cx="0" cy="25" r="6" fill="none" {...S} />
    </g>
  );
}

function Shuriken({ cor }: { cor: string }) {
  return (
    <g transform="translate(50 50) rotate(15)">
      <path d="M0 -36 L8 -8 L36 0 L8 8 L0 36 L-8 8 L-36 0 L-8 -8 Z" fill={cor} {...S} />
      <path d="M0 -32 L5 -8 M32 0 L8 5 M0 32 L-5 8 M-32 0 L-8 -5" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.6" />
      <circle r="7" fill="#FFF6DE" {...S} />
    </g>
  );
}

function Espada({ lamina }: { lamina: string }) {
  return (
    <g transform="translate(50 52) rotate(40)">
      <path d="M-3.5 -44 Q4 -40 3.5 -10 L-3.5 -10 Z" fill={lamina} {...S} />
      <path d="M-1 -40 L-1 -12" stroke="#FFFFFF" strokeWidth="1.4" opacity="0.7" />
      <ellipse cx="0" cy="-8" rx="10" ry="3.5" fill="#C99A2E" {...S} />
      <rect x="-3.5" y="-5" width="7" height="30" rx="2" fill="#2A1A3A" {...S} />
      <path d="M-3.5 0 L3.5 5 M3.5 0 L-3.5 5 M-3.5 10 L3.5 15 M3.5 10 L-3.5 15 M-3.5 20 L3.5 24" stroke="#E9D8B5" strokeWidth="1.5" />
    </g>
  );
}

function Arco({ flecha }: { flecha: string }) {
  return (
    <g>
      <path d="M34 12 Q86 50 34 88" fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" />
      <path d="M34 12 Q86 50 34 88" fill="none" stroke="#9C5A2A" strokeWidth="5" strokeLinecap="round" />
      <path d="M44 22 Q58 36 60 46" fill="none" stroke="#D99A5A" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M34 12 L34 88" stroke={INK} strokeWidth="1.6" />
      <rect x="55" y="44" width="10" height="12" rx="2" fill="#E9D8B5" {...S} strokeWidth={2} />
      <path d="M14 50 H82" {...S} strokeWidth={4} />
      <path d="M15 50 H81" stroke="#7A4E22" strokeWidth="2" />
      <path d="M80 42 L94 50 L80 58 L83 50 Z" fill={flecha} {...S} strokeWidth={2.5} />
      <path d="M12 50 L4 42 L16 42 L22 50 L16 58 L4 58 Z" fill="#FFF6DE" {...S} strokeWidth={2.5} />
    </g>
  );
}

function Leque({ papel }: { papel: string }) {
  const segs = 7;
  const a0 = -160;
  const a1 = -20;
  const R = 42;
  const cx = 50;
  const cy = 80;
  const pt = (a: number, r: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const fatias: ReactNode[] = [];
  for (let i = 0; i < segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const b = a0 + ((a1 - a0) * (i + 1)) / segs;
    const [x1, y1] = pt(a, R);
    const [x2, y2] = pt(b, R);
    const [x3, y3] = pt(b, 12);
    const [x4, y4] = pt(a, 12);
    fatias.push(
      <path
        key={i}
        d={`M${x4} ${y4} L${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2} L${x3} ${y3} Z`}
        fill={i % 2 === 0 ? papel : "#FFF6DE"}
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />,
    );
  }
  const [ax, ay] = pt(a0, R);
  const [bx, by] = pt(a1, R);
  return (
    <g>
      {fatias}
      <path d={`M${cx} ${cy} L${ax} ${ay} A${R} ${R} 0 0 1 ${bx} ${by} Z`} fill="none" {...S} />
      <path d={`M${cx - 4} ${cy} L${cx - 3} ${cy + 12} L${cx + 3} ${cy + 12} L${cx + 4} ${cy} Z`} fill="#5A2E1A" {...S} />
      <circle cx={cx} cy={cy} r="5" fill="#C99A2E" {...S} />
    </g>
  );
}

function Pergaminho({ amarras }: { amarras: boolean }) {
  return (
    <g transform="rotate(-12 50 50)">
      <rect x="22" y="34" width="56" height="32" fill="#F7E2B0" {...S} />
      <path d="M30 42 H70 M30 49 H64 M30 56 H68" stroke="#8A5A2A" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      <rect x="12" y="28" width="12" height="44" rx="6" fill="#C0392B" {...S} />
      <rect x="76" y="28" width="12" height="44" rx="6" fill="#C0392B" {...S} />
      <rect x="15" y="24" width="6" height="52" rx="3" fill="#5A2E1A" {...S} strokeWidth={2} />
      <rect x="79" y="24" width="6" height="52" rx="3" fill="#5A2E1A" {...S} strokeWidth={2} />
      {amarras ? (
        <g>
          {[0, 1, 2, 3, 4].map((i) => (
            <rect
              key={i}
              x={24 + i * 11}
              y={45}
              width="13"
              height="10"
              rx="5"
              fill="none"
              stroke={INK}
              strokeWidth="5"
            />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={`c${i}`} x={24 + i * 11} y={45} width="13" height="10" rx="5" fill="none" stroke="#B9C2CC" strokeWidth="2.5" />
          ))}
        </g>
      ) : (
        <path d="M50 34 V66" stroke="#C0392B" strokeWidth="4" />
      )}
    </g>
  );
}

function Corrente({ ponta, cor }: { ponta: "lamina" | "peso"; cor: string }) {
  const elos: ReactNode[] = [];
  for (let i = 0; i < 6; i++) {
    const x = 18 + i * 10;
    const y = 18 + i * 10;
    const vertical = i % 2 === 0;
    elos.push(
      <g key={i} transform={`translate(${x} ${y}) rotate(45)`}>
        <rect
          x={vertical ? -5 : -8}
          y={vertical ? -8 : -4}
          width={vertical ? 10 : 16}
          height={vertical ? 16 : 8}
          rx="4"
          fill="none"
          stroke={INK}
          strokeWidth="6"
        />
        <rect
          x={vertical ? -5 : -8}
          y={vertical ? -8 : -4}
          width={vertical ? 10 : 16}
          height={vertical ? 16 : 8}
          rx="4"
          fill="none"
          stroke={cor}
          strokeWidth="3"
        />
      </g>,
    );
  }
  return (
    <g>
      {elos}
      <circle cx="14" cy="14" r="7" fill={cor} {...S} />
      {ponta === "lamina" ? (
        <g transform="translate(78 78) rotate(-45)">
          <path d="M-3 -10 L3 -10 L3 4 Q24 4 30 -14 Q22 16 -3 14 Z" fill="#D9DEE3" {...S} />
          <path d="M5 8 Q20 6 26 -6" fill="none" stroke="#FFFFFF" strokeWidth="1.6" opacity="0.8" />
        </g>
      ) : (
        <g transform="translate(80 80)">
          <circle r="11" fill="#5C6670" {...S} />
          <ellipse cx="-3" cy="-4" rx="4" ry="2.5" fill="#FFFFFF" opacity="0.5" />
        </g>
      )}
    </g>
  );
}

function Ferrao({ cor }: { cor: string }) {
  return (
    <g transform="translate(50 50) rotate(35)">
      <path d="M0 -44 Q10 -10 8 22 Q0 30 -8 22 Q-10 -10 0 -44 Z" fill={cor} {...S} />
      <path d="M-2 -32 Q-5 -6 -4 16" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.9" />
      <path d="M-8 20 Q0 26 8 20" fill="none" {...S} strokeWidth={2} />
      <rect x="-9" y="22" width="18" height="10" rx="3" fill="#5A2E1A" {...S} />
      <path d="M-9 27 H9" stroke="#C99A2E" strokeWidth="2" />
      <circle cx="0" cy="38" r="5" fill="none" {...S} />
    </g>
  );
}

function Armadura({ cor }: { cor: string }) {
  return (
    <g>
      <path d="M30 18 L42 14 Q50 22 58 14 L70 18 L82 30 L74 40 L72 84 Q50 90 28 84 L26 40 L18 30 Z" fill={cor} {...S} />
      <path d="M30 46 H70 M30 58 H70 M30 70 H70" stroke={INK} strokeWidth="2.5" opacity="0.6" />
      <path d="M50 22 V86" stroke={INK} strokeWidth="2.5" opacity="0.6" />
      <path d="M34 26 Q38 36 36 44" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
      <circle cx="40" cy="38" r="2.5" fill="#C99A2E" stroke={INK} strokeWidth="1.5" />
      <circle cx="60" cy="38" r="2.5" fill="#C99A2E" stroke={INK} strokeWidth="1.5" />
    </g>
  );
}

function Pilula({ cor }: { cor: string }) {
  return (
    <g transform="translate(50 50) rotate(-35)">
      <rect x="-30" y="-13" width="60" height="26" rx="13" fill="#FFF6DE" {...S} />
      <path d="M0 -13 H17 A13 13 0 0 1 17 13 H0 Z" fill={cor} />
      <rect x="-30" y="-13" width="60" height="26" rx="13" fill="none" {...S} />
      <path d="M0 -13 V13" {...S} strokeWidth={2.5} />
      <path d="M-22 -6 H-8" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
    </g>
  );
}

function Punho({ cor }: { cor: string }) {
  return (
    <g>
      <rect x="30" y="56" width="34" height="28" rx="6" fill="#F2C9A0" {...S} />
      <path d="M30 64 H64 M30 72 H64" stroke="#FFF6DE" strokeWidth="5" />
      <path d="M30 64 H64 M30 72 H64" stroke={INK} strokeWidth="1.2" opacity="0.5" />
      <path d="M24 30 Q24 20 34 20 H66 Q76 20 76 30 V52 Q76 60 68 60 H32 Q24 60 24 52 Z" fill="#F2C9A0" {...S} />
      <path d="M37 20 V34 M50 20 V34 M63 20 V34" stroke={INK} strokeWidth="2.5" />
      <path d="M24 40 Q40 44 52 38" fill="none" {...S} strokeWidth={2.5} />
      <path d="M24 30 H76" stroke={cor} strokeWidth="5" opacity="0.85" />
      <path d="M24 30 H76" stroke={INK} strokeWidth="1.2" opacity="0.6" />
    </g>
  );
}

function Tecnica({ cor }: { cor: string }) {
  return (
    <g>
      <circle cx="50" cy="50" r="26" fill={cor} {...S} />
      <path
        d="M50 50 m0 -3 a3 3 0 1 1 -3 3 a6 6 0 1 1 6 6 a9 9 0 1 1 -9 -9 a12 12 0 1 1 12 12 a15 15 0 1 1 -15 -15"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0.9"
      />
      <ellipse cx="40" cy="38" rx="7" ry="4" transform="rotate(-35 40 38)" fill="#FFFFFF" opacity="0.5" />
    </g>
  );
}

function Upgrade({ cor }: { cor: string }) {
  return (
    <g>
      <path d="M50 12 L76 36 L66 84 H34 L24 36 Z" fill={cor} {...S} />
      <path d="M24 36 H76 M50 12 L42 36 L50 84 L58 36 Z" fill="none" stroke={INK} strokeWidth="2" opacity="0.6" />
      <path d="M32 40 L40 76" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
      <g transform="translate(70 70)">
        <circle r="14" fill="#2F8F6B" {...S} />
        <path d="M0 -8 L8 1 H3 V8 H-3 V1 H-8 Z" fill="#FFF6DE" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      </g>
    </g>
  );
}

function Bolsa({ cor }: { cor: string }) {
  return (
    <g>
      <path d="M30 36 Q20 60 26 80 Q50 90 74 80 Q80 60 70 36 Z" fill={cor} {...S} />
      <path d="M34 30 Q50 40 66 30 L70 36 Q50 44 30 36 Z" fill="#8A5A2A" {...S} />
      <path d="M44 24 Q50 30 56 24" fill="none" {...S} />
      <rect x="44" y="50" width="12" height="10" rx="2" fill="#C99A2E" {...S} strokeWidth={2} />
      <path d="M32 50 Q30 62 34 74" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Detalhes (efeitos por cima/atrás)                                   */
/* ------------------------------------------------------------------ */

function Fagulhas({ cor }: { cor: string }) {
  const pts: [number, number, number][] = [
    [20, 24, 3],
    [80, 20, 2.5],
    [84, 62, 3],
    [16, 70, 2.5],
    [70, 86, 2],
    [28, 46, 2],
  ];
  return (
    <g>
      {pts.map(([x, y, r], i) => (
        <path
          key={i}
          d={`M${x} ${y - r * 2} L${x + r * 0.6} ${y - r * 0.6} L${x + r * 2} ${y} L${x + r * 0.6} ${y + r * 0.6} L${x} ${y + r * 2} L${x - r * 0.6} ${y + r * 0.6} L${x - r * 2} ${y} L${x - r * 0.6} ${y - r * 0.6} Z`}
          fill={cor}
          stroke={INK}
          strokeWidth="1"
        />
      ))}
    </g>
  );
}

function Vento() {
  return (
    <g fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.95">
      <path d="M8 30 H40 Q48 30 48 22 Q48 15 41 16" />
      <path d="M58 84 H86 Q93 84 93 77 Q93 70 86 71" />
      <path d="M6 70 H26" />
      <path d="M70 16 H92" />
    </g>
  );
}

function Raio() {
  return <path d="M76 8 L64 30 L74 30 L60 52 L66 34 L56 34 Z" fill="#FFE15A" {...S} strokeWidth={2} />;
}

function Gotas({ cor }: { cor: string }) {
  return (
    <g>
      {[
        [22, 22, 1],
        [80, 70, 0.8],
        [18, 74, 0.7],
      ].map(([x, y, k], i) => (
        <path
          key={i}
          transform={`translate(${x} ${y}) scale(${k})`}
          d="M0 -9 Q7 1 7 4 A7 7 0 0 1 -7 4 Q-7 1 0 -9 Z"
          fill={cor}
          stroke={INK}
          strokeWidth={2 / k}
        />
      ))}
    </g>
  );
}

function Clarao() {
  return (
    <g>
      <path
        d="M50 4 L56 38 L90 22 L64 46 L96 56 L62 60 L78 92 L52 66 L34 96 L40 62 L6 70 L36 50 L8 26 L42 38 Z"
        fill="#FFFFFF"
        opacity="0.85"
      />
    </g>
  );
}

function Cruz() {
  return (
    <g transform="translate(78 22)">
      <circle r="12" fill="#FFFFFF" {...S} strokeWidth={2} />
      <path d="M-3 -8 H3 V-3 H8 V3 H3 V8 H-3 V3 H-8 V-3 H-3 Z" fill="#3FAF6A" stroke={INK} strokeWidth="1.5" />
    </g>
  );
}

function Sol() {
  return (
    <g transform="translate(76 24)">
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d="M0 -19 L3 -12 L-3 -12 Z" transform={`rotate(${i * 45})`} fill="#FFD23F" stroke={INK} strokeWidth="1.2" />
      ))}
      <circle r="10" fill="#FFD23F" {...S} strokeWidth={2} />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Composição                                                          */
/* ------------------------------------------------------------------ */

export interface ArteItemRyoProps {
  nome: string;
  descricao?: string | null;
  categoria?: string | null;
  className?: string;
}

export const ArteItemRyo = memo(function ArteItemRyo({ nome, descricao, categoria, className = "" }: ArteItemRyoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { objeto, detalhe, multiplo } = escolherArteRyo(nome, descricao, categoria);
  const corCat = corCategoriaRyo(categoria);
  const [claro, escuro] = detalhe ? FUNDO_DETALHE[detalhe] : [clarear(corCat, 0.75), corCat];
  const tinta = detalhe ? TINTA_DETALHE[detalhe] : null;
  const lamina = (detalhe === "veneno" || detalhe === "sombra" || detalhe === "fogo") && tinta ? tinta : "#D9DEE3";

  let corpo: ReactNode;
  switch (objeto) {
    case "bomba":
      corpo = multiplo ? (
        <g>
          <Bomba x={34} y={64} r={15} tinta={tinta ?? undefined} />
          <Bomba x={64} y={68} r={14} tinta={tinta ?? undefined} />
          <Bomba x={48} y={42} r={16} tinta={tinta ?? undefined} />
        </g>
      ) : (
        <Bomba x={46} y={56} r={24} tinta={tinta ?? undefined} />
      );
      break;
    case "frasco":
      corpo = <Frasco liquido={tinta ?? "#9B59D0"} id={`c${uid}`} />;
      break;
    case "selo":
      corpo = <Selo marca={detalhe === "cura" ? "cura" : detalhe === "fogo" ? "fogo" : "padrao"} />;
      break;
    case "adaga":
      corpo = multiplo ? (
        <g>
          <g transform="translate(40 54) rotate(-28)">
            <Adaga lamina={lamina} />
          </g>
          <g transform="translate(60 54) rotate(28)">
            <Adaga lamina={lamina} />
          </g>
        </g>
      ) : (
        <g transform="translate(50 54) rotate(30)">
          <Adaga lamina={lamina} />
        </g>
      );
      break;
    case "kunai":
      corpo = multiplo ? (
        <g>
          <g transform="translate(40 52) rotate(-25)">
            <Kunai lamina={lamina} />
          </g>
          <g transform="translate(60 52) rotate(25)">
            <Kunai lamina={lamina} />
          </g>
        </g>
      ) : (
        <g transform="translate(50 52) rotate(35)">
          <Kunai lamina={lamina} />
        </g>
      );
      break;
    case "shuriken":
      corpo = <Shuriken cor={tinta ?? "#9AA4AE"} />;
      break;
    case "espada":
      corpo = <Espada lamina={lamina} />;
      break;
    case "arco":
      corpo = <Arco flecha={tinta ?? "#D9DEE3"} />;
      break;
    case "leque":
      corpo = <Leque papel={tinta ?? "#D9402B"} />;
      break;
    case "pergaminho":
      corpo = <Pergaminho amarras={detalhe === "aco" || /amarra|corrente/.test(normalizar(nome))} />;
      break;
    case "corrente":
      corpo = (
        <Corrente
          ponta={/carrasco|foice|kama|lamina|gancho/.test(normalizar(`${nome} ${descricao ?? ""}`)) ? "lamina" : "peso"}
          cor="#B9C2CC"
        />
      );
      break;
    case "ferrao":
      corpo = <Ferrao cor={/branc/.test(normalizar(nome)) ? "#F8F4EA" : lamina} />;
      break;
    case "armadura":
      corpo = <Armadura cor={tinta ?? "#7D8894"} />;
      break;
    case "pilula":
      corpo = <Pilula cor={tinta ?? "#D9402B"} />;
      break;
    case "punho":
      corpo = <Punho cor={tinta ?? "#F4641E"} />;
      break;
    case "tecnica":
      corpo = <Tecnica cor={tinta ?? "#6B3FA0"} />;
      break;
    case "upgrade":
      corpo = <Upgrade cor={tinta ?? "#4FB3E8"} />;
      break;
    default:
      corpo = <Bolsa cor={tinta ?? "#B07840"} />;
  }

  return (
    <svg
      viewBox="0 0 100 100"
      className={`ryo-arte ${className}`.trim()}
      role="img"
      aria-label={`Ilustração de ${nome}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id={`f${uid}`} cx="50%" cy="46%" r="62%">
          <stop offset="0%" stopColor={claro} />
          <stop offset="100%" stopColor={escuro} />
        </radialGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#f${uid})`} />
      {/* Raios de mangá no fundo */}
      <g opacity="0.22" fill="#FFFFFF">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M50 50 L46 -20 L54 -20 Z" transform={`rotate(${i * 30} 50 50)`} />
        ))}
      </g>
      {detalhe === "luz" ? <Clarao /> : null}
      {detalhe === "vento" ? <Vento /> : null}
      {detalhe === "sol" ? <Sol /> : null}
      {corpo}
      {detalhe === "fogo" ? <Fagulhas cor="#FFB02E" /> : null}
      {detalhe === "luz" ? <Fagulhas cor="#FFF6B0" /> : null}
      {detalhe === "raio" ? <Raio /> : null}
      {detalhe === "veneno" ? <Gotas cor="#6CC53A" /> : null}
      {detalhe === "agua" ? <Gotas cor="#3C9BE8" /> : null}
      {detalhe === "cura" && objeto !== "selo" ? <Cruz /> : null}
    </svg>
  );
});
