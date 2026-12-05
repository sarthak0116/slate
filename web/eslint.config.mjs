import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // taste-skill kit files, copied verbatim; never edited.
    "public/assets/**",
    // checker working files (taste-skill Chrome profiles, impeccable captures)
    ".taste-skill/**",
    ".impeccable/**",
  ]),
]);

export default eslintConfig;
