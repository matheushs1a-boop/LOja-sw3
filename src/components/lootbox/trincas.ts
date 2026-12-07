/**
 * Rachaduras procedurais da esfera (viewBox 0..100). Cada chamada gera um desenho novo:
 * galhos que saem do ponto de impacto com ângulos e comprimentos aleatórios e às vezes se
 * dividem. `nivel` (1, 2, 3…) deixa as fendas mais longas e numerosas.
 */
export function gerarTrincas(nivel: number, impacto?: { x: number; y: number }): string[] {
  const cx = impacto?.x ?? 50 + (Math.random() - 0.5) * 24;
  const cy = impacto?.y ?? 50 + (Math.random() - 0.5) * 24;
  const caminhos: string[] = [];
  const galhos = 2 + Math.min(3, nivel) + Math.floor(Math.random() * 2);
  const base = Math.random() * Math.PI * 2;
  for (let g = 0; g < galhos; g++) {
    const ang = base + (g / galhos) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
    galho(cx, cy, ang, 14 + nivel * 7 + Math.random() * 10, 4 + Math.min(nivel, 3), caminhos, 0);
  }
  return caminhos;
}

function galho(x: number, y: number, ang: number, compr: number, passos: number, saida: string[], prof: number) {
  let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
  let a = ang;
  const passo = compr / passos;
  for (let i = 0; i < passos; i++) {
    a += (Math.random() - 0.5) * 0.85;
    x += Math.cos(a) * passo * (0.7 + Math.random() * 0.6);
    y += Math.sin(a) * passo * (0.7 + Math.random() * 0.6);
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
    // Bifurca de vez em quando (no máximo 2 níveis).
    if (prof < 2 && Math.random() < 0.22) {
      galho(x, y, a + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6), compr * 0.45, 2 + Math.floor(Math.random() * 2), saida, prof + 1);
    }
    if (Math.hypot(x - 50, y - 50) > 49) break; // saiu da esfera
  }
  saida.push(d);
}
