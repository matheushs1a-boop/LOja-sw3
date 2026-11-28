export function AtmosphereLayer() {
  return (
    <div className="amb-layer amb-atmosphere" aria-hidden="true">
      {/* Céu noturno profundo com leve clarão rubro no horizonte */}
      <div className="amb-sky" />
      {/* Padrão japonês tradicional Seigaiha (ondas) em baixíssima opacidade */}
      <div className="amb-seigaiha" />
      {/* Granulação sutil de papel Washi */}
      <div className="amb-washi-grain" />
    </div>
  );
}
