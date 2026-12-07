/**
 * Motor procedural da fenda viva da Garganta.
 *
 * Dois canvases:
 *  - `tinta` acumula os traços (rabiscos, rachaduras, linhas verticais, elipses). Cada frame só
 *    acrescenta os traços novos; nada é redesenhado.
 *  - `viva` é leve e redesenhado a cada frame: o vazio pálido que abre e respira, o eixo que treme
 *    e os fios que se agitam. Fica por baixo da tinta.
 *
 * Tudo é determinístico a partir de (semente, tempo): ao voltar na mesma sessão, o motor
 * "avança rápido" até o tempo salvo e o desenho é o mesmo.
 */

export const T_MAXIMO = 150; // segundos: depois disso a fenda só respira.
const PASSO = 1 / 30; // simulação em passos fixos (determinística).

type Rng = () => number;

function mulberry32(semente: number): Rng {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const suave = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** Quanto de cada efeito já existe no tempo t (0..1). Crescimento contínuo, sem pulos. */
export function progresso(t: number) {
  const racha = suave(10, 30, t);
  const massa = suave(12, 60, t) * 0.35 + suave(30, 120, t) * 0.65;
  const abertura = suave(30, 60, t) * 0.35 + suave(60, T_MAXIMO, t) * 0.65;
  const fundo = suave(30, 60, t);
  const denso = suave(60, 120, t);
  const respira = suave(110, T_MAXIMO, t);
  const estagio = t < 10 ? 1 : t < 30 ? 2 : t < 60 ? 3 : t < 120 ? 4 : 5;
  return { racha, massa, abertura, fundo, denso, respira, estagio };
}

interface Bloco {
  x0: number;
  x1: number;
  h: number; // meia-altura máxima da massa de rabiscos
}

interface Crescente {
  x: number;
  y: number;
  dir: number; // ângulo
  restante: number;
  largura: number;
  cor: string;
  ramifica: number;
  jitter: number;
}

interface Fio {
  bloco: number;
  x: number;
  lado: -1 | 1;
  base: number;
  fase: number;
  freq: number;
  limiar: number;
  largura: number;
}

export interface OpcoesMotor {
  largura: number; // px CSS
  altura: number; // px CSS do canvas inteiro
  eixoY: number; // px CSS
  faixa: number; // altura da faixa da fenda (limite da abertura)
  dpr: number;
  semente: number;
}

export class MotorFenda {
  private o: OpcoesMotor;
  private tinta: CanvasRenderingContext2D;
  private viva: CanvasRenderingContext2D;
  private rng: Rng;
  private blocos: Bloco[] = [];
  private abertoMax!: Float32Array; // meia-abertura máxima do vazio por amostra
  private ruido!: Float32Array;
  private amostraX!: Float32Array;
  private fios: Fio[] = [];
  private crescendo: Crescente[] = [];
  private grao: CanvasPattern | null = null;
  private simT = 0;
  private nRabiscos = 0;
  private nVerticais = 0;
  private nRachas = 0;
  private nElipses = 0;
  private escala: number;
  private limites: { rabiscos: number; verticais: number; rachas: number; fios: number };
  private qualidadeBaixa = false;
  private frame = 0;

  constructor(tinta: HTMLCanvasElement, viva: HTMLCanvasElement, o: OpcoesMotor) {
    this.o = o;
    const ct = tinta.getContext("2d");
    const cv = viva.getContext("2d");
    if (!ct || !cv) throw new Error("canvas 2d indisponível");
    this.tinta = ct;
    this.viva = cv;
    for (const [c, ctx] of [
      [tinta, ct],
      [viva, cv],
    ] as const) {
      c.width = Math.round(o.largura * o.dpr);
      c.height = Math.round(o.altura * o.dpr);
      ctx.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    this.rng = mulberry32(o.semente);
    // Celular: menos traços, proporcional à largura.
    this.escala = Math.min(1, Math.max(0.32, o.largura / 1280));
    this.limites = {
      rabiscos: Math.round(4600 * this.escala),
      verticais: Math.max(14, Math.round(72 * this.escala)),
      rachas: Math.max(6, Math.round(26 * this.escala)),
      fios: Math.max(36, Math.round(170 * this.escala)),
    };
    this.montarForma();
    this.montarGrao();
  }

  /** Reduz o trabalho por frame quando o FPS cai. */
  reduzirQualidade() {
    if (this.qualidadeBaixa) return;
    this.qualidadeBaixa = true;
    this.limites.rabiscos = Math.round(this.limites.rabiscos * 0.6);
    this.limites.fios = Math.round(this.limites.fios * 0.5);
  }

  private montarForma() {
    const { largura, faixa } = this.o;
    const x0 = largura * 0.05;
    const x1 = largura * 0.95;
    const nb = Math.round(Math.min(90, Math.max(16, largura / 15)));
    const passo = (x1 - x0) / nb;
    for (let i = 0; i < nb; i++) {
      const xn = (i + 0.5) / nb;
      const envelope = Math.pow(Math.sin(Math.PI * xn), 0.55);
      // Alturas variadas, como prédios de uma cidade ou um gráfico de áudio.
      const pico = this.rng() < 0.18 ? 1 : 0.25 + 0.75 * Math.pow(this.rng(), 1.4);
      this.blocos.push({
        x0: x0 + i * passo,
        x1: x0 + (i + 1) * passo + passo * 0.4 * this.rng(),
        h: faixa * 0.46 * envelope * pico,
      });
    }
    const amostras = Math.max(40, Math.round((x1 - x0) / 5));
    this.amostraX = new Float32Array(amostras + 1);
    this.abertoMax = new Float32Array(amostras + 1);
    this.ruido = new Float32Array(amostras + 1);
    for (let i = 0; i <= amostras; i++) {
      const x = x0 + ((x1 - x0) * i) / amostras;
      this.amostraX[i] = x;
      // Blocos de alturas diferentes ("cidade"/gráfico de áudio): o vazio segue o bloco da posição.
      const bi = Math.min(nb - 1, Math.max(0, Math.floor((x - x0) / passo)));
      this.abertoMax[i] = Math.min(faixa * 0.44, this.blocos[bi].h * 0.7);
      this.ruido[i] = this.rng();
    }
    // Suaviza só um pouco os degraus entre blocos.
    const suav = Float32Array.from(this.abertoMax);
    for (let i = 1; i < amostras; i++) suav[i] = (this.abertoMax[i - 1] + this.abertoMax[i] * 2 + this.abertoMax[i + 1]) / 4;
    this.abertoMax = suav;
    // Âncoras dos fios nas bordas da massa.
    for (let i = 0; i < 260; i++) {
      const bi = Math.floor(this.rng() * this.blocos.length);
      const b = this.blocos[bi];
      this.fios.push({
        bloco: bi,
        x: b.x0 + (b.x1 - b.x0) * this.rng(),
        lado: this.rng() < 0.5 ? -1 : 1,
        base: (8 + this.rng() * 34) * (0.6 + this.escala * 0.4),
        fase: this.rng() * Math.PI * 2,
        freq: 0.6 + this.rng() * 1.8,
        limiar: this.rng(),
        largura: 0.35 + this.rng() * 0.55,
      });
    }
  }

  private montarGrao() {
    if (typeof document === "undefined") return;
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 150 + Math.random() * 105;
      img.data[i] = v;
      img.data[i + 1] = v - 4;
      img.data[i + 2] = v - 12;
      img.data[i + 3] = 70 + Math.random() * 90;
    }
    ctx.putImageData(img, 0, 0);
    this.grao = this.viva.createPattern(c, "repeat");
  }

  private alturaMassa(b: Bloco, massa: number) {
    return Math.max(1.5, b.h * massa);
  }

  /** Avança a simulação até o tempo t, desenhando só os traços novos na tinta. */
  avancar(t: number) {
    const alvo = Math.min(t, T_MAXIMO);
    while (this.simT + PASSO <= alvo) {
      this.simT += PASSO;
      this.passo(this.simT);
    }
  }

  private passo(t: number) {
    const p = progresso(t);
    const { eixoY, largura } = this.o;
    const ctx = this.tinta;
    const r = this.rng;

    // 1) Rabiscos de tinta preta na massa (e pelos nas bordas).
    const alvoRabiscos = Math.floor(this.limites.rabiscos * (p.massa * 0.92 + p.racha * 0.08));
    let orcamento = 45;
    while (this.nRabiscos < alvoRabiscos && orcamento-- > 0) {
      this.nRabiscos++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      const h = this.alturaMassa(b, p.massa);
      const borda = r() < 0.4;
      let x = b.x0 + (b.x1 - b.x0) * r();
      // Fios de tinta: traços longos quase verticais, emaranhados; nas bordas viram "pelos".
      let y = borda ? eixoY + (r() < 0.5 ? -h : h) * (0.75 + r() * 0.3) : eixoY + (r() * 2 - 1) * h;
      const pontos = 6 + Math.floor(r() * 10);
      const limite = h * (borda ? 1.32 : 1.08);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < pontos; k++) {
        x += (r() * 2 - 1) * 2.6;
        y += (r() * 2 - 1) * (borda ? 9 : 7);
        y = Math.min(eixoY + limite, Math.max(eixoY - limite, y));
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(6, 5, 5, ${0.45 + r() * 0.45})`;
      ctx.lineWidth = 0.4 + r() * 0.9;
      ctx.stroke();
    }

    // 2) Linhas verticais finas rachando para cima e para baixo (crescem como tinta).
    const alvoVert = Math.floor(this.limites.verticais * p.racha * (0.35 + 0.65 * Math.max(p.massa, p.denso)));
    while (this.nVerticais < alvoVert) {
      this.nVerticais++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      const x = b.x0 + (b.x1 - b.x0) * r();
      const sobe = r() < 0.62;
      this.crescendo.push({
        x,
        y: eixoY,
        dir: sobe ? -Math.PI / 2 : Math.PI / 2,
        restante: sobe ? eixoY * (0.35 + r() * 0.62) : (this.o.altura - eixoY) * (0.5 + r() * 0.5),
        largura: 0.4 + r() * 0.5,
        cor: `rgba(226, 222, 212, ${0.16 + r() * 0.2})`,
        ramifica: 0,
        jitter: 0.4,
      });
    }

    // 3) Rachaduras finas se espalhando pelo fundo escuro.
    const alvoRachas = Math.floor(this.limites.rachas * p.fundo);
    while (this.nRachas < alvoRachas) {
      this.nRachas++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      const sobe = r() < 0.6;
      const h = this.alturaMassa(b, p.massa);
      this.crescendo.push({
        x: b.x0 + (b.x1 - b.x0) * r(),
        y: eixoY + (sobe ? -h : h),
        dir: (sobe ? -Math.PI / 2 : Math.PI / 2) + (r() * 2 - 1) * 0.9,
        restante: 30 + r() * Math.min(160, eixoY * 0.8),
        largura: 0.5 + r() * 0.4,
        cor: `rgba(200, 195, 184, ${0.12 + r() * 0.14})`,
        ramifica: 0.06,
        jitter: 0.55,
      });
    }

    // 4) Elipses finas, quase invisíveis, em volta.
    const alvoElipses = Math.floor(6 * p.denso);
    while (this.nElipses < alvoElipses) {
      this.nElipses++;
      ctx.beginPath();
      ctx.ellipse(
        largura * (0.5 + (r() * 2 - 1) * 0.18),
        eixoY + (r() * 2 - 1) * 6,
        largura * (0.18 + r() * 0.34),
        this.o.faixa * (0.5 + r() * 1.6),
        (r() * 2 - 1) * 0.05,
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = `rgba(232, 228, 218, ${0.05 + r() * 0.06})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // Crescimento incremental das linhas (só o pedaço novo de cada uma).
    const filhos: Crescente[] = [];
    for (const c of this.crescendo) {
      if (c.restante <= 0) continue;
      const passo = Math.min(c.restante, 3 + r() * 4);
      const nx = c.x + Math.cos(c.dir) * passo + (r() * 2 - 1) * c.jitter;
      const ny = c.y + Math.sin(c.dir) * passo;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(nx, ny);
      ctx.strokeStyle = c.cor;
      ctx.lineWidth = c.largura;
      ctx.stroke();
      c.x = nx;
      c.y = ny;
      c.restante -= passo;
      c.dir += (r() * 2 - 1) * (c.ramifica ? 0.25 : 0.02);
      if (c.ramifica && r() < c.ramifica && c.restante > 20) {
        filhos.push({ ...c, dir: c.dir + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), restante: c.restante * 0.5, ramifica: c.ramifica * 0.5 });
      }
    }
    if (filhos.length) this.crescendo.push(...filhos);
    if (this.crescendo.length > 120) this.crescendo = this.crescendo.filter((c) => c.restante > 0);
  }

  /**
   * Desenha a camada viva. `agitacao` 0..1 (mouse/dedo perto), `relogio` em segundos de parede.
   */
  desenharViva(t: number, relogio: number, agitacao: number) {
    this.frame++;
    if (this.qualidadeBaixa && this.frame % 2 === 1) return;
    const p = progresso(Math.min(t, T_MAXIMO));
    const { largura, altura, eixoY } = this.o;
    const ctx = this.viva;
    ctx.clearRect(0, 0, largura, altura);

    const tremor = 0.35 + agitacao * 1.6;
    const respiro = 1 + p.respira * 0.08 * Math.sin(relogio * 0.75);
    const abre = (0.05 * p.racha + 0.95 * p.abertura) * respiro;

    // Vazio pálido (rasgo na escuridão).
    if (abre > 0.004) {
      const n = this.amostraX.length;
      const topo = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const rasgado = 0.92 + this.ruido[i] * 0.14;
        const onda = Math.sin(relogio * 2.1 + i * 0.7) * 0.5 * tremor;
        topo[i] = Math.max(0, this.abertoMax[i] * abre * rasgado + onda * Math.min(1, abre * 4));
      }
      ctx.beginPath();
      ctx.moveTo(this.amostraX[0], eixoY);
      for (let i = 0; i < n; i++) ctx.lineTo(this.amostraX[i], eixoY - topo[i]);
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(this.amostraX[i], eixoY + topo[i] * (0.9 + this.ruido[(i * 7) % n] * 0.2));
      ctx.closePath();
      const maxAbre = this.o.faixa * 0.45;
      const g = ctx.createLinearGradient(0, eixoY - maxAbre, 0, eixoY + maxAbre);
      g.addColorStop(0, "rgba(120, 116, 108, 0.9)");
      g.addColorStop(0.5, "rgba(222, 218, 208, 0.94)");
      g.addColorStop(1, "rgba(120, 116, 108, 0.9)");
      ctx.fillStyle = g;
      ctx.fill();
      // Granulado de estática/papel velho, mexendo de leve.
      if (this.grao) {
        ctx.save();
        ctx.clip();
        ctx.globalCompositeOperation = "multiply";
        ctx.translate(((relogio * 37) | 0) % 96, ((relogio * 23) | 0) % 96);
        ctx.fillStyle = this.grao;
        ctx.fillRect(-96, -96, largura + 192, altura + 192);
        ctx.restore();
      }
    }

    // Eixo: linha horizontal fina tremendo.
    ctx.beginPath();
    const passos = 48;
    for (let i = 0; i <= passos; i++) {
      const x = largura * (0.03 + (0.94 * i) / passos);
      const y = eixoY + Math.sin(relogio * 9 + i * 1.7) * 0.45 * tremor;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(232, 228, 218, ${0.1 + 0.18 * Math.min(1, t / 10) + agitacao * 0.12})`;
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Fios: escapam das bordas da massa para o escuro e se agitam.
    const quantos = Math.min(this.fios.length, this.limites.fios);
    const nivel = p.massa;
    if (nivel > 0.02) {
      ctx.lineWidth = 0.5;
      for (let i = 0; i < quantos; i++) {
        const f = this.fios[i];
        if (f.limiar > nivel * 1.15) continue;
        const b = this.blocos[f.bloco];
        const h = this.alturaMassa(b, p.massa);
        const y0 = eixoY + f.lado * h * 0.92;
        const comp = f.base * (0.35 + 0.65 * nivel) * (1 + p.denso * 0.9);
        const balanco = Math.sin(relogio * f.freq * (1 + agitacao * 2.5) + f.fase) * (2 + p.denso * 4 + agitacao * 9);
        ctx.beginPath();
        ctx.moveTo(f.x, y0);
        ctx.quadraticCurveTo(f.x + balanco, y0 + f.lado * comp * 0.55, f.x + balanco * 0.4, y0 + f.lado * comp);
        ctx.strokeStyle = `rgba(222, 217, 206, ${0.14 + f.largura * 0.3})`;
        ctx.lineWidth = f.largura;
        ctx.stroke();
      }
    }
  }
}
