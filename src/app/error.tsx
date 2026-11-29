"use client";

import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="panel" style={{ maxWidth: 560, margin: "24px auto" }}>
      <h1 style={{ fontSize: "1.8rem", marginBottom: 8 }}>
        <NarutoText>Algo deu errado no pergaminho</NarutoText>
      </h1>
      <p style={{ color: "var(--text-2)", marginBottom: 16 }}>
        Ocorreu uma falha inesperada ao carregar esta página. Tente novamente ou
        volte para a vitrine da loja.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="btn" onClick={() => reset()}>
          <NarutoText>Tentar de novo</NarutoText>
        </button>
        <Link href="/loja" className="btn sec">
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </div>
    </section>
  );
}
