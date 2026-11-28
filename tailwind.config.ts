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
        // Paleta Crimson Sakura — Japanese Dark Fantasy
        fire: "#C62838",
        crimson: "#E53946",
        blood: "#58151F",
        sakura: "#B84C65",
        sakuraSoft: "#D18B9D",
        gold: "#D4AF67",

        // Raridades
        comum: "#9CA3AF",
        raro: "#4D94DB",
        epico: "#9B72CF",
        lendario: "#D4AF67",

        // Tokens dinâmicos ligados às CSS variables (data-mode e data-accent)
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-2)",
        },
        base: {
          DEFAULT: "var(--bg)",
          2: "var(--bg-2)",
          card: "var(--surface)",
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
