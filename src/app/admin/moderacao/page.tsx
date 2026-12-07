import { redirect } from "next/navigation";
import { CATEGORIAS_MODERACAO } from "./categorias";

export default function ModeracaoInicio() {
  redirect(CATEGORIAS_MODERACAO[0].href);
}
