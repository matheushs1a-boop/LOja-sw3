import "server-only";

export async function registrarSincronizacao(escopo: string, resposta: Response, inicio: number) {
  // O clone mede o JSON da aplicação. A compressão e o faturamento ocorrem fora daqui.
  const duracaoMs = Math.round(performance.now() - inicio);
  const snapshotReutilizado = resposta.headers.get("Server-Timing") === "snapshot;desc=hit";
  try {
    const bytes = await resposta.clone().arrayBuffer();
    console.info(JSON.stringify({
      evento: "sincronizacao",
      origem: "loja_web",
      rota: "/api/sincronizar",
      escopo,
      status: resposta.status,
      duracaoMs,
      jsonBytes: bytes.byteLength,
      snapshotReutilizado,
      taxaAmostra: 0.01,
    }));
  } catch {
    // Uma falha de medição não interfere na resposta.
  }
}
