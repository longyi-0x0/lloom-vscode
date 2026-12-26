import { cpSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const design = resolve(root, process.env.LLOOM_DESIGN_ROOT || "../lloom-design");
const skills = resolve(root, process.env.LLOOM_SKILLS_ROOT || "../../skills");
const entry = resolve(design, "src/project-vscode.ts");
if (!existsSync(entry))
  throw new Error("Set LLOOM_DESIGN_ROOT to a lloom-design checkout.");

const fromDesign = createRequire(resolve(design, "package.json"));
const shared = Object.fromEntries([
  "@lonyi/lloom-core", "@lonyi/lloom-ui/preview", "@lonyi/lloom-ui/orbit", "@lonyi/lloom-ui/stage",
].map(name => [name, fromDesign.resolve(name)]));

await Promise.all([build({
  entryPoints: [resolve(root, "src/extension.cjs")],
  outfile: resolve(root, "dist/extension.cjs"),
  bundle: true,
  platform: "node",
  external: ["vscode"],
  alias: {
    ...shared,
    "lloom-project-config": fromDesign.resolve("@lonyi/lloom-project"),
    "lloom-project-discovery": fromDesign.resolve("@lonyi/lloom-project/node"),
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

// Ship the shared skills from the skills repository and the host skill from this extension.
const target = resolve(root, "dist/skills");
rmSync(target, { recursive: true, force: true });
for (const name of ["lloom", "lloom-design", "lloom-implement"]) {
  cpSync(resolve(skills, name), resolve(target, name), { recursive: true });
}
cpSync(resolve(root, "skills/lloom-vscode"), resolve(target, "lloom-vscode"), { recursive: true });
