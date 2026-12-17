import { mountOrbit } from "@lonyi/lloom-ui/orbit";
import { createSvgImage } from "@lonyi/lloom-ui/stage";
import "./webview.css";

const vscode = acquireVsCodeApi();
const root = document.getElementById("gallery");
const compact = matchMedia("(max-width: 560px)");
const icons = {
  catalog: "M1 2h16v14H1z M7 2v14",
  chevron: "M4 7l5 5 5-5",
  region: "M9 3l6 6-6 6-6-6z",
  state: "M5.5 4h7v10l-3.5-2-3.5 2z",
  search: "M12 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M11 12l5 5",
  source: "M5 4 0 9l5 5 M13 4l5 5-5 5 M11 2 7 16",
  layers: "M9 2l8 4-8 4-8-4z M1 9l8 4 8-4 M1 12l8 4 8-4",
  reset: "M3 3v5h5 M3 8a6 6 0 1 1 .7 5",
  error: "M15 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M6 6l6 6 M12 6l-6 6",
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const svgElement = (tag, attributes) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

function icon(name) {
  const svg = svgElement("svg", { class: `icon icon-${name}`, viewBox: "0 0 18 18", "aria-hidden": "true" });
  svg.append(svgElement("path", { d: icons[name] }));
  return svg;
}

function button(className, action, ...content) {
  const control = element("button", className);
  control.type = "button";
  control.append(...content);
  if (action) control.addEventListener("click", action);
  return control;
}

function iconButton(name, label, action, showLabel = false) {
  const control = button("tool", action, icon(name));
  if (showLabel) control.append(element("span", "tool-label", label));
  control.title = label;
  control.setAttribute("aria-label", label);
  return control;
}

const restored = vscode.getState() ?? {};
let selection = restored.selection ?? null;
let layered = Boolean(restored.layered);
let catalogOpen = restored.catalogOpen ?? !compact.matches;
let catalog = { components: [], diagnostics: [] };
let groups = new Map();
let stageView;
const foldedGroups = new Set(restored.foldedGroups);
const foldedComponents = new Set(restored.foldedComponents);
const selectionRows = [];

function save() {
  vscode.setState({
    selection, layered, catalogOpen, query: search.value,
    foldedGroups: [...foldedGroups], foldedComponents: [...foldedComponents],
  });
}

const sidebar = element("nav", "catalog");
sidebar.id = "catalog";
sidebar.setAttribute("aria-label", "组件目录");
const catalogHeader = element("div", "catalog-header");
const closeCatalog = iconButton("catalog", "收起目录", () => setCatalogOpen(false, true));
const count = element("span", "muted catalog-count");
const all = button("all-components", () => select(null), "全部组件", count);
catalogHeader.append(closeCatalog, all);
const tree = element("div", "catalog-tree");
sidebar.append(catalogHeader, tree);

const main = element("div", "main");
const toolbar = element("header", "toolbar");
const openCatalog = iconButton("catalog", "展开目录", () => setCatalogOpen(true, true));
openCatalog.id = "open-catalog";
openCatalog.setAttribute("aria-controls", sidebar.id);
const heading = element("h1", "view-heading");
heading.tabIndex = -1;
const subtitle = element("span", "muted subtitle");
const dimensions = element("span", "muted dimensions");
const filter = element("label", "filter");
const search = element("input");
search.type = "search";
search.placeholder = "筛选组件或状态";
search.setAttribute("aria-label", search.placeholder);
search.value = restored.query ?? "";
search.addEventListener("input", () => {
  renderOverview();
  save();
});
filter.append(icon("search"), search);
const reset = iconButton("reset", "重置视角", () => stageView?.reset());
const view = iconButton("layers", "分层", () => {
  layered = !layered;
  renderView();
  save();
}, true);
const source = iconButton("source", "源码", () => {
  const { component, state } = current();
  openSource(state?.firstLine ?? component?.line ?? catalog.diagnostics[0]?.line ?? 1);
}, true);
const actions = element("div", "toolbar-actions");
actions.append(dimensions, reset, view, source);
toolbar.append(openCatalog, heading, subtitle, filter, actions);

const content = element("div", "content");
const diagnostics = element("details", "diagnostics");
const summary = element("summary");
const issueCount = element("span");
summary.append(icon("chevron"), issueCount);
const issues = element("ul");
diagnostics.append(summary, issues);
main.append(toolbar, content, diagnostics);
root.append(sidebar, main);

function openSource(line) {
  vscode.postMessage({ type: "openSource", line });
}

function hasPreviews() {
  return catalog.components.some(component => component.preview || component.states.some(state => state.preview));
}

function updateCatalogVisibility() {
  sidebar.hidden = !catalogOpen || !hasPreviews();
  openCatalog.hidden = !sidebar.hidden || !hasPreviews();
  openCatalog.setAttribute("aria-expanded", String(!sidebar.hidden));
}

function setCatalogOpen(open, moveFocus = false) {
  catalogOpen = open;
  updateCatalogVisibility();
  if (moveFocus) (open ? closeCatalog : openCatalog).focus();
  save();
}

compact.addEventListener("change", () => setCatalogOpen(!compact.matches));

function current() {
  const component = catalog.components.find(item => item.id === selection?.componentId);
  const state = component?.states.find(item => item.id === selection?.stateId);
  return { component, state };
}

function select(component, state, focusHeading = false) {
  selection = component ? { componentId: component.id, stateId: state?.id ?? null } : null;
  layered = false;
  updateSelectionRows();
  renderView();
  if (focusHeading) heading.focus();
  save();
}

function selectComponent(component, focusHeading) {
  select(component, component.states.length === 1 ? component.states[0] : undefined, focusHeading);
}

function setCurrent(control, selected) {
  if (selected) control.setAttribute("aria-current", "true");
  else control.removeAttribute("aria-current");
}

function updateSelectionRows() {
  catalogHeader.classList.toggle("selected", !selection);
  setCurrent(all, !selection);
  for (const { row, control, componentId, stateId } of selectionRows) {
    const selected = componentId === selection?.componentId && stateId === selection?.stateId;
    row.classList.toggle("selected", selected);
    setCurrent(control, selected);
  }
}

function disclosure(control, children, folded, key) {
  const update = () => {
    children.hidden = folded.has(key);
    control.setAttribute("aria-expanded", String(!children.hidden));
  };
  control.addEventListener("click", () => {
    if (folded.has(key)) folded.delete(key);
    else folded.add(key);
    update();
    save();
  });
  update();
}

function componentRow(component) {
  const container = element("div");
  const row = element("div", "component-row");
  const label = [...component.group.slice(1), component.name].join(" / ");
  const control = button("tree-link", () => selectComponent(component), icon("region"), element("span", "row-label", label));
  control.title = label;
  selectionRows.push({ row, control, componentId: component.id, stateId: null });
  if (component.states.length) {
    const toggle = button("component-toggle", undefined, icon("chevron"));
    toggle.setAttribute("aria-label", `${component.name}的状态`);
    const children = element("div", "state-rows");
    for (const state of component.states) {
      const stateRow = button("state-row", () => select(component, state), icon("state"), element("span", "row-label", state.name));
      stateRow.title = state.name;
      children.append(stateRow);
      selectionRows.push({ row: stateRow, control: stateRow, componentId: component.id, stateId: state.id });
    }
    row.append(toggle);
    container.append(row, children);
    disclosure(toggle, children, foldedComponents, component.id);
  } else {
    container.append(row);
  }
  row.append(control);
  return container;
}

function renderTree() {
  selectionRows.length = 0;
  count.textContent = catalog.components.length;
  all.setAttribute("aria-label", "全部组件");
  tree.replaceChildren();
  for (const [group, components] of groups) {
    const toggle = button("group-toggle", undefined, icon("chevron"), element("span", "row-label", group || "未分组"));
    const children = element("div");
    children.append(...components.map(componentRow));
    tree.append(toggle, children);
    disclosure(toggle, children, foldedGroups, group);
  }
  updateSelectionRows();
}

function previewImage(preview, label = "") {
  const img = createSvgImage(document, preview.markup, label);
  img.width = preview.width;
  img.height = preview.height;
  img.draggable = false;
  return img;
}

function status(message) {
  const info = element("p", "status", message);
  info.setAttribute("role", "status");
  return info;
}

const formatSize = (width, height) => `${width} × ${height}`;
const componentCount = count => `${count} 个组件`;
const stateCount = count => `${count} 个状态`;
const normalize = value => value.toLowerCase().trim();

function overviewTile(component, states) {
  const items = states.length ? states : [component];
  const previews = items.flatMap(item => item.preview ? [item.preview] : []);
  const [first, second] = previews;
  const pair = second && first.width + second.width + 10 <= 200 && Math.max(first.height, second.height) <= 92;
  const surface = element("span", "thumbnail");
  for (const preview of previews.slice(0, pair ? 2 : 1)) {
    const img = previewImage(preview);
    img.loading = "lazy";
    surface.append(img);
  }
  if (!first) surface.append(element("span", "muted", "无法预览"));
  const detail = states.length
    ? states.map(state => state.name).join("  ·  ")
    : component.preview && formatSize(component.width, component.height);
  return button("tile", () => selectComponent(component, true), surface,
    element("span", "tile-name", component.name), element("span", "tile-detail muted", detail || ""));
}

function renderOverview() {
  const query = normalize(search.value);
  let componentsShown = 0;
  let statesShown = 0;
  content.replaceChildren();
  for (const [group, components] of groups) {
    const grid = element("div", "overview-grid");
    for (const component of components) {
      const match = [component.id, component.name, group || "未分组", ...component.group].some(value => normalize(value).includes(query));
      const states = match ? component.states : component.states.filter(state =>
        [state.id, state.name].some(value => normalize(value).includes(query)));
      if (!match && !states.length) continue;
      grid.append(overviewTile(component, states));
      componentsShown++;
      statesShown += states.length;
    }
    if (grid.childElementCount) {
      const section = element("section", "overview-group");
      section.append(element("h2", "group-label muted", group || "未分组"), grid);
      content.append(section);
    }
  }
  subtitle.textContent = `${componentCount(componentsShown)} · ${stateCount(statesShown)}`;
  if (!componentsShown) content.append(status("没有匹配的组件或状态"));
}

function renderComparison(component) {
  const grid = element("div", "comparison-grid");
  for (const state of component.states) {
    const surface = element("span", "comparison-preview");
    surface.append(state.preview ? previewImage(state.preview) : element("span", "muted", state.problem ?? "无法预览"));
    grid.append(button("comparison-card", () => select(component, state, true), surface,
      element("span", "comparison-name", state.name)));
  }
  content.append(grid);
}

function renderStack(stack, name) {
  const stage = element("div", "stack-stage");
  stage.tabIndex = 0;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", `${name} · 分层预览`);
  const scene = element("div", "stack-scene");
  scene.style.setProperty("--stack-width", `${stack.width}px`);
  scene.style.setProperty("--stack-ratio", stack.width / stack.height);
  const guides = svgElement("svg", { class: "stack-guides", viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" });
  guides.append(svgElement("path", { d: "M84 -18l32 36 M-16 82l32 36", "vector-effect": "non-scaling-stroke" }));
  scene.append(guides);
  for (const [index, layer] of stack.layers.toReversed().entries()) {
    const plane = element("div", "stack-plane");
    plane.style.setProperty("--stack-offset", index / (stack.layers.length - 1) - 0.5);
    const img = createSvgImage(document, layer.markup);
    img.draggable = false;
    plane.append(img, element("span", "stack-label muted", `${String(index + 1).padStart(2, "0")}  ${layer.name}`));
    scene.append(plane);
  }
  stage.append(scene);
  content.append(stage);
  stageView = mountOrbit(stage, { active: () => true });
  stage.addEventListener("keydown", event => stageView.handleKey(event));
}

function renderView() {
  stageView?.destroy();
  stageView = undefined;
  content.replaceChildren();
  content.scrollTop = 0;
  const { component, state } = current();
  const available = hasPreviews();
  const overview = available && !component;
  const compare = available && !state && (component?.states.length ?? 0) > 1;
  const item = state ?? component;
  const preview = item?.preview;
  const activeStack = Boolean(preview?.stack && layered);

  heading.textContent = state ? `${component.name}  ›  ${state.name}` : component?.name ?? (overview ? "全部组件" : "");
  heading.hidden = !available;
  subtitle.hidden = !overview && !compare;
  filter.hidden = !overview;
  dimensions.hidden = !preview;
  dimensions.textContent = preview ? formatSize(preview.width, preview.height) : "";
  view.hidden = !preview?.stack;
  view.setAttribute("aria-pressed", String(activeStack));
  reset.hidden = !activeStack;
  actions.hidden = overview;
  source.classList.toggle("separated", Boolean(preview?.stack));

  content.className = `content ${overview ? "overview" : compare ? "comparison" : "canvas"}`;
  if (overview) {
    renderOverview();
  } else if (compare) {
    subtitle.textContent = `${component.id}  ·  ${stateCount(component.states.length)}`;
    renderComparison(component);
  } else if (activeStack) {
    renderStack(preview.stack, state?.name ?? component.name);
  } else if (preview) {
    content.append(previewImage(preview, item.name));
  } else {
    const message = available && item ? item.problem : undefined;
    content.append(status(message ?? (catalog.diagnostics.length ? "无法预览当前文件" : "当前文件没有声明 Region")));
  }
}

function renderDiagnostics() {
  const count = catalog.diagnostics.length;
  if (count && diagnostics.hidden) diagnostics.open = true;
  diagnostics.hidden = !count;
  issueCount.textContent = `诊断 (${count})`;
  issues.replaceChildren(...catalog.diagnostics.map(issue => {
    const row = element("li");
    const file = issue.path.split(/[/\\]/).at(-1);
    const line = issue.line ? `:${issue.line}` : "";
    const location = element("span", "muted", file + line);
    location.title = issue.path + line;
    row.append(icon("error"), element("span", undefined, issue.message), location);
    return row;
  }));
}

sidebar.hidden = openCatalog.hidden = toolbar.hidden = diagnostics.hidden = true;
window.addEventListener("message", ({ data }) => {
  if (!data?.catalog) return;
  catalog = data.catalog;
  groups = new Map();
  for (const component of catalog.components) {
    const group = component.group[0] ?? "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(component);
  }

  const { component, state } = current();
  if (!component || !hasPreviews()) selection = null;
  else if (!state) selection.stateId = component.states.length === 1 ? component.states[0].id : null;
  renderTree();
  updateCatalogVisibility();
  renderDiagnostics();
  renderView();
  toolbar.hidden = false;
  save();
});

vscode.postMessage("ready");
