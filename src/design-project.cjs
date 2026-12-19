const vscode = require("vscode");

const configName = "lloom.design.json";
const designView = "lloom.design";
const configGlob = "**/" + configName;
const sourceGlob = "**/*.{lloom,svg}";
const excluded = "**/{.git,node_modules}/**";
const uriPath = uri => process.platform === "win32" && uri.scheme === "file" ? uri.path.toLowerCase() : uri.path;
const uriKey = uri => uri.with({ path: uriPath(uri) }).toString();
const localPath = (root, uri) => uri.path.slice(root.path.length).replace(/^\//, "");
const parentOf = uri => vscode.Uri.joinPath(uri, "..");
const contains = (root, uri) => root.scheme === uri.scheme && root.authority === uri.authority
  && (uriPath(uri) === uriPath(root) || uriPath(uri).startsWith(uriPath(root).replace(/\/$/, "") + "/"));

function registerDesignProject(assets) {
  const editor = vscode.window.registerCustomEditorProvider(designView, {
    resolveCustomTextEditor(document, panel) {
      bindProject(panel, assets, document);
    },
  }, { webviewOptions: { retainContextWhenHidden: true } });
  const command = vscode.commands.registerCommand("lloom.openDesignProject", async uri => {
    try {
      const config = await pickProject(uri);
      if (config) await vscode.commands.executeCommand("vscode.openWith", config, designView);
    } catch (error) {
      void vscode.window.showErrorMessage("lloom Design: " + error.message);
    }
  });
  return vscode.Disposable.from(editor, command);
}

async function pickProject(uri) {
  if (uri?.path?.endsWith("/" + configName)) return uri;
  const active = vscode.window.activeTextEditor?.document.uri;
  const configs = await vscode.workspace.findFiles(configGlob, excluded);
  if (configs.length === 1) return configs[0];
  if (configs.length) {
    const nearest = active && configs.filter(config => contains(parentOf(config), active))
      .sort((first, second) => second.path.length - first.path.length)[0];
    if (nearest) return nearest;
    const selected = await vscode.window.showQuickPick(configs.map(config => ({
      label: vscode.workspace.asRelativePath(parentOf(config), true), description: configName, config,
    })), { placeHolder: "选择 lloom 设计工程" });
    return selected?.config;
  }
  return browseForProject();
}

async function browseForProject() {
  const selected = await vscode.window.showOpenDialog({
    canSelectMany: false, filters: { "lloom 工程配置": ["json"] }, openLabel: "打开 lloom 设计工程",
  });
  const config = selected?.[0];
  if (config && !config.path.endsWith("/" + configName))
    throw new Error("请选择 " + configName);
  return config;
}

function bindProject(panel, assets, configDocument) {
  const { webview } = panel;
  webview.options = { enableScripts: true, localResourceRoots: [assets] };
  const config = configDocument.uri;
  const root = parentOf(config);
  let sources = new Map();
  let timer;
  let revision = 0;
  let ready = false;
  let disposed = false;
  const read = async uri => vscode.workspace.textDocuments.find(document => uriKey(document.uri) === uriKey(uri))?.getText()
    ?? new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  const scan = async () => {
    const request = ++revision;
    try {
      const [files, configs] = await Promise.all([
        vscode.workspace.findFiles(new vscode.RelativePattern(root, sourceGlob), excluded),
        vscode.workspace.findFiles(new vscode.RelativePattern(root, configGlob), excluded),
      ]);
      const nested = configs.filter(uri => uriKey(uri) !== uriKey(config)).map(parentOf);
      const entries = await Promise.all(files.filter(uri => !nested.some(folder => contains(folder, uri)))
        .sort((first, second) => first.path.localeCompare(second.path))
        .map(async uri => [localPath(root, uri), uri, await read(uri)]));
      if (disposed || request !== revision) return;
      const designs = entries.filter(([path]) => /\.lloom$/i.test(path));
      sources = new Map(designs.map(([path, uri]) => [path, uri]));
      const content = entries => entries.map(([path, , source]) => [path, source]);
      void webview.postMessage({
        type: "project", config: configDocument.getText(), sources: content(designs),
        dirty: configDocument.isDirty || vscode.workspace.textDocuments.some(document => document.isDirty && contains(root, document.uri) && /\.lloom$/i.test(document.uri.path)),
        overlays: content(entries.filter(([path]) => /\.svg$/i.test(path))),
      });
    } catch (error) {
      if (!disposed && request === revision) void webview.postMessage({ type: "error", message: error.message });
    }
  };
  function schedule() {
    if (!ready || disposed) return;
    revision++;
    clearTimeout(timer);
    timer = setTimeout(() => void scan(), 150);
  }
  const messages = webview.onDidReceiveMessage(async message => {
    if (message.type === "ready") {
      ready = true;
      schedule();
      return;
    }
    if (message.type === "openProject") {
      try {
        const selected = await browseForProject();
        if (selected) await vscode.commands.executeCommand("vscode.openWith", selected, designView);
      } catch (error) {
        void vscode.window.showErrorMessage("lloom Design: " + error.message);
      }
      return;
    }
    if (message.type === "createPage") {
      let error;
      try {
        const { path, source } = message;
        if (typeof path !== "string" || !/^[^/\\:*?"<>|\x00-\x1f]+\.lloom$/i.test(path) || typeof source !== "string")
          throw new Error("页面文件无效。");
        const target = vscode.Uri.joinPath(root, path);
        const edit = new vscode.WorkspaceEdit();
        edit.createFile(target, { overwrite: false, ignoreIfExists: false, contents: new TextEncoder().encode(source) });
        if (!await vscode.workspace.applyEdit(edit)) throw new Error("无法创建页面。请检查文件名是否已存在。");
        schedule();
      } catch (failure) {
        error = failure.message;
      }
      void webview.postMessage({ type: "pageCreated", error });
      return;
    }
    if (message.type === "saveConfig") {
      let error;
      try {
        await saveConfig(configDocument, message.original, message.draft);
        schedule();
      } catch (failure) {
        error = failure.message;
      }
      void webview.postMessage({ type: "configSaved", error });
      return;
    }
    const target = message.type === "openSource" && sources.get(message.path);
    if (!target) return;
    try {
      const document = await vscode.workspace.openTextDocument(target);
      const viewColumn = vscode.window.visibleTextEditors.find(editor =>
        editor.document === document && editor.viewColumn !== panel.viewColumn)?.viewColumn ?? vscode.ViewColumn.Beside;
      const line = Number.isSafeInteger(message.line) ? Math.min(document.lineCount - 1, Math.max(0, message.line - 1)) : 0;
      const character = document.lineAt(line).firstNonWhitespaceCharacterIndex;
      await vscode.window.showTextDocument(document, { viewColumn, selection: new vscode.Range(line, character, line, character) });
    } catch (error) {
      void vscode.window.showErrorMessage("lloom Design: " + error.message);
    }
  });
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, "**/*.{lloom,json,svg}"));
  const watch = uri => {
    if (uri.path.endsWith("/" + configName) || (!uri.path.includes("/node_modules/") && /\.(lloom|svg)$/i.test(uri.path)))
      schedule();
  };
  watcher.onDidCreate(watch);
  watcher.onDidChange(watch);
  watcher.onDidDelete(watch);
  const changes = vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
    if (contentChanges.length && contains(root, document.uri)) watch(document.uri);
  });
  const saves = vscode.workspace.onDidSaveTextDocument(document => {
    if (contains(root, document.uri)) watch(document.uri);
  });
  const closes = vscode.workspace.onDidCloseTextDocument(document => {
    if (contains(root, document.uri)) watch(document.uri);
  });
  panel.onDidDispose(() => {
    disposed = true;
    clearTimeout(timer);
    watcher.dispose();
    changes.dispose();
    closes.dispose();
    saves.dispose();
    messages.dispose();
  });

  const script = webview.asWebviewUri(vscode.Uri.joinPath(assets, "project-vscode.js"));
  const css = webview.asWebviewUri(vscode.Uri.joinPath(assets, "project-vscode.css"));
  webview.html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <title>lloom Design</title>
  <link rel="stylesheet" href="${css}">
</head>
<body>
  <main></main>
  <section class="project-message">
    <p id="project-status" role="status">正在读取设计工程…</p>
    <button id="open-config" type="button" hidden>编辑工程配置</button>
  </section>
  <div class="design-project project-config-host"></div>
  <script src="${script}"></script>
</body>
</html>`;
}

async function saveConfig(document, original, draft) {
  if (typeof original !== "string" || typeof draft !== "string") throw new Error("工程配置无效。");
  const text = draft.replace(/\r?\n/g, document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n");
  const current = document.getText();
  if (current !== text) {
    if (current !== original) throw new Error("工程配置已在其他编辑器中修改。请重新打开配置面板后再保存。");
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(current.length)), text);
    if (!await vscode.workspace.applyEdit(edit)) throw new Error("无法应用工程配置。");
  }
  if (!await document.save()) throw new Error("无法保存工程配置。");
}

module.exports = { registerDesignProject };
