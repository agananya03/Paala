// Bundle the TypeScript Lambda into dist/handler.js for SAM/direct deployment.
// Requires `npm install` (devDependencies: esbuild) before running this script.
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(resolve(root, "dist"), { recursive: true });

await build({
  entryPoints: [resolve(root, "src/handler.ts")],
  outfile: resolve(root, "dist/handler.js"),
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  sourcemap: true,
});
