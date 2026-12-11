"use client";

import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { AjustesTema } from "@/components/AjustesTema";
import { AjustesSons } from "@/components/AjustesSons";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { UsarComoApp } from "@/components/UsarComoApp";

export default function AjustesPage() {
  const {
    tema,
    usuarioAtual,
    definirModoTema,
    definirCorTema,
    definirKana,
    definirNivelTema,
    restaurarTemaPadrao,
  } = useApp();

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Ajustes</NarutoText>
        </h1>
        <p>
          Personalize a aparência e o som da Loja SW3. As mudanças são aplicadas na hora e
          salvas neste navegador.
        </p>
      </div>

      <AjustesTema
        modo={tema.mode}
        cor={tema.cor}
        kanaAtivo={tema.kana !== false}
        usuarioHandle={usuarioAtual?.usuario ?? "visitante"}
        onModoChange={definirModoTema}
        onCorChange={definirCorTema}
        onKanaChange={definirKana}
        nivel={tema.nivel ?? "harmonica"}
        onNivelChange={definirNivelTema}
        onRestaurar={restaurarTemaPadrao}
      />

      <div style={{ marginTop: 18 }}>
        <AjustesSons />
      </div>

      <UsarComoApp />

      <div style={{ marginTop: 18 }}>
        <Link href="/loja" className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </div>
    </section>
  );
}
