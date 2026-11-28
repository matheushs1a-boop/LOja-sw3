export function AmbientLighting() {
  return (
    <div className="amb-layer amb-lighting" aria-hidden="true">
      <div className="amb-glow amb-glow-tl" />
      <div className="amb-glow amb-glow-tr" />
      <div className="amb-glow amb-glow-br" />
      <div className="amb-vignette" />
    </div>
  );
}
