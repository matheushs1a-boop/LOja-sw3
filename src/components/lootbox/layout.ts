/** Posições orgânicas das esferas (sem grade), dentro da área livre da tela. */
export interface PosEsfera {
  x: number;
  y: number;
  /** diâmetro em px */
  d: number;
}

export function calcularLayout(n: number, w: number, h: number, topo: number, base: number, semente: number): PosEsfera[] {
  const rnd = aleatorio(semente);
  const areaH = Math.max(160, h - topo - base);
  const cx = w / 2;
  const cy = topo + areaH / 2;
  const menor = Math.min(w, areaH);
  // Diâmetro base cai conforme a quantidade de esferas.
  const d0 = Math.max(64, Math.min(138, menor * (n <= 3 ? 0.3 : n <= 5 ? 0.24 : 0.2)));
  const pos: PosEsfera[] = [];
  const ouro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const r = n === 1 ? 0 : Math.sqrt((i + 0.6) / n) * menor * 0.36;
    const a = i * ouro + rnd() * 0.6;
    pos.push({
      x: cx + Math.cos(a) * r * (w > areaH ? 1.35 : 1) + (rnd() - 0.5) * 14,
      y: cy + Math.sin(a) * r + (rnd() - 0.5) * 14,
      d: d0 * (0.8 + rnd() * 0.28),
    });
  }
  // Afasta as que se encostam e mantém tudo na área livre.
  for (let it = 0; it < 40; it++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos[i], b = pos[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const min = (a.d + b.d) / 2 + 22;
        if (dist < min) {
          const k = (min - dist) / 2 / dist;
          a.x -= dx * k; a.y -= dy * k;
          b.x += dx * k; b.y += dy * k;
        }
      }
    }
    for (const p of pos) {
      const m = p.d / 2 + 10;
      p.x = Math.min(w - m, Math.max(m, p.x));
      p.y = Math.min(topo + areaH - m, Math.max(topo + m, p.y));
    }
  }
  return pos;
}

function aleatorio(semente: number) {
  let s = semente >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}
