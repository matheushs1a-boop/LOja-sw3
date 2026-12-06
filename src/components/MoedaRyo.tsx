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
