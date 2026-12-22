import { mountBrowserGallery } from "./browser-view.js";
import { ignoredDirectory, isProjectFile, scanDesignProject } from "./project.js";

const input = document.createElement("input");
input.type = "file";
input.webkitdirectory = true;
input.multiple = true;
input.hidden = true;
document.body.append(input);

const params = new URLSearchParams(location.search);
const conditions = Object.fromEntries(params.getAll("condition").flatMap(item => {
  const equals = item.indexOf("=");
  return equals > 0 ? [[item.slice(0, equals), item.slice(equals + 1)]] : [];
}));

async function loadProject(entries) {
  const files = [];
  const errors = [];
  for (const [path, source] of entries) {
    try {
      files.push({ path, source: await source() });
    } catch (error) {
      errors.push({ path, message: error.message });
    }
  }
  const selection = new URLSearchParams(location.hash.slice(1));
  return scanDesignProject(files, errors, {
    conditions,
    include(region, path) {
      if (params.get("scope") !== "project") return false;
      if (selection.get("file") === path && selection.get("region") === region.id) return true;
      return !region.annotations?.some(note => !note.conditional && note.name === "page");
    },
  });
}

async function* directoryFiles(directory, prefix = "") {
  for await (const [name, handle] of directory.entries()) {
    if (handle.kind === "file" && isProjectFile(name)) {
      yield [prefix + name, async () => (await handle.getFile()).text()];
    } else if (handle.kind === "directory" && !ignoredDirectory(name)) {
      yield* directoryFiles(handle, prefix + name + "/");
    }
  }
}

let project;
let reselecting = false;
let scanRequest = 0;
function chooseFolder(rescan = false) {
  reselecting = rescan;
  input.click();
}

async function openFolder() {
  if (!window.showDirectoryPicker) {
    chooseFolder();
    return;
  }
  try {
    const directory = await window.showDirectoryPicker();
    const reset = Boolean(project);
    project = {
      name: directory.name,
      async read() {
        const entries = [];
        for await (const entry of directoryFiles(directory)) entries.push(entry);
        return loadProject(entries.sort(([a], [b]) => a.localeCompare(b)));
      },
    };
    refresh(reset);
  } catch (error) {
    if (error.name !== "AbortError") chooseFolder();
  }
}

function rescanFolder() {
  if (project?.read) refresh();
  else chooseFolder(true);
}

function action(label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control";
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

const status = document.createElement("div");
status.className = "project-status";
status.setAttribute("aria-live", "polite");
status.textContent = "未打开项目";
const rescan = action("重新扫描", rescanFolder);
rescan.hidden = true;
const actions = document.createElement("div");
actions.className = "project-actions";
actions.append(action("打开目录", openFolder), rescan);
const footer = document.createElement("footer");
footer.className = "project-footer";
footer.append(status, actions);

const gallery = mountBrowserGallery(document.querySelector("#gallery"), {
  footer,
  emptyMessage: {
    title: "画廊里还没有组件",
    detail: "在要展示的组件声明前加上 @gallery。",
    action: action("重新扫描", rescanFolder),
  },
});
gallery.showMessage({
  title: "打开项目目录",
  detail: "选择存放 .lloom 文件的项目根目录。",
  action: action("打开目录", openFolder),
  icon: "folder",
});

async function refresh(reset, read = project.read) {
  const request = ++scanRequest;
  const { name } = project;
  status.textContent = status.title = name;
  status.classList.remove("scanned");
  rescan.hidden = false;
  rescan.disabled = true;
  gallery.showMessage({ title: "正在扫描组件…", icon: "refresh", busy: true }, reset);
  let catalog;
  try {
    catalog = await read();
  } catch (error) {
    catalog = {
      components: [],
      diagnostics: [{ path: name, message: error.message }],
    };
  }
  if (request !== scanRequest) return;

  const count = document.createElement("span");
  count.className = "sr-only";
  count.textContent = " · " + catalog.components.length + " 个组件";
  status.replaceChildren(name, count);
  status.title = status.textContent;
  status.classList.add("scanned");
  rescan.disabled = false;
  gallery.update(catalog, { resetMissingSelection: Boolean(reset) });
}

input.addEventListener("change", () => {
  const selected = [...input.files];
  input.value = "";
  if (!selected.length) return;
  const entries = [];
  for (const file of selected) {
    const [, ...path] = file.webkitRelativePath.split("/");
    if (isProjectFile(file.name) && !path.slice(0, -1).some(ignoredDirectory))
      entries.push([path.join("/"), () => file.text()]);
  }
  const name = selected[0].webkitRelativePath.split("/")[0];
  const reset = Boolean(project) && (!reselecting || project.name !== name);
  project = { name };
  refresh(reset, () => loadProject(entries.sort(([a], [b]) => a.localeCompare(b))));
});
