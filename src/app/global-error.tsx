"use client";

import { useEffect } from "react";
import { recarregarSeVersaoAntiga } from "@/lib/versao-nova";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    recarregarSeVersaoAntiga(error);
  }, [error]);

  return (
    <html lang="pt-BR" data-mode="claro">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 24,
          background: "var(--bg, #FEE8B1)",
          color: "var(--text, #2B1505)",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <main
          style={{
            maxWidth: 520,
            padding: 24,
            borderRadius: 16,
            border: "3px solid var(--ol, #2B1505)",
            boxShadow: "5px 5px 0 var(--sombra, #2B1505)",
            background: "var(--surface, #FFF6DE)",
          }}
        >
          <h1 style={{ marginTop: 0 }}>Falha temporária na Loja SW3</h1>
          <p>
            O servidor demorou para responder ou perdeu contato com o banco agora.
            Clique abaixo para recarregar a página.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              minHeight: 44,
              padding: "0 16px",
              borderRadius: 10,
              border: "2.5px solid var(--ol, #2B1505)",
              background: "var(--acc, #F4641E)",
              color: "var(--on-acc, #2B1505)",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            Recarregar página
          </button>
        </main>
      </body>
    </html>
  );
}
