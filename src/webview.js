import { mountGallery } from "@lonyi/lloom-ui/gallery";
import "@lonyi/lloom-ui/gallery.css";
import "@lonyi/lloom-ui/ui.css";
import "./webview.css";

const vscode = acquireVsCodeApi();
const root = document.getElementById("gallery");
const state = vscode.getState() ?? {};
let hash = state.hash || "#";

function save() {
  vscode.setState(state);
  vscode.postMessage({ type: "navigation", canGoBack: hash !== "#" });
}

const gallery = mountGallery(root, {
  query: state.query,
  onQueryChange(query) {
    state.query = query;
    save();
  },
  navigation: {
    read: () => hash,
    go(next) {
      hash = state.hash = next;
      save();
    },
    subscribe: () => () => {},
  },
  emptyMessage: { title: "此文件没有可预览的 Region。" },
});
gallery.showMessage({ title: "正在读取文件…", busy: true });

root.addEventListener("keydown", event => {
  if (event.key === "Escape" && gallery.back()) event.preventDefault();
});
window.addEventListener("message", ({ data }) => {
  if (data?.type === "back") gallery.back();
  if (!data?.catalog) return;
  if (!state.hash && state.selection) {
    const component = data.catalog.components.find(item => item.id === state.selection.componentId);
    if (component) {
      const params = new URLSearchParams({ file: component.path, region: component.id });
      if (state.selection.stateId) params.set("state", state.selection.stateId);
      gallery.open("#" + params);
    }
    delete state.selection;
  }
  gallery.update(data.catalog, { resetMissingSelection: true });
  save();
});
vscode.postMessage("ready");
