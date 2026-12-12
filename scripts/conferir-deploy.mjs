// Trava do `npm run deploy`: só publica a partir da main atualizada e sem mudanças soltas.
// Em 11/12/2026 uma pasta antiga foi publicada por cima da main e desfez o site inteiro.
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

if (!process.env.WORKERS_CI) {
  const problemas = [];
  git("fetch", "--quiet", "origin", "main");
  try {
    git("merge-base", "--is-ancestor", "origin/main", "HEAD");
  } catch {
    problemas.push("esta pasta está ATRÁS da origin/main: publicar daqui apaga do ar o que já foi feito.");
  }
  if (git("status", "--porcelain")) problemas.push("há mudanças sem commit: elas iriam para o ar sem ficar no GitHub.");
  if (problemas.length) {
    console.error(`Deploy bloqueado:\n- ${problemas.join("\n- ")}`);
    process.exit(1);
  }
}
