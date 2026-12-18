import { mountOrbit } from "@lonyi/lloom-ui/orbit";
import { createSvgImage } from "@lonyi/lloom-ui/stage";
import "./webview.css";

const vscode = acquireVsCodeApi();
const root = document.getElementById("gallery");
const icons = {
  chevron: "M4 7l5 5 5-5",
  search: "M12 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M11 12l5 5",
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
const gridScales = [0.75, 1, 1.5, 2, 3, 4];
const gridZoom = {
  overview: gridScales.includes(restored.gridZoom?.overview) ? restored.gridZoom.overview : 1,
  comparison: gridScales.includes(restored.gridZoom?.comparison) ? restored.gridZoom.comparison : 1,
};
let selection = restored.selection ?? null;
let layered = Boolean(restored.layered);
let catalog = { components: [], diagnostics: [] };
let groups = new Map();
let stageView;
const browsePositions = new Map();
const tiles = new Map();
const stateCards = new Map();

function save() {
  vscode.setState({ selection, layered, query: search.value, gridZoom });
  vscode.postMessage({ type: "navigation", canGoBack: Boolean(selection) });
}

const toolbar = element("header", "toolbar");
const overviewHeading = element("h1", "overview-heading", "全部 Region");
overviewHeading.tabIndex = -1;
const overviewCount = element("span", "muted subtitle");
const detailBar = element("header", "detail-bar");
const breadcrumbs = element("nav", "breadcrumbs");
breadcrumbs.setAttribute("aria-label", "面包屑");
const overviewLink = button("breadcrumb-back", () => select(null), "全部 Region");
const heading = element("h1", "view-heading");
heading.tabIndex = -1;
const subtitle = element("span", "muted subtitle");
const dimensions = element("span", "muted dimensions");
const filter = element("label", "filter");
const search = element("input");
search.type = "search";
search.placeholder = "筛选 Region 或状态";
search.setAttribute("aria-label", search.placeholder);
search.value = restored.query ?? "";
search.addEventListener("input", () => {
  content.scrollTop = 0;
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
const actions = element("div", "toolbar-actions");
const overviewZoom = zoomControls("overview");
const comparisonZoom = zoomControls("comparison");
actions.append(comparisonZoom, dimensions, reset, view);
toolbar.append(overviewHeading, overviewCount, overviewZoom, filter);
detailBar.append(breadcrumbs, subtitle, actions);

const content = element("div", "content");
const stateRail = element("nav", "state-rail");
stateRail.setAttribute("aria-label", "切换状态");
stateRail.hidden = true;
const body = element("div", "gallery-body");
body.append(content, stateRail);
const diagnostics = element("details", "diagnostics");
const summary = element("summary");
const issueCount = element("span");
summary.append(icon("chevron"), issueCount);
const issues = element("ul");
diagnostics.append(summary, issues);
root.append(toolbar, detailBar, body, diagnostics);

function zoomControls(mode) {
  const group = element("div", "grid-zoom");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "网格缩放");
  const smaller = button("tool", () => change(-1), "−");
  const larger = button("tool", () => change(1), "+");
  smaller.title = "缩小格子";
  larger.title = "放大格子";
  smaller.setAttribute("aria-label", smaller.title);
  larger.setAttribute("aria-label", larger.title);
  group.append(smaller, larger);

  function update() {
    const index = gridScales.indexOf(gridZoom[mode]);
    smaller.disabled = index === 0;
    larger.disabled = index === gridScales.length - 1;
    root.style.setProperty(`--${mode}-zoom`, gridZoom[mode]);
  }
  function change(step) {
    gridZoom[mode] = gridScales[gridScales.indexOf(gridZoom[mode]) + step];
    update();
    save();
  }
  update();
  return group;
}

function hasPreviews() {
  return catalog.components.some(component => component.preview || component.states.some(state => state.preview));
}

function current() {
  const component = catalog.components.find(item => item.id === selection?.componentId);
  const state = component?.states.find(item => item.id === selection?.stateId);
  return { component, state };
}

function select(component, state, fromThumbnail = false) {
  const previous = current();
  if (!previous.state) browsePositions.set(previous.component?.id, content.scrollTop);
  selection = component ? { componentId: component.id, stateId: state?.id ?? null } : null;
  if (!fromThumbnail) layered = false;
  renderView();
  if (!state) content.scrollTop = browsePositions.get(component?.id) ?? 0;
  const trigger = !component ? tiles.get(previous.component?.id) : !state && stateCards.get(previous.state?.id);
  if (!fromThumbnail) (trigger || (component ? heading : overviewHeading)).focus({ preventScroll: true });
  save();
}

function goBack() {
  const { component, state } = current();
  if (!component) return;
  if (state && component.states.length > 1) select(component);
  else select(null);
}

function breadcrumbSeparator() {
  const separator = element("span", "muted", "›");
  separator.setAttribute("aria-hidden", "true");
  return separator;
}

function renderBreadcrumbs(component, state) {
  if (!component) return;
  heading.textContent = state?.name ?? component.name;
  heading.setAttribute("aria-current", "page");
  breadcrumbs.replaceChildren(overviewLink, breadcrumbSeparator());
  if (state) {
    const parent = component.states.length > 1
      ? button("breadcrumb-back", goBack, component.name)
      : element("span", undefined, component.name);
    if (parent instanceof HTMLButtonElement) parent.title = "返回状态对照";
    breadcrumbs.append(parent, breadcrumbSeparator());
  }
  breadcrumbs.append(heading);
}

function previewImage(preview, label = "") {
  const img = createSvgImage(document, preview.markup, label);
  img.width = preview.width;
  img.height = preview.height;
  img.style.setProperty("--image-width", `${preview.width}px`);
  img.draggable = false;
  return img;
}

function status(message) {
  const info = element("p", "status", message);
  info.setAttribute("role", "status");
  return info;
}

const formatSize = (width, height) => `${width} × ${height}`;
const componentCount = count => `${count} 个 Region`;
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
  const tile = button("tile", () => select(component, component.states.length === 1 ? component.states[0] : undefined), surface,
    element("span", "tile-name", component.name), element("span", "tile-detail muted", detail || ""));
  tiles.set(component.id, tile);
  return tile;
}

function renderOverview() {
  const query = normalize(search.value);
  let componentsShown = 0;
  let statesShown = 0;
  content.replaceChildren();
  tiles.clear();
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
  overviewCount.textContent = `${componentCount(componentsShown)} · ${stateCount(statesShown)}`;
  if (!componentsShown) content.append(status("没有匹配的 Region 或状态"));
}

function renderComparison(component) {
  const grid = element("div", "comparison-grid");
  stateCards.clear();
  for (const state of component.states) {
    const surface = element("span", "comparison-preview");
    surface.append(state.preview ? previewImage(state.preview) : element("span", "muted", state.problem ?? "无法预览"));
    const card = button("comparison-card", () => select(component, state), surface,
      element("span", "comparison-name", state.name));
    stateCards.set(state.id, card);
    grid.append(card);
  }
  content.append(grid);
}

let railComponent;
const stateThumbnails = new Map();
function renderStateRail(component, currentState) {
  stateRail.hidden = !currentState || component.states.length < 2;
  if (stateRail.hidden) {
    railComponent = undefined;
    stateThumbnails.clear();
    stateRail.replaceChildren();
    return;
  }
  if (railComponent !== component) {
    railComponent = component;
    stateThumbnails.clear();
    stateRail.replaceChildren();
    stateRail.scrollTop = 0;
    for (const state of component.states) {
      const surface = element("span", "state-thumbnail-image");
      if (state.preview) {
        const image = previewImage(state.preview);
        image.loading = "lazy";
        surface.append(image);
      } else {
        surface.append(element("span", "muted", "无法预览"));
      }
      const thumbnail = button("state-thumbnail", () => {
        if (current().state !== state) select(component, state, true);
      }, surface, element("span", "comparison-name", state.name));
      thumbnail.title = state.name;
      stateThumbnails.set(state.id, thumbnail);
      stateRail.append(thumbnail);
    }
  }
  for (const [id, thumbnail] of stateThumbnails) {
    if (id === currentState.id) thumbnail.setAttribute("aria-current", "true");
    else thumbnail.removeAttribute("aria-current");
  }
  stateThumbnails.get(currentState.id)?.scrollIntoView({ block: "nearest" });
}

function renderStack(stack, name) {
  const stage = element("div", "stack-stage");
  stage.tabIndex = 0;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", `${name} · 分层预览`);
  const scene = element("div", "stack-scene");
  scene.style.setProperty("--stack-width", `${stack.width}px`);
  scene.style.setProperty("--stack-ratio", stack.width / stack.height);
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
  stageView = mountOrbit(stage, { active: () => true, initial: { tilt: 58, rotation: -12 } });
  stage.addEventListener("keydown", event => stageView.handleKey(event));
}

function renderView() {
  stageView?.destroy();
  stageView = undefined;
  content.replaceChildren();
  tiles.clear();
  stateCards.clear();
  content.scrollTop = 0;
  const { component, state } = current();
  const available = hasPreviews();
  const overview = available && !component;
  const compare = available && !state && (component?.states.length ?? 0) > 1;
  const item = state ?? component;
  const preview = item?.preview;
  const activeStack = Boolean(preview?.stack && layered);

  toolbar.hidden = !overview;
  detailBar.hidden = !component;
  renderBreadcrumbs(component, state);
  subtitle.hidden = !compare;
  comparisonZoom.hidden = !compare;
  dimensions.hidden = !preview;
  dimensions.textContent = preview ? formatSize(preview.width, preview.height) : "";
  view.hidden = !preview?.stack;
  view.setAttribute("aria-pressed", String(activeStack));
  reset.hidden = !activeStack;

  content.className = `content ${overview ? "overview" : compare ? "comparison" : "canvas"}`;
  if (overview) {
    renderOverview();
  } else if (compare) {
    subtitle.textContent = stateCount(component.states.length);
    renderComparison(component);
  } else if (activeStack) {
    renderStack(preview.stack, state?.name ?? component.name);
  } else if (preview) {
    content.append(previewImage(preview, item.name));
  } else {
    const message = available && item ? item.problem : undefined;
    content.append(status(message ?? (catalog.diagnostics.length ? "无法预览当前文件" : "当前文件没有声明 Region")));
  }
  renderStateRail(component, state);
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

toolbar.hidden = detailBar.hidden = diagnostics.hidden = true;
root.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !selection) return;
  event.preventDefault();
  goBack();
});
window.addEventListener("message", ({ data }) => {
  if (data?.type === "back") {
    goBack();
    return;
  }
  if (!data?.catalog) return;
  const scrollTop = content.scrollTop;
  catalog = data.catalog;
  groups = new Map();
  for (const component of catalog.components) {
    const group = component.group.join(" / ");
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(component);
  }

  const { component, state } = current();
  if (!component || !hasPreviews()) selection = null;
  else if (!state) selection.stateId = component.states.length === 1 ? component.states[0].id : null;
  renderDiagnostics();
  renderView();
  content.scrollTop = scrollTop;
  save();
});

vscode.postMessage("ready");
