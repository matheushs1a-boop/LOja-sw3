"use client";

import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { AjustesTema } from "@/components/AjustesTema";
import { AjustesSons } from "@/components/AjustesSons";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { UsarComoApp } from "@/components/UsarComoApp";
import "./ajustes.css";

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
          Aparência e sons da Loja SW3. Tudo muda na hora e fica salvo neste navegador.
        </p>
      </div>

      <div className="aj-layout">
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

        <AjustesSons />

        <div className="aj-area-app">
          <UsarComoApp />
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <Link href="/loja" className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </div>
    </section>
  );
}
