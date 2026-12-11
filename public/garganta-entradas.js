/* Ajustes da vitrine. Os IDs são os mesmos do cadastro da staff. */
const GARGANTA_ENTRADAS = {
  threshold: 0.4,
  stagger: 150,
  lanternaEspera: 3000,
  duracao: {
    tinta: 1350, olho: 1150, glitch: 1400, pergaminho: 1450, selo: 1250,
    tentaculos: 1300, censura: 1050, lanterna: 1600,
  },
  porId: { 1: "tinta", 2: "olho", 3: "glitch", 4: "pergaminho", 5: "selo" },
  porRaridade: { epico: "tentaculos", lendario: "censura", raro: "lanterna" },
};

const decoracoes = {
  olho: '<svg viewBox="0 0 100 50" preserveAspectRatio="none"><path class="gg-palpebra gg-palpebra-cima" d="M0 25Q50 -4 100 25"/><path class="gg-palpebra gg-palpebra-baixo" d="M0 25Q50 54 100 25"/><ellipse class="gg-pupila" cx="50" cy="25" rx="5" ry="8"/></svg>',
  pergaminho: '<span class="gg-dobra"></span><span class="gg-kanji"><i>封</i><i>禁</i><i>術</i></span>',
  selo: '<svg viewBox="0 0 100 100"><path pathLength="100" d="M50 50c1-8 13-8 14 1 2 13-18 18-28 6-13-18 8-39 28-33 28 9 26 42 3 52C43 86 19 70 18 49 17 27 36 11 56 13 80 15 92 33 87 55 83 75 66 87 47 87L31 74 50 9 68 75 12 44 87 44Z"/></svg>',
  tentaculos: '<svg viewBox="0 0 100 60" preserveAspectRatio="none"><path pathLength="100" d="M0 8Q26 2 30 19T48 28M100 8Q83 8 77 18T58 26M2 60Q15 41 30 44T49 32M98 60Q90 41 75 42T56 33"/></svg>',
  censura: '<i></i><i></i><i></i>',
};

function montarEntradasGarganta(root, revelados) {
  if (!root) return () => {};
  const config = GARGANTA_ENTRADAS;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cards = [...root.querySelectorAll("[data-gg-entrada]")];
  const limpezas = [];
  const timers = new Set();
  const aguardar = (callback, ms) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      callback();
    }, ms);
    timers.add(timer);
    return timer;
  };
  const cancelar = (timer) => {
    clearTimeout(timer);
    timers.delete(timer);
  };

  const entradas = new Map(cards.map((card) => {
    const { ggEntrada: id, ggRaridade, ggSinal } = card.dataset;
    const entrada = config.porId[id] ?? config.porRaridade[ggRaridade] ?? "lanterna";
    const duracao = reduced ? 300 : config.duracao[entrada];
    const quadro = card.querySelector(".gg-card-midia");
    const arte = quadro.querySelector(".gg-item-arte");
    const efeitos = quadro.querySelector(".gg-item-efeitos");
    card.dataset.ggTipo = entrada;
    card.style.setProperty("--gg-entrada-tempo", `${duracao}ms`);
    efeitos.innerHTML = reduced ? "" : decoracoes[entrada] ?? "";

    if (!reduced && (entrada === "glitch" || ggSinal === "frenetico")) {
      const total = entrada === "glitch" ? 5 : 2;
      const fragmento = document.createDocumentFragment();
      for (let i = 0; i < total; i++) {
        const tira = arte.cloneNode(true);
        tira.className = "gg-glitch-tira";
        tira.querySelectorAll("img").forEach((img) => { img.alt = ""; });
        const faixa = 100 / total;
        tira.style.setProperty("--gg-tira-corte", `inset(${i * faixa}% 0 ${100 - (i + 1) * faixa}% 0)`);
        tira.style.setProperty("--gg-tira-x", `${[14, -10, 20, -17, 8][i]}%`);
        tira.style.setProperty("--gg-tira-atraso", `${[90, 250, 40, 170, 115][i]}ms`);
        fragmento.append(tira);
      }
      efeitos.append(fragmento);
    }

    const textos = [...card.querySelectorAll("[data-gg-texto]")].filter((texto) =>
      texto.dataset.ggTexto === "nome" || entrada === "glitch"
    );

    function corromperTexto(progresso) {
      for (const texto of textos) {
        const real = Array.from(texto.dataset.ggTextoReal || texto.textContent || "");
        const pronto = Math.floor(real.length * progresso);
        texto.dataset.ggRuido = real.map((char, i) => i < pronto || /\s/.test(char)
          ? char : "▓░Δ×Ø#%?"[Math.floor(Math.random() * 8)]).join("");
      }
    }

    function finalizar() {
      card.dataset.ggEstado = "revelado";
      textos.forEach((texto) => texto.removeAttribute("data-gg-ruido"));
    }

    function revelar() {
      if (card.dataset.ggEstado !== "espera") return;
      card.dataset.ggEstado = "entrando";
      revelados.add(id);
      if (!reduced) {
        const inicio = performance.now();
        const corromper = () => {
          if (card.dataset.ggEstado !== "entrando") return;
          const progresso = Math.min(1, (performance.now() - inicio) / duracao);
          corromperTexto(progresso);
          if (progresso < 1) aguardar(corromper, 70);
        };
        corromper();
      }
      aguardar(finalizar, duracao);
    }

    let lanternaTimer;
    let lanternaArmada = false;
    const mover = (event) => {
      const rect = quadro.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      quadro.style.setProperty("--gg-x", `${Math.max(0, Math.min(1, x)) * 100}%`);
      quadro.style.setProperty("--gg-y", `${Math.max(0, Math.min(1, y)) * 100}%`);
      quadro.style.setProperty("--gg-pupila-x", `${Math.max(-7, Math.min(7, (x - .5) * 14))}px`);
      quadro.style.setProperty("--gg-pupila-y", `${Math.max(-5, Math.min(5, (y - .5) * 10))}px`);
      if (lanternaArmada) {
        lanternaArmada = false;
        cancelar(lanternaTimer);
        revelar();
      }
    };

    if (!reduced && (entrada === "olho" || entrada === "lanterna")) {
      quadro.addEventListener("pointermove", mover, { passive: true });
      limpezas.push(() => quadro.removeEventListener("pointermove", mover));
    }

    if (!reduced && entrada === "olho") {
      const piscar = () => aguardar(() => {
        if (!document.hidden && card.dataset.ggEstado === "revelado") {
          quadro.classList.add("is-piscando");
          aguardar(() => quadro.classList.remove("is-piscando"), 160);
        }
        piscar();
      }, 2500 + Math.random() * 4000);
      piscar();
    }

    if (revelados.has(id)) finalizar();
    else {
      card.dataset.ggEstado = "espera";
      if (!reduced) corromperTexto(0);
    }

    return [card, () => {
      if (!reduced && entrada === "lanterna") {
        lanternaArmada = true;
        lanternaTimer = aguardar(() => {
          lanternaArmada = false;
          revelar();
        }, config.lanternaEspera);
        if (quadro.matches(":hover")) {
          cancelar(lanternaTimer);
          lanternaArmada = false;
          revelar();
        }
      } else {
        revelar();
      }
    }];
  }));

  let proximoInicio = 0;
  const enfileirar = (visiveis) => {
    const agora = performance.now();
    visiveis.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.top - rb.top || ra.left - rb.left;
    });
    for (const card of visiveis) {
      const inicio = Math.max(agora, proximoInicio);
      aguardar(entradas.get(card), inicio - agora);
      proximoInicio = inicio + config.stagger;
    }
  };

  const pendentes = cards.filter((card) => card.dataset.ggEstado === "espera");
  let observer;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver((notificacoes) => {
      const visiveis = notificacoes
        .filter((entry) => entry.isIntersecting && entry.intersectionRatio >= config.threshold)
        .map((entry) => entry.target);
      visiveis.forEach((card) => observer.unobserve(card));
      enfileirar(visiveis);
    }, { threshold: config.threshold });
    pendentes.forEach((card) => observer.observe(card));
  } else {
    enfileirar(pendentes);
  }

  return () => {
    observer?.disconnect();
    timers.forEach(clearTimeout);
    limpezas.forEach((limpar) => limpar());
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { montarEntradasGarganta };
} else {
  window.montarEntradasGarganta = montarEntradasGarganta;
}
