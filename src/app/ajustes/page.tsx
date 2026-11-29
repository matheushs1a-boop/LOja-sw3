"use client";

import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { AjustesTema } from "@/components/AjustesTema";
import { NarutoText } from "@/components/NarutoText";

export default function AjustesPage() {
  const {
    tema,
    modoSupabase,
    usuarioAtual,
    definirModoTema,
    definirCorTema,
    definirKana,
    restaurarTemaPadrao,
  } = useApp();

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Ajustes</NarutoText>
        </h1>
        <p>
          Personalize a aparência e o conforto da Loja SW3. As mudanças são
          aplicadas na hora e salvas para o seu perfil.
        </p>
      </div>

      <AjustesTema
        modo={tema.mode}
        cor={tema.cor}
        kanaAtivo={tema.kana !== false}
        modoSupabase={modoSupabase}
        usuarioHandle={usuarioAtual?.usuario ?? "visitante"}
        onModoChange={definirModoTema}
        onCorChange={definirCorTema}
        onKanaChange={definirKana}
        onRestaurar={restaurarTemaPadrao}
      />

      <div style={{ marginTop: 18 }}>
        <Link href="/loja" className="btn sec sm">
          ← Voltar para a loja
        </Link>
      </div>
    </section>
  );
}
