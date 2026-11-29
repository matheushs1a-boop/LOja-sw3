import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export default function NotFound() {
  return (
    <section
      className="panel"
      style={{ maxWidth: 560, margin: "24px auto", textAlign: "center" }}
    >
      <div
        aria-hidden="true"
        style={{
          width: 84,
          height: 84,
          margin: "0 auto 14px",
          borderRadius: 16,
          border: "3px solid var(--ol)",
          boxShadow: "4px 4px 0 var(--sombra)",
          background: "var(--creme)",
          display: "grid",
          placeItems: "center",
          fontSize: "2.2rem",
          fontWeight: 800,
          color: "#2B1505",
        }}
      >
        迷
      </div>
      <h1 style={{ fontSize: "2rem", marginBottom: 8 }}>
        <NarutoText>Ninja perdido no pergaminho</NarutoText>
      </h1>
      <p style={{ color: "var(--text-2)", marginBottom: 18 }}>
        A rota que você tentou abrir não existe ou foi movida. Volte para a
        vitrine da Loja SW3 para continuar sua jornada.
      </p>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        <Link href="/loja" className="btn">
          <NarutoText>Ir para a loja</NarutoText>
        </Link>
        <Link href="/missoes" className="btn sec">
          <NarutoText>Ver missões</NarutoText>
        </Link>
      </div>
    </section>
  );
}
