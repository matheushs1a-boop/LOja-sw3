"use client";

import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { AjustesTema } from "@/components/AjustesTema";

export default function AjustesPage() {
  const {
    tema,
    usuarioAtual,
    definirModoTema,
    definirCorDestaque,
    restaurarTemaPadrao,
  } = useApp();

  return (
    <section>
      <div className="ph">
        <h1>Ajustes</h1>
        <p>
          Personalize a aparência da Loja SW3. As mudanças são aplicadas na hora
          e salvas para o seu perfil.
        </p>
      </div>

      <AjustesTema
        modo={tema.mode}
        destaque={tema.accent}
        usuarioHandle={usuarioAtual.usuario}
        onModoChange={definirModoTema}
        onDestaqueChange={definirCorDestaque}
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
