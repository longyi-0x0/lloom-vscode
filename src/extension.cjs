const vscode = require("vscode");
const { buildFileCatalog } = require("@lonyi/lloom-ui/gallery-catalog");
const { importOptions } = require("./imports.cjs");
const { registerDesignProject } = require("./design-project.cjs");

function activate(context) {
  const assets = vscode.Uri.joinPath(context.extensionUri, "dist");
  context.subscriptions.push(registerDesignProject(assets));
  let activeGallery;
  const updateBackCommand = () => vscode.commands.executeCommand(
    "setContext", "lloom.gallery.canGoBack", Boolean(activeGallery?.canGoBack),
  );
  context.subscriptions.push(vscode.commands.registerCommand("lloom.gallery.back", () =>
    activeGallery?.panel.webview.postMessage({ type: "back" })));

  context.subscriptions.push(vscode.window.registerCustomEditorProvider("lloom.gallery", {
    resolveCustomTextEditor(document, panel) {
      const { webview } = panel;
      webview.options = { enableScripts: true, localResourceRoots: [assets] };
      const gallery = { panel, canGoBack: false };
      const updateActiveGallery = () => {
        if (panel.active) activeGallery = gallery;
        else if (activeGallery === gallery) activeGallery = undefined;
        else return;
        void updateBackCommand();
      };
      const viewState = panel.onDidChangeViewState(updateActiveGallery);
      updateActiveGallery();

      const sendDocument = () => {
        const path = vscode.workspace.asRelativePath(document.uri);
        const source = document.getText();
        const options = document.uri.scheme === "file"
          ? importOptions(document.uri.fsPath, path => vscode.workspace.textDocuments.find(open =>
            open.uri.scheme === "file" && open.isDirty && open.uri.fsPath === path
          )?.getText())
          : undefined;
        void webview.postMessage({ catalog: buildFileCatalog(path, source, options) });
      };
      const ready = webview.onDidReceiveMessage(message => {
        if (message === "ready") sendDocument();
        if (message?.type === "navigation" && gallery.canGoBack !== message.canGoBack) {
          gallery.canGoBack = message.canGoBack === true;
          if (activeGallery === gallery) void updateBackCommand();
        }
      });
      const changes = vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document === document) sendDocument();
      });
      panel.onDidDispose(() => {
        if (activeGallery === gallery) {
          activeGallery = undefined;
          void updateBackCommand();
        }
        viewState.dispose();
        ready.dispose();
        changes.dispose();
      });

      const script = webview.asWebviewUri(vscode.Uri.joinPath(assets, "webview.js"));
      const css = webview.asWebviewUri(vscode.Uri.joinPath(assets, "webview.css"));
      webview.html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <title>lloom Gallery</title>
  <link rel="stylesheet" href="${css}">
</head>
<body>
  <main id="gallery"></main>
  <script src="${script}"></script>
</body>
</html>`;
    }
  }, { supportsMultipleEditorsPerDocument: true }));
}

module.exports = { activate };
