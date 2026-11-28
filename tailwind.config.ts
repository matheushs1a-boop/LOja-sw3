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
        // Tokens obrigatórios do tema shinobi SW3 (base preto + vermelho)
        fire: "#C22B24",
        blood: "#9E1F19",
        gold: "#D4AF4E",
        comum: "#8A8F98",
        raro: "#3F7FB8",
        epico: "#8160AE",
        lendario: "#B8932F",

        // Tokens dinâmicos ligados às CSS variables (data-mode e data-accent)
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-2)",
        },
        base: {
          DEFAULT: "var(--bg)",
          2: "var(--bg-2)",
          3: "var(--bg-3)",
          line: "var(--line)",
        },
        washi: {
          DEFAULT: "var(--washi)",
          2: "var(--washi-2)",
        },
        sumi: {
          DEFAULT: "var(--sumi)",
          2: "var(--sumi-2)",
        },
        txt: {
          DEFAULT: "var(--txt)",
          2: "var(--txt-2)",
          3: "var(--txt-3)",
        },
        ok: "var(--ok)",
        warn: "var(--warn)",
        info: "var(--info)",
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
