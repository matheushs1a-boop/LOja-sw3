/**
 * Motor unificado de efeitos sonoros da Loja SW3 (Shinobi World 3) — MODO TESTE (Vanilla JS).
 * - 100% Web Audio API procedural (0 KB de arquivos extras, 100% original).
 * - AudioContext único compartilhado, destravado somente após a primeira interação.
 * - Exposto como `window.tocar(nome, opcoes)` e `window.SW3Sons`.
 * - Variação natural (±5% tom/volume), anti-spam, pausa ao ocultar aba, falha silenciosa.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "sw3-sons-prefs-v1";
  const PADRAO = {
    mudo: false,
    geral: 0.4,
    interface: 0.4,
    efeitos: 0.45,
    ambiente: 0.25,
  };

  const CAT = {
    aba: "interface",
    "modal-abrir": "interface",
    "modal-fechar": "interface",
    hover: "interface",
    sucesso: "interface",
    erro: "interface",
    "pergaminho-abrir": "efeitos",
    "pergaminho-fechar": "efeitos",
    carimbo: "efeitos",
    "combate-turno": "efeitos",
    "combate-boss": "efeitos",
    "combate-dano": "efeitos",
    "combate-cura": "efeitos",
    compra: "efeitos",
    inventario: "efeitos",
    cupom: "efeitos",
    "spin-clique": "efeitos",
    "spin-vento": "efeitos",
    "spin-resultado": "efeitos",
    "spin-resultado-raro": "efeitos",
    "lootbox-rachar": "efeitos",
    "lootbox-carregar": "efeitos",
    "lootbox-romper": "efeitos",
    "lootbox-romper-raro": "efeitos",
    "garganta-fenda": "efeitos",
    "garganta-compra": "efeitos",
    "garganta-aba": "interface",
    "garganta-tentaculo": "efeitos",
    "garganta-sussurro": "ambiente",
  };

  const COOLDOWN = {
    hover: 85,
    "spin-clique": 22,
    "lootbox-carregar": 90,
    "garganta-tentaculo": 140,
    "garganta-sussurro": 1800,
    "pergaminho-abrir": 180,
    "pergaminho-fechar": 180,
    carimbo: 180,
    "modal-abrir": 140,
    "modal-fechar": 140,
  };

  const clamp01 = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb;
  };

  function normPrefs(raw) {
    const r = raw || {};
    return {
      mudo: Boolean(r.mudo ?? PADRAO.mudo),
      geral: clamp01(r.geral, PADRAO.geral),
      interface: clamp01(r.interface, PADRAO.interface),
      efeitos: clamp01(r.efeitos, PADRAO.efeitos),
      ambiente: clamp01(r.ambiente, PADRAO.ambiente),
    };
  }

  let prefs = { ...PADRAO };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) prefs = normPrefs(JSON.parse(raw));
  } catch {
    prefs = { ...PADRAO };
  }

  let ctx = null;
  let master = null;
  let gains = { interface: null, efeitos: null, ambiente: null };
  let whiteBuf = null;
  let pinkBuf = null;
  let interagiu = false;
  const ultimo = new Map();
  const ouvintes = new Set();

  let orbitaLoop = null;
  let flutuaLoop = null;
  let gargantaLoop = null;

  function aplicarGanhos() {
    if (!ctx || !master) return;
    try {
      const t = ctx.currentTime;
      master.gain.setTargetAtTime(prefs.mudo ? 0 : prefs.geral, t, 0.03);
      ["interface", "efeitos", "ambiente"].forEach((c) => {
        if (gains[c]) gains[c].gain.setTargetAtTime(prefs[c], t, 0.03);
      });
    } catch {
      /* ignore */
    }
  }

  function salvarPrefs(parcial) {
    prefs = normPrefs({ ...prefs, ...(parcial || {}) });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
    aplicarGanhos();
    ouvintes.forEach((fn) => {
      try {
        fn({ ...prefs });
      } catch {
        /* ignore */
      }
    });
    return { ...prefs };
  }

  function garantirCtx(exigirInteracao) {
    if (document.hidden) return null;
    if (exigirInteracao && !interagiu) {
      const ua = navigator.userActivation;
      if (ua && !ua.hasBeenActive && !ua.isActive) return null;
      interagiu = true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        master = ctx.createGain();
        master.connect(comp);
        comp.connect(ctx.destination);
        ["interface", "efeitos", "ambiente"].forEach((c) => {
          const g = ctx.createGain();
          g.connect(master);
          gains[c] = g;
        });

        const len = Math.floor(ctx.sampleRate * 2.2);
        whiteBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const wd = whiteBuf.getChannelData(0);
        for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;

        pinkBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const pd = pinkBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.016898;
          pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        }
        aplicarGanhos();
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  }

  function destravar() {
    interagiu = true;
    if (ctx && ctx.state === "suspended" && !document.hidden) {
      ctx.resume().catch(() => {});
    }
  }
  window.addEventListener("pointerdown", destravar, { passive: true });
  window.addEventListener("touchstart", destravar, { passive: true });
  window.addEventListener("keydown", destravar, { passive: true });
  document.addEventListener("visibilitychange", () => {
    try {
      if (!ctx) return;
      if (document.hidden && ctx.state === "running") ctx.suspend().catch(() => {});
      else if (!document.hidden && interagiu && !prefs.mudo && ctx.state === "suspended")
        ctx.resume().catch(() => {});
    } catch {
      /* ignore */
    }
  });

  function saida(c, cat, pan, vol) {
    const dest = gains[cat] || master || c.destination;
    const g = c.createGain();
    g.gain.value = Math.max(0, Math.min(1.5, vol));
    if (typeof pan === "number" && typeof c.createStereoPanner === "function") {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(dest);
    } else {
      g.connect(dest);
    }
    return g;
  }

  function somPapel(c, out, t, p, dur, f1, f2, vol) {
    const s = c.createBufferSource();
    s.buffer = pinkBuf;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(f1 * p, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(120, f2 * p), t + dur);
    bp.Q.value = 1.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp).connect(g).connect(out);
    s.start(t, Math.random() * 0.8, dur + 0.03);
  }

  function somMadeira(c, out, t, p, vol, freq) {
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(freq * p, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.56 * p, t + 0.032);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq * 1.15 * p;
    bp.Q.value = 4.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
    o.connect(bp).connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.05);
  }

  function somSino(c, out, t, p, notas, dur, vol) {
    notas.forEach((f, i) => {
      const ti = t + i * 0.055;
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * p, ti);
      const oh = c.createOscillator();
      oh.type = "sine";
      oh.frequency.setValueAtTime(f * 2.756 * p, ti);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, ti);
      g.gain.linearRampToValueAtTime(vol / (1 + i * 0.18), ti + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, ti + dur);
      const gh = c.createGain();
      gh.gain.setValueAtTime(0.0001, ti);
      gh.gain.linearRampToValueAtTime((vol * 0.24) / (1 + i * 0.2), ti + 0.008);
      gh.gain.exponentialRampToValueAtTime(0.0001, ti + dur * 0.48);
      o.connect(g).connect(out);
      oh.connect(gh).connect(out);
      o.start(ti);
      o.stop(ti + dur + 0.04);
      oh.start(ti);
      oh.stop(ti + dur * 0.52);
    });
  }

  function somTaiko(c, out, t, p, freq, dur, vol) {
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * 1.65 * p, t);
    o.frequency.exponentialRampToValueAtTime(freq * p, t + 0.065);
    o.frequency.exponentialRampToValueAtTime(freq * 0.72 * p, t + dur);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(620, t);
    lp.frequency.exponentialRampToValueAtTime(170, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.04);
    somPapel(c, out, t, p, 0.045, 920, 340, vol * 0.55);
  }

  function somGongo(c, out, t, p, dur, vol) {
    [1, 1.41, 1.98, 2.63, 3.19].forEach((m, i) => {
      const o = c.createOscillator();
      o.type = i === 0 ? "sine" : "triangle";
      o.frequency.setValueAtTime(138 * p * m, t);
      o.frequency.exponentialRampToValueAtTime(134 * p * m, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol / (1 + i * 0.65), t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1 - i * 0.1));
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  }

  function somHanko(c, out, t, p, vol) {
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(185 * p, t);
    o.frequency.exponentialRampToValueAtTime(54, t + 0.095);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.15);
    somPapel(c, out, t, p, 0.055, 1600, 700, vol * 0.55);
  }

  function somMoedas(c, out, t, p, sombrio) {
    (sombrio ? [1540, 2110, 1890] : [2350, 3140, 2790]).forEach((f, i) => {
      const dt = i * 0.048;
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * p, t + dt);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.linearRampToValueAtTime(0.16, t + dt + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.25);
      o.connect(g).connect(out);
      o.start(t + dt);
      o.stop(t + dt + 0.28);
    });
  }

  function somVento(c, out, t, p, dur) {
    const n = c.createBufferSource();
    n.buffer = pinkBuf;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(480 * p, t);
    bp.frequency.exponentialRampToValueAtTime(2200 * p, t + dur * 0.35);
    bp.frequency.exponentialRampToValueAtTime(620 * p, t + dur);
    bp.Q.value = 3.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp).connect(g).connect(out);
    n.start(t, Math.random() * 0.6, dur + 0.04);
  }

  function somSussurro(c, out, t, p, dur, vol) {
    const s = c.createBufferSource();
    s.buffer = pinkBuf;
    const f1 = c.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.setValueAtTime(1150 * p, t);
    f1.frequency.exponentialRampToValueAtTime(520 * p, t + dur);
    f1.Q.value = 7.5;
    const f2 = c.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.setValueAtTime(2100 * p, t);
    f2.frequency.exponentialRampToValueAtTime(980 * p, t + dur);
    f2.Q.value = 9;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f1).connect(g);
    s.connect(f2).connect(g);
    g.connect(out);
    s.start(t, Math.random() * 0.7, dur + 0.05);
  }

  function tocar(nome, opcoes) {
    try {
      if (prefs.mudo || prefs.geral <= 0.005) return;
      const cat = CAT[nome];
      if (!cat || prefs[cat] <= 0.005) return;
      const agora = performance.now();
      const cd = COOLDOWN[nome] || 45;
      if (agora - (ultimo.get(nome) || 0) < cd) return;
      ultimo.set(nome, agora);

      if (nome !== "hover") interagiu = true;
      const c = garantirCtx(nome === "hover");
      if (!c || !whiteBuf || !pinkBuf) return;

      const p = 0.95 + Math.random() * 0.1;
      const v = (0.92 + Math.random() * 0.14) * ((opcoes && opcoes.volume) || 1);
      const out = saida(c, cat, opcoes && opcoes.pan, v);
      const t = c.currentTime;
      const nivel = (opcoes && opcoes.intensidade) || 1;

      switch (nome) {
        case "aba":
          somPapel(c, out, t, p, 0.13, 1900, 3200, 0.28);
          break;
        case "modal-abrir": {
          const s = c.createBufferSource();
          s.buffer = pinkBuf;
          const lp = c.createBiquadFilter();
          lp.type = "lowpass";
          lp.frequency.setValueAtTime(1650 * p, t);
          lp.frequency.exponentialRampToValueAtTime(220, t + 0.22);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.32, t + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          s.connect(lp).connect(g).connect(out);
          s.start(t, Math.random() * 0.6, 0.28);
          break;
        }
        case "modal-fechar":
          somPapel(c, out, t, p, 0.11, 2400, 950, 0.24);
          break;
        case "hover":
          somMadeira(c, out, t, p, 0.095, 1180);
          break;
        case "sucesso":
          somSino(c, out, t, p, [784, 1174.66], 0.65, 0.18);
          break;
        case "erro": {
          somMadeira(c, out, t, p * 0.72, 0.28, 340);
          const o = c.createOscillator();
          o.type = "triangle";
          o.frequency.setValueAtTime(168 * p, t + 0.02);
          o.frequency.exponentialRampToValueAtTime(112 * p, t + 0.22);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t + 0.02);
          g.gain.linearRampToValueAtTime(0.24, t + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          o.connect(g).connect(out);
          o.start(t + 0.02);
          o.stop(t + 0.26);
          break;
        }
        case "pergaminho-abrir":
          somPapel(c, out, t, p, 0.36, 950, 2600, 0.34);
          [0.02, 0.14, 0.28].forEach((dt, i) => somMadeira(c, out, t + dt, p * (0.85 + i * 0.1), 0.14, 620));
          break;
        case "pergaminho-fechar":
          somPapel(c, out, t, p, 0.22, 2100, 880, 0.26);
          [0.02, 0.13].forEach((dt, i) => somMadeira(c, out, t + dt, p * (0.9 + i * 0.1), 0.13, 620));
          break;
        case "carimbo":
          somHanko(c, out, t, p, 0.38);
          break;
        case "combate-turno":
          somTaiko(c, out, t, p, 112, 0.48, 0.42);
          break;
        case "combate-boss": {
          somTaiko(c, out, t, p, 64, 0.92, 0.52);
          const r = c.createOscillator();
          r.type = "sawtooth";
          r.frequency.setValueAtTime(58 * p, t + 0.04);
          r.frequency.exponentialRampToValueAtTime(34 * p, t + 0.85);
          const lp = c.createBiquadFilter();
          lp.type = "lowpass";
          lp.frequency.value = 140;
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t + 0.04);
          g.gain.linearRampToValueAtTime(0.22, t + 0.14);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
          r.connect(lp).connect(g).connect(out);
          r.start(t + 0.04);
          r.stop(t + 0.94);
          break;
        }
        case "combate-dano": {
          const o = c.createOscillator();
          o.type = "triangle";
          o.frequency.setValueAtTime(210 * p, t);
          o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
          const g = c.createGain();
          g.gain.setValueAtTime(0.42, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
          o.connect(g).connect(out);
          o.start(t);
          o.stop(t + 0.15);
          break;
        }
        case "combate-cura":
          [293.66, 440, 587.33].forEach((f, i) => {
            const o = c.createOscillator();
            o.type = "sine";
            o.frequency.setValueAtTime(f * 0.84 * p, t + i * 0.04);
            o.frequency.exponentialRampToValueAtTime(f * 1.28 * p, t + 0.62);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t + i * 0.04);
            g.gain.linearRampToValueAtTime(0.11 / (1 + i * 0.25), t + 0.22);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
            o.connect(g).connect(out);
            o.start(t + i * 0.04);
            o.stop(t + 0.72);
          });
          break;
        case "compra":
          somMoedas(c, out, t, p, false);
          somHanko(c, out, t + 0.16, p, 0.34);
          break;
        case "inventario": {
          const n = c.createBufferSource();
          n.buffer = whiteBuf;
          const bp = c.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(4200 * p, t);
          bp.frequency.exponentialRampToValueAtTime(1850 * p, t + 0.18);
          bp.Q.value = 9.5;
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.22, t + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
          n.connect(bp).connect(g).connect(out);
          n.start(t, Math.random() * 0.7, 0.22);
          somMadeira(c, out, t + 0.16, p * 1.15, 0.2, 1340);
          break;
        }
        case "cupom":
          [0, 0.036, 0.072].forEach((dt, i) => somPapel(c, out, t + dt, p, 0.085, 2900 - i * 420, 1100, 0.24));
          somSino(c, out, t + 0.11, p, [987.77, 1479.98, 1975.5], 0.78, 0.17);
          break;
        case "spin-clique":
          somMadeira(c, out, t, p * (0.94 + Math.min(1, nivel) * 0.16), 0.26, 980);
          break;
        case "spin-vento":
          somVento(c, out, t, p, 0.55);
          break;
        case "spin-resultado":
          somTaiko(c, out, t, p, 102, 0.58, 0.45);
          somSino(c, out, t + 0.05, p, [659.25, 987.77, 1318.5], 0.95, 0.2);
          break;
        case "spin-resultado-raro":
          somTaiko(c, out, t, p, 84, 0.75, 0.5);
          somGongo(c, out, t + 0.04, p, 1.8, 0.26);
          somSino(c, out, t + 0.1, p, [523.25, 659.25, 783.99, 1046.5, 1567.98], 1.55, 0.18);
          break;
        case "lootbox-rachar": {
          const nv = Math.max(1, Math.min(4, nivel));
          const n = c.createBufferSource();
          n.buffer = whiteBuf;
          const bp = c.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime((2200 + nv * 460) * p, t);
          bp.Q.value = 3.2;
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.2 + nv * 0.09, t + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1 + nv * 0.015);
          n.connect(bp).connect(g).connect(out);
          n.start(t, Math.random() * 0.8, 0.16);
          break;
        }
        case "lootbox-carregar": {
          const f = (165 + Math.max(0, Math.min(1, nivel)) * 340) * p;
          const o = c.createOscillator();
          o.type = "triangle";
          o.frequency.setValueAtTime(f, t);
          o.frequency.exponentialRampToValueAtTime(f * 1.18, t + 0.14);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.07 + Math.min(1, nivel) * 0.09, t + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          o.connect(g).connect(out);
          o.start(t);
          o.stop(t + 0.18);
          break;
        }
        case "lootbox-romper": {
          const o = c.createOscillator();
          o.type = "sine";
          o.frequency.setValueAtTime(120 * p, t);
          o.frequency.exponentialRampToValueAtTime(36, t + 0.34);
          const g = c.createGain();
          g.gain.setValueAtTime(0.32, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
          o.connect(g).connect(out);
          o.start(t);
          o.stop(t + 0.42);
          somVento(c, out, t, p, 0.48);
          break;
        }
        case "lootbox-romper-raro":
          somVento(c, out, t, p, 0.72);
          somTaiko(c, out, t, p, 82, 0.72, 0.46);
          somGongo(c, out, t + 0.05, p, 2.0, 0.25);
          somSino(c, out, t + 0.12, p, [587.33, 880, 1174.66, 1760], 1.65, 0.17);
          break;
        case "garganta-fenda": {
          for (let i = 0; i < 4; i++) {
            const dt = i * 0.08;
            somMadeira(c, out, t + dt, p * 0.65, 0.18, 520 + i * 190);
          }
          break;
        }
        case "garganta-compra":
          somMoedas(c, out, t, p * 0.78, true);
          somSussurro(c, out, t + 0.08, p, 0.85, 0.34);
          break;
        case "garganta-aba":
          somPapel(c, out, t, p * 0.75, 0.22, 620, 380, 0.26);
          break;
        case "garganta-tentaculo":
          somPapel(c, out, t, p * 0.7, 0.28, 280, 740, 0.18);
          break;
        case "garganta-sussurro":
          somSussurro(c, out, t, p, 1.15, 0.24);
          break;
      }
    } catch {
      /* falha silenciosa */
    }
  }

  function iniciarOrbita() {
    pararOrbita();
    try {
      const c = garantirCtx(false);
      if (!c) return;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(0.13, c.currentTime + 0.18);
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 240;
      f.Q.value = 3;
      const o1 = c.createOscillator();
      o1.type = "triangle";
      o1.frequency.value = 125;
      const o2 = c.createOscillator();
      o2.type = "sine";
      o2.frequency.value = 252;
      o1.connect(f);
      o2.connect(f);
      f.connect(g).connect(gains.efeitos || master || c.destination);
      o1.start();
      o2.start();
      orbitaLoop = { o1, o2, f, g };
    } catch {
      /* ignore */
    }
  }
  function atualizarOrbita(v) {
    if (!orbitaLoop || !ctx) return;
    try {
      const k = Math.max(0, Math.min(1, v));
      const t = ctx.currentTime;
      const b = 115 + k * 210;
      orbitaLoop.o1.frequency.setTargetAtTime(b, t, 0.06);
      orbitaLoop.o2.frequency.setTargetAtTime(b * 2.01, t, 0.06);
      orbitaLoop.f.frequency.setTargetAtTime(260 + k * 720, t, 0.06);
      orbitaLoop.g.gain.setTargetAtTime(0.04 + k * 0.13, t, 0.06);
    } catch {
      /* ignore */
    }
  }
  function pararOrbita() {
    if (!orbitaLoop) return;
    const l = orbitaLoop;
    orbitaLoop = null;
    try {
      l.g.gain.setTargetAtTime(0.0001, ctx ? ctx.currentTime : 0, 0.08);
      setTimeout(() => {
        try { l.o1.stop(); l.o2.stop(); l.g.disconnect(); } catch { /* ignore */ }
      }, 260);
    } catch {
      /* ignore */
    }
  }

  function iniciarFlutua() {
    if (flutuaLoop) return;
    try {
      const c = garantirCtx(false);
      if (!c) return;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(0.055, c.currentTime + 0.5);
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = 98;
      o.connect(g).connect(gains.efeitos || master || c.destination);
      o.start();
      flutuaLoop = { o, g };
    } catch {
      /* ignore */
    }
  }
  function pararFlutua() {
    if (!flutuaLoop) return;
    const l = flutuaLoop;
    flutuaLoop = null;
    try {
      l.g.gain.setTargetAtTime(0.0001, ctx ? ctx.currentTime : 0, 0.1);
      setTimeout(() => {
        try { l.o.stop(); l.g.disconnect(); } catch { /* ignore */ }
      }, 260);
    } catch {
      /* ignore */
    }
  }

  function iniciarAmbienteGarganta() {
    if (gargantaLoop && gargantaLoop.ativo) return;
    try {
      const c = garantirCtx(false);
      if (!c || !pinkBuf) return;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(0.24, c.currentTime + 1.2);
      g.connect(gains.ambiente || master || c.destination);
      const o1 = c.createOscillator();
      o1.type = "sine";
      o1.frequency.value = 39;
      const o2 = c.createOscillator();
      o2.type = "triangle";
      o2.frequency.value = 41.2;
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 96;
      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g);
      o1.start();
      o2.start();
      const st = { nodes: [o1, o2, lp], g, timer: null, ativo: true };
      gargantaLoop = st;
      const ag = () => {
        if (!st.ativo) return;
        st.timer = setTimeout(() => {
          if (!st.ativo) return;
          if (!document.hidden) tocar("garganta-sussurro", { pan: (Math.random() < 0.5 ? -1 : 1) * 0.7, volume: 0.55 });
          ag();
        }, 8000 + Math.random() * 11000);
      };
      ag();
    } catch {
      /* ignore */
    }
  }

  function pararAmbienteGarganta() {
    if (!gargantaLoop) return;
    const st = gargantaLoop;
    st.ativo = false;
    gargantaLoop = null;
    if (st.timer) clearTimeout(st.timer);
    try {
      st.g.gain.setTargetAtTime(0.0001, ctx ? ctx.currentTime : 0, 0.12);
      setTimeout(() => {
        st.nodes.forEach((n) => {
          try { if (n.stop) n.stop(); n.disconnect(); } catch { /* ignore */ }
        });
        try { st.g.disconnect(); } catch { /* ignore */ }
      }, 320);
    } catch {
      /* ignore */
    }
  }

  window.tocar = tocar;
  window.SW3Sons = {
    tocar,
    tocarHover() {
      try {
        if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      } catch {
        return;
      }
      tocar("hover");
    },
    obterPrefs: () => ({ ...prefs }),
    salvarPrefs,
    assinar: (fn) => {
      ouvintes.add(fn);
      return () => ouvintes.delete(fn);
    },
    testar(cat) {
      interagiu = true;
      if (cat === "interface") tocar("sucesso");
      else if (cat === "efeitos") tocar("compra");
      else tocar("garganta-sussurro", { volume: 1.2 });
    },
    iniciarOrbita,
    atualizarOrbita,
    pararOrbita,
    iniciarFlutua,
    pararFlutua,
    iniciarAmbienteGarganta,
    pararAmbienteGarganta,
  };
})();
