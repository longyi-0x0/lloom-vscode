import { mountGallery } from "@lonyi/lloom-gallery";
import "@lonyi/lloom-gallery/ui.css";
import "./webview.css";

const vscode = acquireVsCodeApi();
const gallery = mountGallery(document.getElementById("gallery"), {
  emptyMessage: { title: "No regions in this file" },
});

window.addEventListener("message", ({ data }) => {
  if (data?.catalog) {
    gallery.update(data.catalog, { resetMissingSelection: true });
  }
});

vscode.postMessage("ready");
