import "server-only";
import { after } from "next/server";

export type EventoWebhookDiscord =
  | "compra"
  | "missao_entregue"
  | "ajuste_ryo_grande"
  | "preco_derrubado"
  | "mural_denuncia";

interface PayloadWebhook {
  tipo: EventoWebhookDiscord;
  titulo: string;
  descricao: string;
  campos?: { name: string; value: string; inline?: boolean }[];
}

const COR_EMBED: Record<EventoWebhookDiscord, number> = {
  compra: 0xf4641e,
  missao_entregue: 0x0a64c3,
  ajuste_ryo_grande: 0x8a6510,
  preco_derrubado: 0xdb241c,
  mural_denuncia: 0x6b3fa0,
};

/**
 * Envia aviso operacional para o webhook do Discord da Staff.
 * Usa apenas variável de ambiente do servidor (DISCORD_STAFF_WEBHOOK_URL),
 * tenta até 2 vezes com timeout curto e nunca trava a ação do jogador.
 */
export function notificarDiscordStaff(payload: PayloadWebhook): void {
  const url = process.env.DISCORD_STAFF_WEBHOOK_URL;
  if (!url) return;

  const body = JSON.stringify({
    embeds: [
      {
        title: payload.titulo,
        description: payload.descricao,
        color: COR_EMBED[payload.tipo],
        fields: payload.campos ?? [],
        timestamp: new Date().toISOString(),
        footer: { text: "Loja SW3 · Notificação automática" },
      },
    ],
  });

  const enviar = async () => {
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) return;
      } catch {
        // Silencioso: nunca bloqueia ou quebra a ação principal do jogador
      }
      if (tentativa === 0) await new Promise((r) => setTimeout(r, 600));
    }
  };

  // after() roda depois da resposta, mas mantém o Worker vivo (waitUntil) até o envio
  // terminar — sem ele, o Cloudflare pode cortar o fetch. Fora de uma requisição,
  // after() lança erro: aí cai no envio solto antigo.
  try {
    after(enviar);
  } catch {
    void enviar();
  }
}
