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
        // Paleta fixa da marca Ninja Trinity
        tinta: "#2B1505",
        coral: "#F26954",
        "rosa-nuvem": "#FDB9AB",
        creme: "#FEE8B1",
        "creme-2": "#FFF1CD",
        espiral: "#FEB557",
        laranja: "#F4641E",
        vermelho: "#DB241C",
        torii: "#7A2B23",
        marrom: "#5B3218",
        azul: "#0A64C3",
        verde: "#4F6D63",
        cinza: "#9AA297",

        // Tokens legados + raridades
        fire: "#F4641E",
        blood: "#DB241C",
        gold: "#F4A21E",
        comum: "#8E7766",
        raro: "#0A64C3",
        epico: "#7A2B23",
        lendario: "#F4A21E",

        // Tokens dinâmicos por modo e motor de paleta
        bg: "var(--bg)",
        surface: "var(--surface)",
        "surface-3": "var(--surface-3)",
        line: "var(--line)",
        text: "var(--text)",
        "text-2": "var(--text-2)",
        "text-3": "var(--text-3)",
        paper: "var(--paper)",
        "paper-2": "var(--paper-2)",
        outline: "var(--outline)",
        "top-bg": "var(--top-bg)",
        "top-text": "var(--top-text)",
        "gold-text": "var(--gold-text)",
        neg: "var(--neg)",
        pos: "var(--pos)",
        warn: "var(--warn)",
        info: "var(--info)",
        acc: "var(--acc)",
        "acc-2": "var(--acc-2)",
        "acc-l": "var(--acc-l)",
        "acc-t": "var(--acc-t)",
        "acc-b": "var(--acc-b)",
        "on-acc": "var(--on-acc)",
      },
      fontFamily: {
        display: ["var(--font-naruto)", '"Bangers"', "Impact", "sans-serif"],
        naruto: ["var(--font-naruto)", '"Bangers"', "Impact", "sans-serif"],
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
