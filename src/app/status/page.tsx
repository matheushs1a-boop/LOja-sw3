import type { Metadata } from "next";
import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatarDataBrasilia } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Status do sistema",
  robots: { index: false, follow: false },
};

export default async function StatusPage() {
  const supabaseConfigurado = isSupabaseConfigured();
  let bancoOk = false;
  let latenciaMs: number | null = null;

  if (supabaseConfigurado) {
    const inicio = Date.now();
    try {
      const supabase = await createServerSupabase();
      const { error } = await supabase
        .from("loja_config")
        .select("id")
        .limit(1);
      bancoOk = !error;
      latenciaMs = Date.now() - inicio;
    } catch {
      bancoOk = false;
    }
  }

  const commit =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "desenvolvimento-local";

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Status do sistema</NarutoText>
        </h1>
        <p>Verificação rápida de saúde da aplicação e do banco de dados.</p>
      </div>

      <div className="panel" style={{ maxWidth: 640, display: "grid", gap: 12 }}>
        <dl className="ledger recibo">
          <div>
            <dt>Aplicação</dt>
            <dd className="ok">Operacional</dd>
          </div>
          <div>
            <dt>Banco de dados (Supabase)</dt>
            <dd className={bancoOk ? "ok" : supabaseConfigurado ? "neg" : ""}>
              {!supabaseConfigurado
                ? "Modo demonstração local (sem .env)"
                : bancoOk
                  ? `Conectado (${latenciaMs ?? 0} ms)`
                  : "Indisponível"}
            </dd>
          </div>
          <div>
            <dt>Versão / Commit</dt>
            <dd>{commit}</dd>
          </div>
          <div>
            <dt>Horário do servidor (Brasília)</dt>
            <dd>{formatarDataBrasilia(new Date())}</dd>
          </div>
        </dl>

        <div>
          <Link href="/loja" className="btn sec sm">
            ← Voltar para a loja
          </Link>
        </div>
      </div>
    </section>
  );
}
