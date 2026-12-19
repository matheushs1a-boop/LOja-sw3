import dados from "@/data/giros.json";
import type { Raridade } from "@/types";

export type TipoGiro = keyof typeof dados;
export type TipoGiroRoleta = Exclude<TipoGiro, "fanmade">;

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

export interface FanmadeSalva {
  codigo: string;
  nome: string;
  imagem: string;
  criadoEm: string;
}

export const GIROS = dados as Record<TipoGiro, {
  item: string;
  titulo: string;
  opcoes: OpcaoGiro[];
}>;

export const ITEM_FANMADE_ESCOLHA = GIROS.fanmade.item;
export const FANMADES_OPCOES: OpcaoGiro[] = GIROS.fanmade.opcoes;

export function tipoGiroDoItem(id?: string | null): TipoGiro | undefined {
  return (Object.keys(GIROS) as TipoGiro[]).find((tipo) => GIROS[tipo].item === id);
}

export function ehItemFanmade(id?: string | null): boolean {
  return id === ITEM_FANMADE_ESCOLHA;
}

export function ehTipoGiroRoleta(tipo?: TipoGiro | null): tipo is TipoGiroRoleta {
  return tipo === "kekkei" || tipo === "cla";
}

export function buscarOpcaoFanmade(codigo?: string | null): OpcaoGiro | undefined {
  if (!codigo) return undefined;
  const norm = codigo.trim().toLowerCase();
  return FANMADES_OPCOES.find((op) => op.id === norm);
}
