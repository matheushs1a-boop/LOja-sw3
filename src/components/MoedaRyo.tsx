/** Ícone da moeda S Ryō (igual ao protótipo loja-sw3.html). */
export function MoedaRyo({ token = false }: { token?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={token ? "/arte/s-token.webp" : "/arte/s-ryo.webp"}
      alt=""
      aria-hidden="true"
      className="sryo-ic"
      width={20}
      height={20}
      decoding="async"
    />
  );
}

/**
 * Ícone da moeda Ryō do bot (nota verde, `player_vars.vars->>'ryo'`). É outra moeda:
 * nunca use para S Ryō nem para S Token, e nunca troque estes ícones entre si.
 */
export function MoedaRyoBot({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/arte/ryo.webp"
      alt=""
      aria-hidden="true"
      className={`ryo-bot-ic${className ? ` ${className}` : ""}`}
      width={22}
      height={22}
      decoding="async"
    />
  );
}
