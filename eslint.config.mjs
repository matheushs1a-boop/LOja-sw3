import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    // Regras novas do React Compiler (eslint-config-next 16). O código atual foi escrito
    // antes delas; ficam como aviso para corrigir aos poucos sem mudar o comportamento.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
    },
  },
  globalIgnores([
    ".next/**",
    ".open-next/**",
    ".wrangler/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "PROMPTS/**",
    "public/**",
    "scripts/**",
    "cloudflare-env.d.ts",
  ]),
]);
