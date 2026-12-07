import { redirect } from "next/navigation";

// O Spin de Clãs abre na mesma roleta dos outros giros, no inventário do Meu ninja.
export default function SpinPage() {
  redirect("/perfil?girar=clas");
}
