import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Tokens obrigatórios do tema shinobi SW3
        fire: "#C2372B",
        blood: "#A82D22",
        gold: "#C9A646",
        comum: "#8A8F98",
        raro: "#3F7FB8",
        epico: "#8160AE",
        lendario: "#B8932F",

        // Tokens completos da paleta do protótipo
        indigo: {
          DEFAULT: "#16233F",
          2: "#1C2C4D",
          3: "#263A61",
          line: "#33476F",
        },
        washi: {
          DEFAULT: "#E8E2D2",
          2: "#DDD5C1",
        },
        sumi: {
          DEFAULT: "#1D1C22",
          2: "#4A4740",
        },
        txt: {
          DEFAULT: "#E9ECF3",
          2: "#A9B3C8",
          3: "#94A1BC",
        },
        ok: "#4FA77A",
        warn: "#D9A03F",
        info: "#5B9BD5",
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: [
          "var(--font-ui)",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
        ui: [
          "var(--font-ui)",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
