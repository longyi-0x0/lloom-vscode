import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(import.meta.url);
const env = { ...process.env };
const previousHooks = ["post-merge", "post-rewrite", "post-checkout", "post-commit"];
const mainRef = "refs/heads/main";
const marker = "# Managed by lloom-vscode/scripts/install-local-plugin.mjs";

function run(cwd, executable, args, capture = false) {
  const options = {
    cwd, env, encoding: "utf8", windowsHide: true,
    stdio: capture ? ["ignore", "pipe", "pipe"] : ["ignore", "inherit", "inherit"],
  };
  const result = process.platform === "win32" && /\.cmd$/i.test(executable)
    ? spawnSync([executable, ...args].map(arg => `"${arg}"`).join(" "), [], { ...options, shell: true })
    : spawnSync(executable, args, options);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || `${executable} ${args.join(" ")} failed (${result.status ?? result.signal})`);
  }
  return result.stdout?.trim() ?? "";
}

function git(cwd, ...args) {
  return run(cwd, "git", args, true);
}

function gitPath(cwd, name) {
  return git(cwd, "rev-parse", "--path-format=absolute", "--git-path", name);
}

function shellPath(path) {
  const value = process.platform === "win32" ? path.replaceAll("\\", "/") : path;
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function setup(repo) {
  const hookDir = gitPath(repo, "hooks");
  const hook = join(hookDir, "reference-transaction");
  const isManaged = file => existsSync(file) && readFileSync(file, "utf8").split("\n").includes(marker);
  if (existsSync(hook) && !isManaged(hook)) {
    throw new Error(`Existing Git hook at ${hook}`);
  }

  mkdirSync(hookDir, { recursive: true });
  const installedScript = join(hookDir, "lloom-install-local-plugin.mjs");
  writeFileSync(installedScript, readFileSync(script));
  const content = [
    "#!/bin/sh",
    marker,
    `exec ${shellPath(process.execPath)} ${shellPath(installedScript)} --hook ${shellPath(repo)} "$@"`,
    "",
  ].join("\n");
  writeFileSync(hook, content);
  chmodSync(hook, 0o755);
  for (const name of previousHooks) {
    const file = join(hookDir, name);
    if (isManaged(file)) rmSync(file);
  }
  console.log("[lloom-vscode] Watching local main updates.");
}

function command(name) {
  return process.platform === "win32" ? `${name}.cmd` : name;
}

function vscodeCli() {
  if (env.LLOOM_VSCODE_BIN || env.VSCODE_BIN) return env.LLOOM_VSCODE_BIN || env.VSCODE_BIN;
  if (process.platform === "darwin") {
    const relative = "Visual Studio Code.app/Contents/Resources/app/bin/code";
    for (const directory of ["/Applications", join(homedir(), "Applications")]) {
      const path = join(directory, relative);
      if (existsSync(path)) return path;
    }
  }
  return command("code");
}

function installPlugin(source, repo, workspace) {
  const output = mkdtempSync(join(tmpdir(), "lloom-vscode-"));
  try {
    const design = resolve(repo, "../lloom-design");
    const entry = "src/project-vscode.ts";
    env.LLOOM_SKILLS_ROOT ||= resolve(repo, "../../skills");
    if (!env.LLOOM_DESIGN_ROOT && workspace && !existsSync(join(source, entry)) && !existsSync(join(design, entry))) {
      // Older VS Code revisions bundle the entry that previously lived in Design.
      const removal = git(design, "log", "-1", "--format=%H", "--diff-filter=D", "HEAD", "--", entry);
      if (removal) {
        const legacyDesign = join(output, "design");
        exportCommit(design, `${removal}^`, legacyDesign);
        run(legacyDesign, command("pnpm"), ["install", "--frozen-lockfile"]);
        env.LLOOM_DESIGN_ROOT = legacyDesign;
      }
    }
    env.LLOOM_DESIGN_ROOT ||= design;
    const vsix = join(output, "lloom-vscode.vsix");
    run(source, command("npx"), ["--yes", "@vscode/vsce@4.1.1", "package", "--no-dependencies", "--out", vsix]);
    run(source, vscodeCli(), ["--install-extension", vsix, "--force"]);
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

function workspaceFor(repo) {
  const parent = git(repo, "rev-parse", "--show-superproject-working-tree");
  const manifest = join(parent, "package.json");
  if (parent && existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).name === "lloom-workspace") {
    return parent;
  }
}

function exportCommit(repo, revision, destination) {
  mkdirSync(destination);
  const archive = join(dirname(destination), "snapshot.tar");
  git(repo, "archive", "--format=tar", `--output=${archive}`, revision);
  run(destination, "tar", ["-xf", archive]);
  rmSync(archive);
}

async function install(repo, fromHook) {
  const workspace = workspaceFor(repo);
  const gitDir = git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir");
  const lock = workspace ? gitPath(workspace, "lloom-plugin-install.lock") : join(gitDir, "lloom-plugin-install.lock");
  const deadline = Date.now() + 180_000;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${lock}`);
      await delay(500);
    }
  }

  let output;
  try {
    const head = git(repo, "rev-parse", fromHook ? mainRef : "HEAD");
    const stamp = join(gitDir, "lloom-vscode-installed");
    if (fromHook && existsSync(stamp) && readFileSync(stamp, "utf8").trim() === head) return;

    console.log(`[lloom-vscode] Building and installing ${head.slice(0, 12)}.`);
    if (workspace) {
      run(workspace, command("pnpm"), ["install", "--frozen-lockfile"]);
      run(workspace, command("pnpm"), ["run", "build"]);
    }
    output = mkdtempSync(join(gitDir, "lloom-plugin-build-"));
    const source = join(output, "source");
    exportCommit(repo, head, source);
    env.LLOOM_UI_ROOT ||= resolve(repo, "../../packages/lloom-ui");
    run(source, command("npm"), ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]);
    installPlugin(source, repo, workspace);
    writeFileSync(stamp, `${head}\n`);
  } finally {
    if (output) rmSync(output, { recursive: true, force: true });
    rmSync(lock, { recursive: true, force: true });
  }
}

async function main() {
  const [mode, hookRepo, phase] = process.argv.slice(2);
  const fromHook = mode === "--hook";
  if (fromHook) {
    const updates = readFileSync(0, "utf8").trim().split("\n");
    if (phase !== "committed") return;
    const changed = updates.some(line => {
      const [oldId, newId, ref] = line.split(" ");
      return ref === mainRef && oldId !== newId && /^[a-f0-9]{40,64}$/.test(newId) && !/^0+$/.test(newId);
    });
    if (!changed) return;
  }

  // A Git hook may inherit its repository and index paths from its caller.
  for (const key of git(process.cwd(), "rev-parse", "--local-env-vars").split("\n")) delete env[key];
  env.PATH = [dirname(process.execPath), env.PATH].filter(Boolean).join(delimiter);
  const repo = fromHook ? hookRepo : resolve(dirname(script), "..");
  if (mode === "--setup") return setup(repo);
  await install(repo, fromHook);
}

main().catch(error => {
  console.error(`[lloom-vscode] Local installation failed: ${error.message}`);
  process.exitCode = 1;
});
