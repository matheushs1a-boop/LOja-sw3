import type { Metadata } from "next";
import { carregarCargosDoMural } from "@/lib/supabase/bootstrap";
import { NovoAnuncioCliente } from "./NovoAnuncioCliente";

export const metadata: Metadata = {
  title: "Novo anúncio",
  description: "Publique uma venda, troca, procura ou aviso no Mural da Vila.",
};

export default async function NovoAnuncioPage() {
  return <NovoAnuncioCliente cargos={await carregarCargosDoMural()} />;
}
