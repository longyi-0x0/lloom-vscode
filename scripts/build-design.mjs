import { cpSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, process.env.LLOOM_SOURCE_ROOT || "../../..");
const entry = resolve(source, "apps/design/src/project-vscode.ts");
if (!existsSync(entry))
  throw new Error("Set LLOOM_SOURCE_ROOT to a lloom checkout containing the VS Code project canvas.");

// Bundle the editor and both webviews against the same lloom workspace.
const fromSource = createRequire(resolve(source, "package.json"));
const shared = Object.fromEntries([
  "@lonyi/lloom-core", "@lonyi/lloom-ui/preview", "@lonyi/lloom-ui/orbit", "@lonyi/lloom-ui/stage",
].map(name => [name, fromSource.resolve(name)]));

await Promise.all([build({
  entryPoints: [resolve(root, "src/extension.cjs")],
  outfile: resolve(root, "dist/extension.cjs"),
  bundle: true,
  platform: "node",
  external: ["vscode"],
  alias: {
    ...shared,
    "lloom-project-config": resolve(source, "apps/design-project.cjs"),
    "lloom-project-discovery": resolve(source, "apps/design-project-file.mjs"),
  },
}), build({
  entryPoints: [resolve(root, "src/webview.js")],
  outdir: resolve(root, "dist"),
  bundle: true,
  target: "chrome128",
  alias: shared,
}), build({
  entryPoints: [entry],
  outdir: resolve(root, "dist"),
  bundle: true,
  target: "chrome128",
})]);

// Bundle the same skill revision as the editor, including its local references.
const skill = "skills/lloom-document";
const target = resolve(root, "dist", skill);
rmSync(target, { recursive: true, force: true });
cpSync(resolve(source, skill), target, { recursive: true });
