const vscode = require("vscode");
const { buildCatalog } = require("./catalog.mjs");
const { importOptions } = require("./imports.cjs");

function activate(context) {
  const assets = vscode.Uri.joinPath(context.extensionUri, "dist");

  context.subscriptions.push(vscode.window.registerCustomEditorProvider("lloom.gallery", {
    resolveCustomTextEditor(document, panel) {
      const { webview } = panel;
      webview.options = { enableScripts: true, localResourceRoots: [assets] };

      const sendDocument = () => {
        const path = vscode.workspace.asRelativePath(document.uri);
        const source = document.getText();
        const options = document.uri.scheme === "file"
          ? importOptions(document.uri.fsPath, path => vscode.workspace.textDocuments.find(open =>
            open.uri.scheme === "file" && open.isDirty && open.uri.fsPath === path
          )?.getText())
          : undefined;
        void webview.postMessage({ catalog: buildCatalog(path, source, options) });
      };
      const ready = webview.onDidReceiveMessage(message => {
        if (message === "ready") sendDocument();
        if (message?.type === "openSource" && Number.isSafeInteger(message.line)) {
          const line = Math.max(0, Math.min(document.lineCount - 1, message.line - 1));
          const character = document.lineAt(line).firstNonWhitespaceCharacterIndex;
          const selection = new vscode.Range(line, character, line, character);
          const editor = vscode.window.visibleTextEditors.find(editor =>
            editor.document === document && editor.viewColumn !== panel.viewColumn);
          const viewColumn = editor?.viewColumn ?? vscode.ViewColumn.Beside;
          void vscode.window.showTextDocument(document, { viewColumn, selection });
        }
      });
      const changes = vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document === document) sendDocument();
      });
      panel.onDidDispose(() => {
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
