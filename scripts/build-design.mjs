import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, process.env.LLOOM_SOURCE_ROOT || "../../..");
const entry = resolve(source, "apps/design-web/src/project-vscode.ts");
if (!existsSync(entry))
  throw new Error("Set LLOOM_SOURCE_ROOT to a lloom checkout containing the VS Code project canvas.");

await Promise.all([build({
  entryPoints: [resolve(root, "src/extension.cjs")],
  outfile: resolve(root, "dist/extension.cjs"),
  bundle: true,
  platform: "node",
  external: ["vscode"],
  alias: {
    "lloom-project-config": resolve(source, "apps/design-project.cjs"),
    "lloom-project-discovery": resolve(source, "apps/design-project-file.mjs"),
  },
}), build({
  entryPoints: [entry],
  outdir: resolve(root, "dist"),
  bundle: true,
  target: "chrome128",
})]);
