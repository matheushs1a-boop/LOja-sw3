export function ToriiLayer() {
  return (
    <div className="amb-layer amb-torii" aria-hidden="true">
      <div className="amb-torii-glow" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/ambient/torii-bottom-right.webp"
        alt=""
        className="amb-torii-img"
        decoding="async"
      />
    </div>
  );
}
