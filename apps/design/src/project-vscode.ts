import { mountProject } from "./project-view.js";
import { editProjectConfig } from "./project-config.js";
import type { ProjectFiles } from "./project-data.js";
import "./project.css";
import "./page-workspace.css";
import "./project-vscode.css";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();
const root = document.querySelector("main")!;
const messagePanel = document.querySelector<HTMLElement>(".project-message")!;
const status = document.querySelector<HTMLElement>("#project-status")!;
const editButton = document.querySelector<HTMLButtonElement>("#open-config")!;
const configHost = document.querySelector<HTMLElement>(".project-config-host")!;
let project: ReturnType<typeof mountProject> | undefined;
let snapshot: { files: ProjectFiles; config: string } | undefined;
let configOpen = false;
let dirty = false;
let pendingCreate: { resolve: () => void; reject: (error: Error) => void } | undefined;
let pendingSave: { resolve: () => void; reject: (error: Error) => void } | undefined;

window.addEventListener("message", ({ data }) => {
  if (data.type === "pageCreated") {
    if (data.error) pendingCreate?.reject(new Error(data.error));
    else pendingCreate?.resolve();
    pendingCreate = undefined;
    return;
  }
  if (data.type === "configSaved") {
    if (data.error) pendingSave?.reject(new Error(data.error));
    else pendingSave?.resolve();
    pendingSave = undefined;
    return;
  }
  if (data.type === "error") {
    showError(data.message);
    return;
  }
  if (data.type !== "project") return;
  const files = { sources: new Map<string, string>(data.sources), overlays: new Map<string, string>(data.overlays) };
  snapshot = { files, config: data.config };
  dirty = !!data.dirty;
  editButton.hidden = false;
  try {
    if (project) project.refresh(files, data.config);
    else project = mountProject(root, files, data.config, {
      saveStatus: () => dirty ? "有未保存的修改" : "已保存",
      createPage: (path, source) => new Promise<void>((resolve, reject) => {
        if (pendingCreate) {
          reject(new Error("正在创建页面。"));
          return;
        }
        pendingCreate = { resolve, reject };
        vscode.postMessage({ type: "createPage", path, source });
      }),
      openProject: () => vscode.postMessage({ type: "openProject" }),
      configure: () => ({ label: "编辑工程配置", run: openConfig }),
      source: board => ({
        label: "打开源码",
        run: () => vscode.postMessage({ type: "openSource", path: board.path, line: board.line }),
      }),
    });
    messagePanel.hidden = true;
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
  }
});

function showError(message: string) {
  status.textContent = message;
  messagePanel.hidden = false;
}

function openConfig() {
  if (!snapshot || configOpen) return;
  const { files, config } = snapshot;
  configOpen = true;
  editProjectConfig(configHost, files, config, {
    label: "保存并应用",
    validMessage: "配置有效，保存后更新当前画布。",
    apply: (_files, draft) => new Promise<void>((resolve, reject) => {
      pendingSave = { resolve, reject };
      vscode.postMessage({ type: "saveConfig", original: config, draft });
    }),
    onClose: () => {
      configOpen = false;
      const trigger = messagePanel.hidden ? root.querySelector<HTMLElement>(".application-config") : editButton;
      trigger?.focus();
    },
  });
}

editButton.onclick = openConfig;
vscode.postMessage({ type: "ready" });
