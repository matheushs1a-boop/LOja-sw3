/**
 * Cena da abertura de lootbox num ÚNICO canvas, desenhado pelo loop requestAnimationFrame do
 * componente (um loop só para tudo):
 *  - escuridão por cima da parede de pedra (CSS), com "furos" de luz onde estão as esferas,
 *    para a textura só aparecer perto da luz (como na referência);
 *  - névoa escura em 2 camadas com parallax;
 *  - poeira/brasas subindo, que brilham perto das esferas e são atraídas pelo ponteiro;
 *  - rastros da órbita, fragmentos com gravidade, faíscas e ondas de choque.
 * A qualidade cai sozinha se o FPS ficar abaixo de ~45 (menos partículas, 1 camada de névoa,
 * resolução menor).
 */

export type Rgb = [number, number, number];

export interface Luz {
  x: number;
  y: number;
  /** raio da área iluminada em px */
  r: number;
  cor: Rgb;
  /** 0..2 (1 = normal) */
  forca: number;
}

interface Particula { x: number; y: number; vx: number; vy: number; t: number; fase: number; vida: number }
interface Fragmento { x: number; y: number; vx: number; vy: number; rot: number; vr: number; t: number; vida: number; tam: number; cor: Rgb; forma: number[] }
interface Faisca { x: number; y: number; vx: number; vy: number; t: number; vida: number; cor: Rgb }
interface Onda { x: number; y: number; t: number; vida: number; max: number; cor: Rgb; forte: boolean }

const TAU = Math.PI * 2;
const rgba = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

export function hexParaRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [245, 241, 230];
}

export class CenaLootbox {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private escala = 1;
  private qualidade = 2; // 2 = cheia, 1 = reduzida, 0 = mínima
  private particulas: Particula[] = [];
  private fragmentos: Fragmento[] = [];
  private faiscas: Faisca[] = [];
  private ondas: Onda[] = [];
  private rastros = new Map<number, { x: number; y: number }[]>();
  private nevoa: HTMLCanvasElement[] = [];
  private sprites = new Map<string, HTMLCanvasElement>();
  private tempo = 0;
  private fpsJanela: number[] = [];
  private ultimaQueda = 0;

  /** Luzes das esferas, atualizadas pelo componente a cada quadro. */
  luzes: Luz[] = [];
  /** -1..1: dedo/mouse/giroscópio. */
  paralaxe = { x: 0, y: 0 };
  /** Ponto que atrai as partículas (esfera sob o dedo), ou null. */
  atrator: { x: number; y: number; forca: number } | null = null;
  /** 0..1: escurece a cena em volta (antes de um prêmio raro). */
  sombra = 0;
  /** Brilho geral (entrada da cena). */
  acender = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private opcoes: { calmo: boolean; movel: boolean },
  ) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("canvas 2d indisponível");
    this.ctx = ctx;
    this.qualidade = opcoes.movel ? 1 : 2;
  }

  redimensionar(w: number, h: number) {
    this.w = w;
    this.h = h;
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
    this.escala = Math.min(dpr, this.opcoes.movel ? 1 : 1.5) * (this.qualidade === 0 ? 0.75 : 1);
    this.canvas.width = Math.round(w * this.escala);
    this.canvas.height = Math.round(h * this.escala);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (!this.nevoa.length) this.nevoa = [criarNevoa(7), criarNevoa(23)];
    this.ajustarParticulas();
  }

  private alvoParticulas() {
    const base = this.opcoes.movel ? 34 : 70;
    return this.opcoes.calmo ? 18 : [Math.round(base * 0.35), Math.round(base * 0.6), base][this.qualidade];
  }

  private ajustarParticulas() {
    const alvo = this.alvoParticulas();
    while (this.particulas.length > alvo) this.particulas.pop();
    while (this.particulas.length < alvo) this.particulas.push(this.novaParticula(true));
  }

  private novaParticula(espalhar: boolean): Particula {
    return {
      x: Math.random() * this.w,
      y: espalhar ? Math.random() * this.h : this.h + 10,
      vx: (Math.random() - 0.5) * 8,
      vy: -(6 + Math.random() * 16),
      t: 0,
      fase: Math.random() * TAU,
      vida: 1 + Math.random() * 2.2,
    };
  }

  /** Mede o FPS e baixa a qualidade quando fica abaixo de ~45 por um tempo. */
  private medir(dt: number) {
    if (dt <= 0 || dt > 0.25) return;
    this.fpsJanela.push(1 / dt);
    if (this.fpsJanela.length < 50) return;
    const media = this.fpsJanela.reduce((s, x) => s + x, 0) / this.fpsJanela.length;
    this.fpsJanela = [];
    if (media < 45 && this.qualidade > 0 && this.tempo - this.ultimaQueda > 1.5) {
      this.qualidade--;
      this.ultimaQueda = this.tempo;
      this.ajustarParticulas();
      if (this.qualidade === 0) this.redimensionar(this.w, this.h);
    }
  }

  registrarRastro(i: number, x: number, y: number) {
    const r = this.rastros.get(i) ?? [];
    r.push({ x, y });
    if (r.length > 12) r.shift();
    this.rastros.set(i, r);
  }

  limparRastros() {
    this.rastros.clear();
  }

  faiscas_(x: number, y: number, cor: Rgb, n: number, vel = 260) {
    if (this.opcoes.calmo) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const v = vel * (0.4 + Math.random());
      this.faiscas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, vida: 0.25 + Math.random() * 0.35, cor });
    }
  }

  fragmentos_(x: number, y: number, raio: number, cor: Rgb, n: number, vel = 520) {
    if (this.opcoes.calmo) return;
    const max = this.qualidade === 0 ? Math.ceil(n / 2) : n;
    for (let i = 0; i < max; i++) {
      const a = Math.random() * TAU;
      const v = vel * (0.35 + Math.random() * 0.9);
      const tam = raio * (0.08 + Math.random() * 0.14);
      this.fragmentos.push({
        x: x + Math.cos(a) * raio * 0.4,
        y: y + Math.sin(a) * raio * 0.4,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 180,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 14,
        t: 0,
        vida: 0.9 + Math.random() * 0.6,
        tam,
        cor,
        forma: [0, -1, 0.9, 0.5 + Math.random() * 0.4, -0.8, 0.6 + Math.random() * 0.3].map((k) => k * tam),
      });
    }
  }

  onda(x: number, y: number, cor: Rgb, forte = false) {
    this.ondas.push({ x, y, t: 0, vida: forte ? 1.1 : 0.75, max: Math.max(this.w, this.h) * (forte ? 0.75 : 0.45), cor, forte });
  }

  private sprite(cor: Rgb): HTMLCanvasElement {
    const chave = cor.join(",");
    let s = this.sprites.get(chave);
    if (!s) {
      s = document.createElement("canvas");
      s.width = s.height = 32;
      const c = s.getContext("2d")!;
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.25, rgba(cor, 0.85));
      g.addColorStop(1, rgba(cor, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 32, 32);
      this.sprites.set(chave, s);
    }
    return s;
  }

  desenhar(dt: number) {
    this.tempo += dt;
    this.medir(dt);
    const { ctx, w, h } = this;
    const calmo = this.opcoes.calmo;
    const t = this.tempo;
    ctx.setTransform(this.escala, 0, 0, this.escala, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);

    // 1) Escuridão sobre a pedra.
    ctx.fillStyle = `rgba(3,3,4,${(0.9 + this.sombra * 0.08).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    // 2) Luz das esferas e das ondas abre a escuridão (a pedra aparece só ali).
    const luzes = [...this.luzes];
    for (const o of this.ondas) {
      const k = o.t / o.vida;
      luzes.push({ x: o.x, y: o.y, r: 80 + o.max * k, cor: o.cor, forca: (o.forte ? 1.6 : 1) * (1 - k) });
    }
    const brilho = this.acender * (1 - this.sombra * 0.55);
    ctx.globalCompositeOperation = "destination-out";
    for (const l of luzes) {
      const r = l.r * (0.9 + 0.1 * Math.sin(t * 1.7 + l.x));
      const a = Math.min(0.96, 0.78 * l.forca * brilho);
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
      g.addColorStop(0, `rgba(0,0,0,${a.toFixed(3)})`);
      g.addColorStop(0.35, `rgba(0,0,0,${(a * 0.55).toFixed(3)})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(l.x - r, l.y - r, r * 2, r * 2);
    }

    // 3) Tinta colorida da luz sobre a pedra.
    ctx.globalCompositeOperation = "lighter";
    for (const l of luzes) {
      const r = l.r * 0.85;
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
      g.addColorStop(0, rgba(l.cor, 0.22 * l.forca * brilho));
      g.addColorStop(1, rgba(l.cor, 0));
      ctx.fillStyle = g;
      ctx.fillRect(l.x - r, l.y - r, r * 2, r * 2);
    }

    // 4) Névoa escura em 2 camadas (parallax e velocidades diferentes).
    ctx.globalCompositeOperation = "source-over";
    const camadas = this.qualidade === 0 ? 1 : 2;
    for (let i = 0; i < camadas; i++) {
      const img = this.nevoa[i];
      if (!img) continue;
      const larg = w * 1.6;
      const alt = h * 1.1;
      const vel = calmo ? 0 : i === 0 ? 9 : 20;
      const px = this.paralaxe.x * (i === 0 ? 10 : 24);
      const py = this.paralaxe.y * (i === 0 ? 6 : 14);
      const off = ((t * vel) % larg + larg) % larg;
      ctx.globalAlpha = (i === 0 ? 0.55 : 0.4) * this.acender;
      for (const dx of [-off, larg - off]) ctx.drawImage(img, dx + px - w * 0.1, py - h * 0.05, larg, alt);
    }
    ctx.globalAlpha = 1;

    // 5) Rastros da órbita.
    ctx.globalCompositeOperation = "lighter";
    this.rastros.forEach((pts, i) => {
      const cor = this.luzes[i]?.cor ?? [255, 255, 255];
      const spr = this.sprite(cor);
      pts.forEach((p, k) => {
        const f = (k + 1) / pts.length;
        const s = 6 + 22 * f;
        ctx.globalAlpha = 0.35 * f;
        ctx.drawImage(spr, p.x - s / 2, p.y - s / 2, s, s);
      });
    });
    ctx.globalAlpha = 1;

    // 6) Poeira e brasas.
    const poeira = this.sprite([255, 196, 140]);
    const px = this.paralaxe.x * 6;
    const py = this.paralaxe.y * 4;
    for (const p of this.particulas) {
      if (!calmo) {
        p.t += dt;
        if (this.atrator) {
          const dx = this.atrator.x - p.x, dy = this.atrator.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < 180 && d > 4) {
            const f = (1 - d / 180) * 90 * this.atrator.forca;
            p.vx += (dx / d) * f * dt;
            p.vy += (dy / d) * f * dt;
          }
        }
        p.vx *= 0.99;
        p.x += (p.vx + Math.sin(t * 0.8 + p.fase) * 6) * dt;
        p.y += p.vy * dt;
        p.vy += (-(6 + 10 * Math.abs(Math.sin(p.fase))) - p.vy) * 0.6 * dt;
        if (p.y < -12 || p.x < -20 || p.x > w + 20) Object.assign(p, this.novaParticula(false));
      }
      // Brilha ao passar perto de uma esfera.
      let perto = 0;
      for (const l of this.luzes) {
        const d = Math.hypot(l.x - p.x, l.y - p.y);
        if (d < l.r * 1.1) perto = Math.max(perto, 1 - d / (l.r * 1.1));
      }
      const pisca = 0.6 + 0.4 * Math.sin(t * 3 + p.fase);
      const a = (0.1 + perto * 0.75) * pisca * this.acender;
      const s = 3 + perto * 5 + Math.abs(Math.sin(p.fase)) * 2;
      ctx.globalAlpha = a;
      ctx.drawImage(poeira, p.x + px - s / 2, p.y + py - s / 2, s, s);
    }
    ctx.globalAlpha = 1;

    // 7) Ondas de choque.
    for (let i = this.ondas.length - 1; i >= 0; i--) {
      const o = this.ondas[i];
      o.t += dt;
      const k = o.t / o.vida;
      if (k >= 1) {
        this.ondas.splice(i, 1);
        continue;
      }
      const e = 1 - Math.pow(1 - k, 3);
      ctx.strokeStyle = rgba(o.cor, (1 - k) * (o.forte ? 0.9 : 0.6));
      ctx.lineWidth = (o.forte ? 10 : 6) * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(o.x, o.y, 20 + o.max * e, 0, TAU);
      ctx.stroke();
    }

    // 8) Faíscas.
    for (let i = this.faiscas.length - 1; i >= 0; i--) {
      const f = this.faiscas[i];
      f.t += dt;
      if (f.t >= f.vida) {
        this.faiscas.splice(i, 1);
        continue;
      }
      f.vy += 520 * dt;
      const x0 = f.x, y0 = f.y;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      ctx.strokeStyle = rgba([255, 255, 255], 1 - f.t / f.vida);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x0 - f.vx * 0.02, y0 - f.vy * 0.02);
      ctx.lineTo(f.x, f.y);
      ctx.stroke();
      ctx.strokeStyle = rgba(f.cor, 0.5 * (1 - f.t / f.vida));
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // 9) Fragmentos (gravidade + giro + some aos poucos).
    ctx.globalCompositeOperation = "source-over";
    for (let i = this.fragmentos.length - 1; i >= 0; i--) {
      const f = this.fragmentos[i];
      f.t += dt;
      if (f.t >= f.vida || f.y > h + 40) {
        this.fragmentos.splice(i, 1);
        continue;
      }
      f.vy += 980 * dt;
      f.vx *= 0.995;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      const a = 1 - f.t / f.vida;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.beginPath();
      ctx.moveTo(f.forma[0], f.forma[1]);
      ctx.lineTo(f.forma[2], f.forma[3]);
      ctx.lineTo(f.forma[4], f.forma[5]);
      ctx.closePath();
      ctx.globalAlpha = a;
      ctx.fillStyle = "#0b0b0c";
      ctx.fill();
      ctx.strokeStyle = rgba(f.cor, 0.9);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}

/** Textura de névoa (blobs suaves), gerada uma vez em baixa resolução e esticada. */
function criarNevoa(semente: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 192;
  const g = c.getContext("2d")!;
  let s = semente;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const x = rnd() * c.width;
    const y = c.height * (0.15 + rnd() * 0.85);
    const r = 20 + rnd() * 60;
    for (const dx of [-c.width, 0, c.width]) {
      const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      gr.addColorStop(0, "rgba(70,68,74,0.16)");
      gr.addColorStop(1, "rgba(70,68,74,0)");
      g.fillStyle = gr;
      g.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  }
  return c;
}
