/**
 * Sons da abertura, sintetizados com Web Audio (sem arquivos). Começa mudo; a escolha fica
 * salva no aparelho. O AudioContext só nasce depois de um toque (regra dos navegadores).
 */
const CHAVE = "sw3:lootbox:som";

export function somLigado(): boolean {
  try {
    return window.localStorage.getItem(CHAVE) === "1";
  } catch {
    return false;
  }
}

export function salvarSom(ligado: boolean) {
  try {
    window.localStorage.setItem(CHAVE, ligado ? "1" : "0");
  } catch {
    // navegador sem armazenamento: só não lembra
  }
}

type Ctx = AudioContext;
let ctx: Ctx | null = null;

function audio(): Ctx | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function ruido(c: Ctx, dur: number, freq: number, q: number, vol: number, atraso = 0) {
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(c.destination);
  src.start(c.currentTime + atraso);
}

function tom(c: Ctx, freq: number, dur: number, vol: number, tipo: OscillatorType = "sine", atraso = 0, deslize = 1) {
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime + atraso;
  o.type = tipo;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * deslize, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sons = {
  rachar(nivel: number) {
    const c = audio();
    if (!c) return;
    ruido(c, 0.09, 2400 + nivel * 500, 3, 0.35);
    tom(c, 900 + nivel * 180, 0.08, 0.05, "triangle");
  },
  romper() {
    const c = audio();
    if (!c) return;
    ruido(c, 0.45, 900, 0.8, 0.5);
    tom(c, 110, 0.35, 0.25, "sine", 0, 0.5);
    tom(c, 660, 0.5, 0.05, "triangle", 0.05, 1.5);
  },
  raro() {
    const c = audio();
    if (!c) return;
    [523, 659, 784, 1047].forEach((f, i) => tom(c, f, 1.1, 0.06, "sine", 0.08 * i));
    ruido(c, 0.9, 5000, 1.5, 0.08, 0.1);
  },
  carregar() {
    const c = audio();
    if (!c) return;
    tom(c, 180, 0.25, 0.04, "sawtooth", 0, 2.2);
  },
};
