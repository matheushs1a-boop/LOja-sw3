import dados from "@/data/giros.json";
import type { Raridade } from "@/types";

export type TipoGiro = keyof typeof dados;

export interface OpcaoGiro {
  id: string;
  nome: string;
  peso: number;
  imagem: string;
  raridade?: Raridade;
  /** Opção sem imagem (alguns clãs do Spin de Clãs): emblema com letra na cor do clã. */
  cor?: string;
  emblema?: string;
}

export const GIROS = dados as Record<TipoGiro, {
  item: string;
  titulo: string;
  opcoes: OpcaoGiro[];
}>;

export function tipoGiroDoItem(id?: string | null): TipoGiro | undefined {
  return (Object.keys(GIROS) as TipoGiro[]).find((tipo) => GIROS[tipo].item === id);
}
