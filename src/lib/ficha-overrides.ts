import { z } from "zod";

export const ATRIBUTOS_IDS = [
  "taijutsu",
  "ninjutsu",
  "genjutsu",
  "kenjutsu",
  "kinjutsu",
  "jutsu-medico",
  "marionetes",
] as const;

export type AtributoId = (typeof ATRIBUTOS_IDS)[number];

export const CATEGORIAS_ESPECIAIS = [
  "Sennin",
  "Técnica especial",
  "Kekkei Genkai",
  "Jinchuuriki",
  "Dōjutsu",
  "Reencarnação",
  "Transformação",
  "Outro",
] as const;

/** Clãs do RP oferecidos no "+ Escolher clã" do Modo Staff, além dos cargos de clã do Discord. */
export const CLAS_RP = [
  "Uzumaki",
  "Uchiha",
  "Hyuuga",
  "Namikaze",
  "Kaguya",
  "Aburame",
  "Lee",
  "Kazekage",
  "Senju",
  "Kamizuru",
  "Hebi",
  "Shimura",
  "Sarutobi",
  "Haruno",
  "Terumi",
  "Inuzuka",
  "Chinoike",
  "Bakurei",
  "Akasuna",
  "Shiin",
  "Mitsash",
  "Kamaitachi",
  "Yamanaka",
  "Akimichi",
  "Nara",
  "Hatake",
  "Jugo",
  "Hoshikage",
  "Hozuki",
  "Momoshi",
  "Yuki",
  "Fuuma",
  "Tsushigumo",
  "Watari Ninja",
  "Otenki",
  "Iburi",
  "Shirogane",
  "Tatsushiru",
  "Tenro",
  "Maito",
  "Rinha",
  "Amagiri",
  "Suikazan",
  "Kurama",
  "Yamanazaki",
  "Kenichi",
  "Funato",
  "Kohinata",
  "Kagetsu",
  "Onikuma",
  "Yuuih",
  "Taketori",
  "Izunu",
] as const;

/** Chave para comparar nomes de clã ignorando acento, caixa e o prefixo "Clã". */
export function chaveCla(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^\s*cla\s+/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Junta os clãs do catálogo do Discord com `CLAS_RP`, sem repetir. */
export function mesclarClas(catalogo: readonly string[]): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const nome of [...catalogo, ...CLAS_RP]) {
    const k = chaveCla(nome);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    saida.push(nome);
  }
  return saida;
}

export type TipoHonra = "beneficio" | "conquista" | "titulo";

export interface EspecialOverride {
  categoria: string;
  nome: string;
}

export interface HonraOverride {
  tipo: TipoHonra;
  nome: string;
}

export type LimitBreakOverride =
  | { ativo: false }
  | { ativo: true; nome: string; selo: string };

export interface StaffFichaOverrides {
  nome?: string | null;
  vila?: string | null;
  kanjiVila?: string | null;
  renegado?: boolean | null;
  patente?: string | null;
  clas?: string[] | null;
  /** Clã do Spin de Clãs que a staff tirou da ficha (não volta a aparecer até sair outro clã). */
  claSpinOculto?: string | null;
  racas?: string[] | null;
  afiliacoes?: string[] | null;
  limitBreak?: LimitBreakOverride | null;
  especialidades?: string[] | null;
  elementos?: string[] | null;
  hpAtual?: number | null;
  hpMax?: number | null;
  chakraAtual?: number | null;
  chakraMax?: number | null;
  escudoAtual?: number | null;
  escudoMax?: number | null;
  statusTexto?: string | null;
  statusTags?: string[] | null;
  atributos?: Partial<Record<AtributoId, number | null>> | null;
  especiais?: EspecialOverride[] | null;
  honras?: HonraOverride[] | null;
}

const textoCurto = (max: number) => z.string().trim().min(1).max(max);

const listaTextos = (maxItem: number, maxLen: number) =>
  z.array(textoCurto(maxItem)).max(maxLen);

const numeroVital = z.number().int().min(0).max(9_999_999);
const numeroAtributo = z
  .number()
  .min(0)
  .max(5)
  .refine((v) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6, {
    message: "Atributo deve ser de 0 a 5 em passos de 0,5.",
  });

const limitBreakSchema = z.union([
  z.object({ ativo: z.literal(false) }).strict(),
  z
    .object({
      ativo: z.literal(true),
      nome: textoCurto(60),
      selo: textoCurto(16),
    })
    .strict(),
]);

const especialSchema = z
  .object({
    categoria: textoCurto(40),
    nome: textoCurto(100),
  })
  .strict();

const honraSchema = z
  .object({
    tipo: z.enum(["beneficio", "conquista", "titulo"]),
    nome: textoCurto(120),
  })
  .strict();

const atributosSchema = z
  .object({
    taijutsu: numeroAtributo.nullable().optional(),
    ninjutsu: numeroAtributo.nullable().optional(),
    genjutsu: numeroAtributo.nullable().optional(),
    kenjutsu: numeroAtributo.nullable().optional(),
    kinjutsu: numeroAtributo.nullable().optional(),
    "jutsu-medico": numeroAtributo.nullable().optional(),
    marionetes: numeroAtributo.nullable().optional(),
  })
  .strict();

export const staffFichaOverridesSchema = z
  .object({
    nome: textoCurto(40).nullable().optional(),
    vila: textoCurto(40).nullable().optional(),
    kanjiVila: textoCurto(4).nullable().optional(),
    renegado: z.boolean().nullable().optional(),
    patente: textoCurto(60).nullable().optional(),
    clas: listaTextos(60, 20).nullable().optional(),
    claSpinOculto: textoCurto(30).nullable().optional(),
    racas: listaTextos(60, 12).nullable().optional(),
    afiliacoes: listaTextos(60, 12).nullable().optional(),
    limitBreak: limitBreakSchema.nullable().optional(),
    especialidades: listaTextos(60, 20).nullable().optional(),
    elementos: listaTextos(60, 40).nullable().optional(),
    hpAtual: numeroVital.nullable().optional(),
    hpMax: z.number().int().min(1).max(9_999_999).nullable().optional(),
    chakraAtual: numeroVital.nullable().optional(),
    chakraMax: numeroVital.nullable().optional(),
    escudoAtual: numeroVital.nullable().optional(),
    escudoMax: numeroVital.nullable().optional(),
    statusTexto: textoCurto(80).nullable().optional(),
    statusTags: listaTextos(40, 12).nullable().optional(),
    atributos: atributosSchema.nullable().optional(),
    especiais: z.array(especialSchema).max(60).nullable().optional(),
    honras: z.array(honraSchema).max(60).nullable().optional(),
  })
  .strict();

/** Remove chaves nulas/indefinidas para manter o JSONB enxuto no banco. */
export function limparStaffFichaOverrides(entrada: StaffFichaOverrides): StaffFichaOverrides {
  const out: StaffFichaOverrides = {};
  const setStr = (k: "nome" | "vila" | "kanjiVila" | "patente" | "statusTexto" | "claSpinOculto") => {
    const v = entrada[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  };
  setStr("nome");
  setStr("vila");
  setStr("kanjiVila");
  setStr("patente");
  setStr("statusTexto");
  setStr("claSpinOculto");

  if (typeof entrada.renegado === "boolean") out.renegado = entrada.renegado;

  const setList = (k: "clas" | "racas" | "afiliacoes" | "especialidades" | "elementos" | "statusTags") => {
    const v = entrada[k];
    if (Array.isArray(v)) {
      const limpos = [...new Set(v.map((s) => s.trim()).filter(Boolean))];
      out[k] = limpos;
    }
  };
  setList("clas");
  setList("racas");
  setList("afiliacoes");
  setList("especialidades");
  setList("elementos");
  setList("statusTags");

  if (entrada.limitBreak) {
    out.limitBreak = entrada.limitBreak.ativo
      ? { ativo: true, nome: entrada.limitBreak.nome.trim(), selo: entrada.limitBreak.selo.trim() }
      : { ativo: false };
  }

  for (const k of ["hpAtual", "hpMax", "chakraAtual", "chakraMax", "escudoAtual", "escudoMax"] as const) {
    const v = entrada[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.trunc(v);
  }

  if (entrada.atributos && typeof entrada.atributos === "object") {
    const atr: Partial<Record<AtributoId, number>> = {};
    for (const id of ATRIBUTOS_IDS) {
      const v = entrada.atributos[id];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 5) {
        atr[id] = Math.round(v * 2) / 2;
      }
    }
    if (Object.keys(atr).length > 0) out.atributos = atr;
  }

  if (Array.isArray(entrada.especiais)) {
    const vistos = new Set<string>();
    const limpos: EspecialOverride[] = [];
    for (const item of entrada.especiais) {
      const categoria = item.categoria.trim();
      const nome = item.nome.trim();
      if (!categoria || !nome) continue;
      const chave = `${categoria.toLowerCase()}::${nome.toLowerCase()}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      limpos.push({ categoria, nome });
    }
    out.especiais = limpos;
  }

  if (Array.isArray(entrada.honras)) {
    const vistos = new Set<string>();
    const limpos: HonraOverride[] = [];
    for (const item of entrada.honras) {
      const nome = item.nome.trim();
      if (!nome) continue;
      const chave = `${item.tipo}::${nome.toLowerCase()}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      limpos.push({ tipo: item.tipo, nome });
    }
    out.honras = limpos;
  }

  return out;
}

/** Lê com segurança o JSONB do banco sem falhar caso haja dados antigos ou parciais. */
export function normalizarStaffFichaOverrides(raw: unknown): StaffFichaOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const parsed = staffFichaOverridesSchema.safeParse(raw);
  if (parsed.success) return limparStaffFichaOverrides(parsed.data);

  // Fallback campo a campo caso apenas uma chave seja inválida.
  const obj = raw as Record<string, unknown>;
  const parcial: StaffFichaOverrides = {};
  const campos = staffFichaOverridesSchema.shape;
  for (const chave of Object.keys(campos) as Array<keyof StaffFichaOverrides>) {
    if (!(chave in obj)) continue;
    const r = campos[chave].safeParse(obj[chave]);
    if (r.success && r.data !== undefined && r.data !== null) {
      (parcial as Record<string, unknown>)[chave] = r.data;
    }
  }
  return limparStaffFichaOverrides(parcial);
}

export function temQualquerOverride(overrides?: StaffFichaOverrides | null): boolean {
  if (!overrides) return false;
  return Object.keys(overrides).length > 0;
}
