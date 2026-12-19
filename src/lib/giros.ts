import dados from "@/data/giros.json";
import type { Raridade } from "@/types";

export type TipoGiro = keyof typeof dados;
export type TipoEscolhaDireta = "fanmade" | "cla";
export type TipoGiroRoleta = Exclude<TipoGiro, TipoEscolhaDireta>;

export interface OpcaoGiro {
  id: string;
  nome: string;
  peso: number;
  imagem: string;
  raridade?: Raridade;
  /** Opção sem imagem (clãs do Spin de Clãs): emblema com letra na cor do clã. */
  cor?: string;
  emblema?: string;
}

export interface EscolhaSalva {
  codigo: string;
  nome: string;
  imagem: string;
  criadoEm: string;
}

export type FanmadeSalva = EscolhaSalva;

export const GIROS = dados as Record<TipoGiro, {
  item: string;
  titulo: string;
  opcoes: OpcaoGiro[];
}>;

export const ITEM_FANMADE_ESCOLHA = GIROS.fanmade.item;
export const ITEM_CLA_ESCOLHA = GIROS.cla.item;
export const FANMADES_OPCOES: OpcaoGiro[] = GIROS.fanmade.opcoes;
export const CLAS_OPCOES: OpcaoGiro[] = GIROS.cla.opcoes;

export function tipoGiroDoItem(id?: string | null): TipoGiro | undefined {
  return (Object.keys(GIROS) as TipoGiro[]).find((tipo) => GIROS[tipo].item === id);
}

export function ehItemFanmade(id?: string | null): boolean {
  return id === ITEM_FANMADE_ESCOLHA;
}

export function ehItemClaEscolha(id?: string | null): boolean {
  return id === ITEM_CLA_ESCOLHA;
}

export function tipoEscolhaDoItem(id?: string | null): TipoEscolhaDireta | undefined {
  if (id === ITEM_FANMADE_ESCOLHA) return "fanmade";
  if (id === ITEM_CLA_ESCOLHA) return "cla";
  return undefined;
}

export function ehTipoGiroRoleta(tipo?: TipoGiro | null): tipo is TipoGiroRoleta {
  return tipo === "kekkei";
}

export function buscarOpcaoFanmade(codigo?: string | null): OpcaoGiro | undefined {
  if (!codigo) return undefined;
  const norm = codigo.trim().toLowerCase();
  return FANMADES_OPCOES.find((op) => op.id === norm);
}

export function buscarOpcaoCla(codigo?: string | null): OpcaoGiro | undefined {
  if (!codigo) return undefined;
  const norm = codigo.trim().toLowerCase();
  return CLAS_OPCOES.find((op) => op.id === norm);
}

export function buscarOpcaoEscolha(
  tipo: TipoEscolhaDireta,
  codigo?: string | null,
): OpcaoGiro | undefined {
  return tipo === "fanmade" ? buscarOpcaoFanmade(codigo) : buscarOpcaoCla(codigo);
}
