import { Suspense } from "react";
import type { Metadata } from "next";
import { NarutoText } from "@/components/NarutoText";
import { CatalogoGolpes } from "@/components/golpes/CatalogoGolpes";
import catalogo from "@/data/golpes/catalogo.json";
import type { EstiloResumo } from "@/lib/golpes";

export const metadata: Metadata = {
  title: "Golpes",
  description: "Todos os estilos de luta do Shinobi World 3, com os golpes, o dano e o gasto de cada um.",
};

export default function GolpesPage() {
  const estilos = catalogo as EstiloResumo[];
  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Golpes</NarutoText>
        </h1>
        <p>Os estilos do bot com o dano, o gasto e o GIF de cada golpe. Abra um estilo para ver a wiki completa.</p>
      </div>
      <Suspense fallback={<p className="gp-res">Carregando estilos…</p>}>
        <CatalogoGolpes estilos={estilos} />
      </Suspense>
    </section>
  );
}
