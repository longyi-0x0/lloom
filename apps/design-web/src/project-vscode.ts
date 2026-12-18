import { mountProject } from "./project-view.js";
import { editProjectConfig } from "./project-config.js";
import type { ProjectFiles } from "./project-data.js";
import "./project.css";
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
let pendingSave: { resolve: () => void; reject: (error: Error) => void } | undefined;

window.addEventListener("message", ({ data }) => {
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
  editButton.hidden = false;
  try {
    if (project) project.refresh(files, data.config);
    else project = mountProject(root, files, data.config, {
      applicationOverview: true,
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
