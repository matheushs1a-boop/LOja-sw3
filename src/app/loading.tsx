export default function Loading() {
  return (
    <section aria-busy="true" aria-label="Carregando conteúdo">
      <div
        className="sk-manga"
        style={{ height: 110, marginBottom: 20, maxWidth: 520 }}
      />
      <div className="sw-grid">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="sk-manga" style={{ height: 220 }} />
        ))}
      </div>
    </section>
  );
}
