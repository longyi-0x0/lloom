import { mountGallery } from "./view.js";
import { ignoredDirectory, isRegionFile, scanProject } from "./project.js";

const input = document.createElement("input");
input.type = "file";
input.webkitdirectory = true;
input.multiple = true;
input.hidden = true;
document.body.append(input);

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
  return scanProject(files, errors);
}

async function* directoryFiles(directory, prefix = "") {
  for await (const [name, handle] of directory.entries()) {
    if (handle.kind === "file" && isRegionFile(name)) {
      yield [prefix + name, async () => (await handle.getFile()).text()];
    } else if (handle.kind === "directory" && !ignoredDirectory(name)) {
      yield* directoryFiles(handle, prefix + name + "/");
    }
  }
}

let project;
let reselecting = false;
function chooseFolder(rescan = false) {
  reselecting = rescan;
  input.click();
}

const gallery = mountGallery(document.querySelector("#gallery"), {
  onRescan: () => project?.read ? refresh() : chooseFolder(true),
  onOpen: async () => {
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
  },
});

async function refresh(reset) {
  const current = project;
  gallery.loading(current.name, reset);
  try {
    const result = await current.read();
    if (current === project) gallery.update(result);
  } catch (error) {
    if (current === project) gallery.update({
      components: [],
      diagnostics: [{ path: current.name, message: error.message }],
    });
  }
}

input.addEventListener("change", () => {
  const selected = [...input.files];
  input.value = "";
  if (!selected.length) return;
  const entries = [];
  for (const file of selected) {
    const [, ...path] = file.webkitRelativePath.split("/");
    if (isRegionFile(file.name) && !path.slice(0, -1).some(ignoredDirectory))
      entries.push([path.join("/"), () => file.text()]);
  }
  const name = selected[0].webkitRelativePath.split("/")[0];
  const reset = Boolean(project) && (!reselecting || project.name !== name);
  const current = project = { name };
  gallery.loading(name, reset);
  loadProject(entries.sort(([a], [b]) => a.localeCompare(b))).then(result => {
    if (current === project) gallery.update(result);
  });
});
