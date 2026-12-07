import { redirect } from "next/navigation";

// O Spin virou uma categoria da aba Moderação; o endereço antigo continua valendo.
export default function SpinAntigo() {
  redirect("/admin/moderacao/spin");
}
