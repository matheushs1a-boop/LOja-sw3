import { redirect } from "next/navigation";

// Cupons virou uma categoria da aba Moderação; o endereço antigo continua valendo.
export default function CuponsAntigo() {
  redirect("/admin/moderacao/cupons");
}
