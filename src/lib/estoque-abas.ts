import type { LinhaVitrine } from "@/lib/sincronizacao";

const CHAVE_RESULTADO = "sw3:ultimo-estoque-publico";
const RETER_RESULTADO_MS = 3_000;

function lerResultado(chave: string): LinhaVitrine[] | null {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_RESULTADO) ?? "null");
    return salvo?.chave === chave && salvo.expira > Date.now() && Array.isArray(salvo.linhas)
      ? salvo.linhas : null;
  } catch {
    return null;
  }
}


/** Compartilha somente leituras anônimas dos IDs públicos presentes no aviso. */
export async function lerEstoqueEntreAbas(
  endpoint: string,
  chave: string,
  signal: AbortSignal,
): Promise<LinhaVitrine[] | null> {
  if (typeof BroadcastChannel === "undefined" || !navigator.locks) return null;

  const canal = new BroadcastChannel("sw3-estoque-publico");
  let receber: ((linhas: LinhaVitrine[] | null) => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancelar = () => receber?.(null);
  const recebido = new Promise<LinhaVitrine[] | null>((resolve) => { receber = resolve; });
  canal.onmessage = ({ data }) => {
    if (data?.chave === chave && Array.isArray(data.linhas)) receber?.(data.linhas);
  };
  signal.addEventListener("abort", cancelar, { once: true });

  try {
    if (signal.aborted) return null;
    return await navigator.locks.request(`sw3-estoque:${chave}`, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        if (signal.aborted) return null;
        timer = setTimeout(cancelar, 2_500);
        return recebido;
      }
      const recente = lerResultado(chave);
      if (recente) return recente;
      const resposta = await fetch(endpoint, { credentials: "omit", cache: "no-store", signal });
      if (!resposta.ok) return null;
      const dados = await resposta.json();
      if (dados.usuarioId !== null || !Array.isArray(dados.linhas)) return null;
      if (!signal.aborted) {
        try {
          localStorage.setItem(CHAVE_RESULTADO, JSON.stringify({
            chave, linhas: dados.linhas, expira: Date.now() + RETER_RESULTADO_MS,
          }));
        } catch {
          // A leitura continua válida quando o armazenamento está indisponível.
        }
        canal.postMessage({ chave, linhas: dados.linhas });
      }
      return dados.linhas;
    });
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener("abort", cancelar);
    canal.close();
  }
}
