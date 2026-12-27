import { cpSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const ui = resolve(root, process.env.LLOOM_UI_ROOT || "../../packages/lloom-ui");
const skills = resolve(root, process.env.LLOOM_SKILLS_ROOT || "../../skills");
if (!existsSync(resolve(ui, "dist/project.js")))
  throw new Error("Build lloom-ui first or set LLOOM_UI_ROOT to a built lloom-ui checkout.");

const fromUi = createRequire(resolve(ui, "package.json"));
const shared = Object.fromEntries([
  "@lonyi/lloom-ui/gallery", "@lonyi/lloom-ui/gallery-catalog",
  "@lonyi/lloom-ui/gallery.css", "@lonyi/lloom-ui/ui.css",
  "@lonyi/lloom-ui/project", "@lonyi/lloom-ui/project.css", "@lonyi/lloom-ui/page-workspace.css",
].map(name => [name, fromUi.resolve(name)]));

await Promise.all([build({
  entryPoints: [resolve(root, "src/extension.cjs")],
  outfile: resolve(root, "dist/extension.cjs"),
  bundle: true,
  platform: "node",
  external: ["vscode"],
  alias: {
    ...shared,
    "lloom-project-config": fromUi.resolve("@lonyi/lloom-project"),
    "lloom-project-discovery": fromUi.resolve("@lonyi/lloom-project/node"),
  },
}), build({
  entryPoints: [resolve(root, "src/webview.js")],
  outdir: resolve(root, "dist"),
  bundle: true,
  target: "chrome128",
  alias: shared,
}), build({
  entryPoints: [resolve(root, "src/project-vscode.ts")],
  outdir: resolve(root, "dist"),
  bundle: true,
  target: "chrome128",
  alias: shared,
})]);

// Ship the shared skills from the skills repository and the host skill from this extension.
const target = resolve(root, "dist/skills");
rmSync(target, { recursive: true, force: true });
for (const name of ["lloom", "lloom-design", "lloom-implement"]) {
  cpSync(resolve(skills, name), resolve(target, name), { recursive: true });
}
cpSync(resolve(root, "skills/lloom-vscode"), resolve(target, "lloom-vscode"), { recursive: true });
