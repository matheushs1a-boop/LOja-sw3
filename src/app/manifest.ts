import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Loja SW3 — Shinobi World 3: Ninja Trinity",
    short_name: "Loja SW3",
    description:
      "Loja do RPG de ninjas no Discord — armas, pergaminhos, jutsus e missões com S Ryō.",
    start_url: "/loja",
    display: "standalone",
    background_color: "#FEE8B1",
    theme_color: "#F26954",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
