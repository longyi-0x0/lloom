import { mountBrowserGallery } from "../../../apps/design/src/gallery/browser-view.ts";
import "./report-view.css";

const data = JSON.parse(document.getElementById("gallery-data").textContent);
const labels = {
  passed: "通过", failed: "失败", review: "待复核", unverified: "未验证", "not-required": "无需验证",
  "missing-implementation": "缺少实现", "missing-state": "状态未覆盖", ambiguous: "请选择候选实现",
  timeout: "运行超时", "play-failed": "准备状态失败", "design-error": "设计无法渲染", capturing: "正在采集…",
};
const label = status => labels[status] ?? "未采集";
let selectedTarget;
let mode = "split";
let opacity = 50;

function add(parent, tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function figure(parent, name, source, placeholder) {
  const item = add(parent, "figure");
  add(item, "figcaption", name);
  const viewport = add(item, "div", undefined, "lloom-fidelity-image");
  if (!source) return add(viewport, "p", placeholder);
  const image = add(viewport, "img");
  image.alt = name;
  image.src = source;
  return image;
}

function pair(container, row, preview) {
  const panel = add(container, "div", undefined, "lloom-fidelity-pictures");
  const baseline = row?.images?.design ??
    (preview && "data:image/svg+xml," + encodeURIComponent(preview.markup));
  figure(panel, "设计", baseline, "设计无法渲染");
  const status = row?.mapping === "present" ? row.execution : row?.mapping;
  figure(panel, "实现", row?.images?.actual, label(status));
}

function ratioOf(row) {
  return new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 }).format(row.visual.diffRatio);
}

function describeError(container, row) {
  if (row?.error || row?.play?.error) add(container, "p", row.error ?? row.play.error, "lloom-fidelity-error");
}

function evidence(container, row, preview) {
  container.replaceChildren();
  if (!row?.visual) {
    pair(container, row, preview);
    describeError(container, row);
    return;
  }

  const actions = add(container, "div", undefined, "lloom-fidelity-actions");
  const panel = add(container, "div");
  const pictures = row.images;
  const views = new Map([
    ["split", "并排"], ["overlay", "叠加"], ["diff", "差异"],
  ]);
  const buttons = new Map();
  for (const [id, name] of views) {
    const button = add(actions, "button", name);
    button.type = "button";
    button.onclick = () => {
      mode = id;
      renderImages();
    };
    buttons.set(id, button);
  }

  function renderImages() {
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === mode));
    actions.querySelector("[data-opacity]")?.remove();
    panel.replaceChildren();
    if (mode === "split") {
      pair(panel, row, preview);
      return;
    }
    const picturesPanel = add(panel, "div", undefined, "lloom-fidelity-pictures");
    if (mode === "overlay") {
      const base = figure(picturesPanel, "设计与实现", pictures.design);
      const image = add(base.parentNode, "img", undefined, "lloom-fidelity-overlay");
      image.src = pictures.actual;
      image.alt = "实现";
      const control = add(actions, "label", "实现透明度");
      control.dataset.opacity = "";
      const input = add(control, "input");
      Object.assign(input, { type: "range", min: 0, max: 100, value: opacity });
      image.style.opacity = opacity / 100;
      input.oninput = () => {
        opacity = +input.value;
        image.style.opacity = opacity / 100;
      };
    } else {
      figure(picturesPanel, "像素差异", pictures.diff);
    }
  }

  renderImages();

  const summary = add(container, "dl", undefined, "lloom-fidelity-summary");
  add(summary, "dt", "视觉");
  add(summary, "dd", label(row.visual.status) + " · " + ratioOf(row));
  if (row.geometry) {
    add(summary, "dt", "外框");
    add(summary, "dd", label(row.geometry.status));
  }
  add(summary, "dt", "行为");
  add(summary, "dd", label(row.behavior.status));
  for (const check of row.constraints) {
    add(summary, "dt", check.requirement);
    add(summary, "dd", label(check.status));
  }
  if (row.visual.overflow) add(container, "p", "实现超出设计取景范围。");
  if (row.behavior.error) add(container, "p", row.behavior.error);
  for (const check of row.behavior.checks.filter(item => item.status === "failed")) {
    const details = [check.assertion, check.error];
    if (Object.hasOwn(check, "observed")) details.push("实际 " + JSON.stringify(check.observed));
    if (Object.hasOwn(check, "expected")) details.push("预期 " + JSON.stringify(check.expected));
    add(container, "p", details.filter(Boolean).join(" · "));
  }
}

function summary(container, component, rows) {
  container.replaceChildren();
  const mapped = rows.filter(row => row.mapping === "present").length;
  add(container, "p", `状态映射 ${mapped} / ${component.states.length}`);
  const comparisons = add(container, "div", undefined, "lloom-fidelity-comparisons");
  for (const state of component.states) {
    const row = rows.find(result => result.state === state.id);
    const section = add(comparisons, "section");
    const heading = add(section, "header");
    const link = add(add(heading, "h2"), "a", state.name);
    link.href = "#" + new URLSearchParams({ file: component.path, region: component.id, state: state.id });
    if (row?.visual) {
      const visual = `视觉${label(row.visual.status)} ${ratioOf(row)}`;
      add(heading, "span", visual + " · 行为" + label(row.behavior.status));
    }
    pair(section, row, state.preview);
    describeError(section, row);
  }
}

function liveView(root, component, selected, rows) {
  const source = rows.find(row => row.live)?.live;
  const framework = { "@lonyi/lloom-react": "React", "@lonyi/lloom-vue": "Vue" };
  if (source) add(root, "p", framework[source.sdk] + " · " + source.source, "lloom-live-source");
  const list = add(root, "div", undefined, "lloom-fidelity-comparisons");
  const states = selected ? [selected] : component.states.length ? component.states : [component];
  const cleanups = [];
  for (const item of states) {
    const state = item === component ? null : item.id;
    const row = rows.find(row => row.state === state);
    const section = add(list, "section");
    const header = add(section, "header");
    const link = add(add(header, "h2"), "a", item.name);
    const route = { file: component.path, region: component.id };
    if (state !== null) route.state = state;
    link.href = "#" + new URLSearchParams(route);
    const status = add(header, "span");
    status.setAttribute("aria-live", "polite");
    const panel = add(section, "div", undefined, "lloom-fidelity-pictures");
    const preview = item.preview;
    figure(panel, "设计", preview && "data:image/svg+xml," + encodeURIComponent(preview.markup), "设计无法渲染");
    const holder = figure(panel, "实时组件", null, preview ? label(row?.mapping) : "设计无法渲染");
    if (!preview || row?.mapping !== "present") continue;
    const frame = document.createElement("iframe");
    frame.title = item.name + " · 实时组件";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.width = Math.ceil(preview.width);
    frame.height = Math.ceil(preview.height);
    frame.src = row.live.url;
    status.textContent = "加载中…";
    const timer = setTimeout(() => { status.textContent = "加载超时"; }, 15000);
    function receive(event) {
      if (event.source !== frame.contentWindow || !event.data?.lloom) return;
      clearTimeout(timer);
      status.textContent = event.data.error ?? event.data.event ?? "";
    }
    window.addEventListener("message", receive);
    cleanups.push(() => {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    });
    holder.replaceWith(frame);
  }
  return () => {
    for (const cleanup of cleanups) cleanup();
    root.remove();
  };
}

const rowsFor = component => data.cases.filter(row => row.path === component.path && row.region === component.id);

function compareView(root, component, state, preview, rows) {
  root.replaceChildren();
  const targets = [...new Set(rows.map(row => row.target).filter(Boolean))];
  const render = (container, selection) => {
    if (!state && component.states.length) summary(container, component, selection);
    else evidence(container, selection.find(item => item.state === (state?.id ?? null)), preview);
  };
  if (targets.length <= 1) {
    if (!data.snapshot && targets.length) add(root, "p", "验收报告 · " + targets[0], "lloom-live-source");
    render(add(root, "div"), rows);
    return;
  }
  const controls = add(root, "div", undefined, "lloom-fidelity-target");
  const targetLabel = add(controls, "label", "实现目标");
  const target = add(targetLabel, "select");
  for (const name of targets) add(target, "option", name).value = name;
  target.value = targets.includes(selectedTarget) ? selectedTarget : targets[0];
  const content = add(root, "div");
  function select() {
    selectedTarget = target.value;
    render(content, rows.filter(row => row.target === selectedTarget));
  }
  target.onchange = select;
  select();
}

const captures = new Map();
if (data.snapshot) {
  const changes = new EventSource("changes");
  changes.onmessage = () => location.reload();
  window.addEventListener("pagehide", () => changes.close(), { once: true });
}

function capture(component, recapture) {
  const id = component.snapshotId;
  const get = captures.get(id);
  if (get && (!recapture || get.pending)) return get;
  const request = { pending: true };
  request.result = fetch((recapture ? "recapture/" : "snapshots/") + id, { method: "POST" }).then(async response => {
    if (!response.ok) throw new Error(await response.text() || "刷新画廊后重试。");
    return response.json();
  }).catch(error => {
    captures.delete(id);
    throw error;
  }).finally(() => { request.pending = false; });
  captures.set(id, request);
  return request;
}

function snapshotView(root, component, state, preview, inventory, signal) {
  const mapped = inventory.some(row => row.mapping === "present");
  const toolbar = add(root, "div", undefined, "lloom-snapshot-toolbar");
  const status = add(toolbar, "p");
  status.setAttribute("role", "status");
  const actions = add(toolbar, "div", undefined, "lloom-fidelity-actions");
  const body = add(root, "div");
  const diagnostics = add(root, "div", undefined, "lloom-fidelity-error");
  const empty = (component.states.length ? component.states : [{ id: null }]).map(item => ({
    state: item.id, mapping: "missing-implementation",
  }));
  const show = rows => compareView(body, component, state, preview, rows.length ? rows : empty);
  if (!mapped || component.problem) {
    status.textContent = component.problem ?? label(inventory.find(row => row.mapping === "ambiguous")?.mapping ?? "missing-implementation");
    show(inventory);
    return;
  }
  const retry = add(actions, "button", "重新采集");
  retry.type = "button";
  if (data.snapshot.live && (!state || inventory.some(row => row.state === state.id && row.mapping === "present"))) {
    const form = add(actions, "form");
    form.method = "POST";
    form.target = "_blank";
    form.rel = "noopener";
    form.action = "live/" + component.snapshotId + (state ? "/" + component.states.indexOf(state) : "");
    const open = add(form, "button", "实时预览");
    open.type = "submit";
  }
  function showProgress(execution) {
    show(inventory.map(row => row.mapping === "present" ? { ...row, execution } : row));
  }
  async function load(recapture = false) {
    const request = capture(component, recapture);
    retry.setAttribute("aria-disabled", "true");
    diagnostics.replaceChildren();
    if (request.pending) {
      status.textContent = label("capturing");
      showProgress("capturing");
    }
    try {
      const result = await request.result;
      if (signal.aborted) return;
      const targets = [...new Set(result.rows.map(row => row.target))];
      status.textContent = targets.length === 1 ? "实现快照 · " + targets[0] : "实现快照";
      show(result.rows);
      for (const issue of result.diagnostics ?? []) add(diagnostics, "p", issue.message);
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = "采集失败";
      showProgress("failed");
      add(diagnostics, "p", error.message);
    } finally {
      if (!signal.aborted) retry.removeAttribute("aria-disabled");
    }
  }
  retry.onclick = () => {
    if (!retry.hasAttribute("aria-disabled")) load(true);
  };
  load();
}

const view = {
  id: "fidelity",
  label: "对照",
  summary: true,
  available({ component }) {
    return Boolean(data.snapshot) || rowsFor(component).length > 0;
  },
  mount(container, { component, state, preview }, signal) {
    const rows = rowsFor(component);
    const root = add(container, "section", undefined, "lloom-fidelity");
    if (data.live) return liveView(root, component, state, rows);
    if (data.snapshot) snapshotView(root, component, state, preview, rows, signal);
    else compareView(root, component, state, preview, rows);
    return () => root.remove();
  },
};
mountBrowserGallery(document.getElementById("gallery"), { views: [view], defaultView: view.id }).update(data.catalog);
