import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";
import { SpinClas } from "@/components/spin/SpinClas";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import { lerEstadoSpin, type ClaSpin } from "@/lib/spin-clas";

// Estado do jogador muda a cada spin: nunca gerar no build.
export const dynamic = "force-dynamic";

function Aviso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Spin de Clãs</NarutoText>
        </h1>
      </div>
      <div className="panel spn-aviso">
        <h2>
          <NarutoText>{titulo}</NarutoText>
        </h2>
        {children}
      </div>
    </section>
  );
}

export default async function SpinPage() {
  if (!supabaseConfigurado()) {
    return <Aviso titulo="Indisponível">O Spin de Clãs precisa do banco conectado.</Aviso>;
  }
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return (
      <Aviso titulo="Entre para girar">
        <p>Entre com o Discord para abrir o Tubo de Células e sortear o clã do seu ninja.</p>
        <Link className="btn" href="/auth/discord?next=/spin">
          <NarutoText>Entrar com Discord</NarutoText>
        </Link>
      </Aviso>
    );
  }

  const [clasRes, estadoRes] = await Promise.all([
    supabase.from("spin_clas").select("id, nome, cor, icone, peso, ativo").eq("ativo", true).order("id"),
    supabase.rpc("spin_cla_estado"),
  ]);
  if (clasRes.error || estadoRes.error) {
    const naoAtivado = [clasRes.error?.code, estadoRes.error?.code].some((c) => c === "42P01" || c === "PGRST202" || c === "PGRST205");
    return (
      <Aviso titulo={naoAtivado ? "Em breve" : "Não deu para carregar"}>
        <p>
          {naoAtivado
            ? "O Spin de Clãs ainda está sendo preparado pela staff."
            : "Falha ao falar com o servidor. Confira a internet e recarregue a página."}
        </p>
      </Aviso>
    );
  }

  return <SpinClas clas={(clasRes.data ?? []) as ClaSpin[]} estadoInicial={lerEstadoSpin(estadoRes.data)} />;
}
