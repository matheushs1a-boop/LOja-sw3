import type { SVGProps } from "react";

export type SimboloVilaId =
  | "folha"
  | "areia"
  | "rocha"
  | "som"
  | "nevoa"
  | "chuva"
  | "cachoeira"
  | "grama"
  | "lua"
  | "nuvem"
  | "neve"
  | "artesao"
  | "estrela";

export interface VilaInfo {
  id: SimboloVilaId;
  nome: string;
  kanji: string;
  prep: "da" | "do";
}

export const VILAS_INFO: VilaInfo[] = [
  { id: "folha", nome: "Folha", kanji: "葉", prep: "da" },
  { id: "areia", nome: "Areia", kanji: "砂", prep: "da" },
  { id: "rocha", nome: "Rocha", kanji: "岩", prep: "da" },
  { id: "som", nome: "Som", kanji: "音", prep: "do" },
  { id: "nevoa", nome: "Névoa", kanji: "霧", prep: "da" },
  { id: "chuva", nome: "Chuva", kanji: "雨", prep: "da" },
  { id: "cachoeira", nome: "Cachoeira", kanji: "滝", prep: "da" },
  { id: "grama", nome: "Grama", kanji: "草", prep: "da" },
  { id: "lua", nome: "Lua", kanji: "月", prep: "da" },
  { id: "nuvem", nome: "Nuvem", kanji: "雲", prep: "da" },
  { id: "neve", nome: "Neve", kanji: "雪", prep: "da" },
  { id: "artesao", nome: "Artesão", kanji: "匠", prep: "do" },
  { id: "estrela", nome: "Estrela", kanji: "星", prep: "da" },
];

export function inferirSimboloVila(vila?: string | null): SimboloVilaId {
  const n = (vila ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (n.includes("areia") || n.includes("suna")) return "areia";
  if (n.includes("rocha") || n.includes("pedra") || n.includes("iwa")) return "rocha";
  if (n.includes("som") || n.includes("oto")) return "som";
  if (n.includes("nevoa") || n.includes("kiri")) return "nevoa";
  if (n.includes("chuva") || n.includes("ame")) return "chuva";
  if (n.includes("cachoeira") || n.includes("taki")) return "cachoeira";
  if (n.includes("grama") || n.includes("kusa")) return "grama";
  if (n.includes("lua") || n.includes("tsuki")) return "lua";
  if (n.includes("nuvem") || n.includes("kumo")) return "nuvem";
  if (n.includes("neve") || n.includes("yuki")) return "neve";
  if (n.includes("artesao") || n.includes("takumi")) return "artesao";
  if (n.includes("estrela") || n.includes("hoshi")) return "estrela";
  return "folha";
}

/**
 * Símbolo só quando a vila é reconhecida. `inferirSimboloVila` cai em "folha"
 * para qualquer nome; aqui um nome desconhecido devolve null (estado neutro).
 */
export function simboloVilaConhecido(vila?: string | null): SimboloVilaId | null {
  const id = inferirSimboloVila(vila);
  if (id !== "folha") return id;
  const n = (vila ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /folha|konoha/.test(n) ? "folha" : null;
}

export function kanjiDaVila(vila?: string | null, simbolo?: string | null): string {
  const id = (VILAS_INFO.some((v) => v.id === simbolo)
    ? (simbolo as SimboloVilaId)
    : inferirSimboloVila(vila));
  return VILAS_INFO.find((v) => v.id === id)?.kanji ?? "忍";
}

export function tituloVila(vila?: string | null): string {
  const v = (vila ?? "").trim();
  if (!v || v === "Sem vila" || v === "—") return "Sem vila";
  if (/^vila\b/i.test(v)) return v;
  const info = VILAS_INFO.find(
    (x) =>
      x.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") ===
      v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  );
  const prep = info?.prep ?? "da";
  return `Vila ${prep} ${v}`;
}

export interface VilaIconeProps extends Omit<SVGProps<SVGSVGElement>, "children"> {
  simbolo?: string | null;
  vila?: string | null;
  renegado?: boolean;
}

/**
 * Os 13 símbolos oficiais das vilas do protótipo loja-sw3.html,
 * com suporte ao risco horizontal de ninja renegado.
 */
export function VilaIcone({
  simbolo,
  vila,
  renegado = false,
  className = "vila-svg",
  ...rest
}: VilaIconeProps) {
  const id: SimboloVilaId = VILAS_INFO.some((v) => v.id === simbolo)
    ? (simbolo as SimboloVilaId)
    : inferirSimboloVila(vila);

  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      aria-hidden="true"
      {...rest}
    >
      {id === "folha" && (
        <path
          d="M9 32 L16 17 C21 10 34 11 36 21 C38 30 30 36 22 34 C16 32 16 25 20 21 C24 18 30 20 29 25 C28 28 24 29 22 26 M9 32 L22 34 M35 16 L41 11"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "areia" && (
        <path
          d="M14 9 H34 V13 H14 Z M15 16 H33 V21 L28 26 L33 32 V39 H15 V32 L20 26 L15 21 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "rocha" && (
        <path
          d="M10 33 L8 23 L16 14 L27 12 L34 17 L22 25 L19 34 Z M23 36 L24 27 L35 21 L41 30 L35 36 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "som" && (
        <>
          <path
            d="M26 33 V11 C31 14 36 17 35 23 C32 19 29 18 26 17"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse
            cx="20"
            cy="33"
            rx="6.5"
            ry="5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
          />
        </>
      )}
      {id === "nevoa" && (
        <path
          d="M9 18 Q13 14 17 18 T23 18 M26 18 Q30 14 34 18 T40 18 M9 30 Q13 26 17 30 T23 30 M26 30 Q30 26 34 30 T40 30"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
      {id === "chuva" && (
        <path
          d="M15 10 V38 M21 10 V38 M27 10 V38 M33 10 V38"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}
      {id === "cachoeira" && (
        <path
          d="M19 10 V24 H13 L21 37 M29 10 V24 H35 L27 37"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "grama" && (
        <path
          d="M8 36 L15 14 L21 32 L27 14 L33 32 L39 14 L42 26"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "lua" && (
        <path
          d="M31 10 C19 11 13 20 15 30 C17 37 25 40 33 37 C25 36 22 29 22 23 C22 17 26 12 31 10 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "nuvem" && (
        <path
          d="M8 19 H14 A2.6 2.6 0 0 1 14 24.2 H8 A2.6 2.6 0 0 1 8 19 Z M21 18 H38 A3 3 0 0 1 38 24 H28 A2.6 2.6 0 0 0 28 29.2 H31 A2.6 2.6 0 0 1 31 34.4 H15 A2.6 2.6 0 0 1 15 29.2 H21 A2.6 2.6 0 0 0 21 24 H21 A3 3 0 0 1 21 18 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "neve" && (
        <>
          <circle cx="30" cy="13" r="3.4" fill="none" stroke="currentColor" strokeWidth="2.8" />
          <circle cx="23" cy="23" r="3.4" fill="none" stroke="currentColor" strokeWidth="2.8" />
          <circle cx="16" cy="33" r="3.4" fill="none" stroke="currentColor" strokeWidth="2.8" />
          <circle cx="32" cy="31" r="3.4" fill="none" stroke="currentColor" strokeWidth="2.8" />
        </>
      )}
      {id === "artesao" && (
        <path
          d="M12 12 H36 V36 H12 Z M12 24 H36 M24 24 V36 M12 24 L36 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === "estrela" && (
        <path
          d="M24 8 L28.6 18.5 L40 19.8 L31.4 27.4 L33.8 38.6 L24 32.8 L14.2 38.6 L16.6 27.4 L8 19.8 L19.4 18.5 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {renegado && (
        <line
          x1="3"
          y1="24"
          x2="45"
          y2="24"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function SilhuetaNinjaSVG({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 160" aria-hidden="true">
      <circle cx="60" cy="48" r="24" fill="currentColor" />
      <path d="M20 148c4-34 20-52 40-52s36 18 40 52z" fill="currentColor" />
      <path d="M35 42h50v9H35z" fill="#F4641E" />
      <path d="M84 46l18-6-4 10-14-1z" fill="#F4641E" />
    </svg>
  );
}
