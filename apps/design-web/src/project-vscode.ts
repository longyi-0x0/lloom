import { mountProject } from "./project-view.js";
import "./project.css";
import "./project-vscode.css";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();
const root = document.querySelector("main")!;
const messagePanel = document.querySelector<HTMLElement>(".project-message")!;
const status = document.querySelector<HTMLElement>("#project-status")!;
let project: ReturnType<typeof mountProject> | undefined;

window.addEventListener("message", ({ data }) => {
  if (data.type === "error") {
    showError(data.message);
    return;
  }
  if (data.type !== "project") return;
  const files = { sources: new Map<string, string>(data.sources), overlays: new Map<string, string>(data.overlays) };
  try {
    if (project) project.refresh(files, data.config);
    else project = mountProject(root, files, data.config, {
      configure: () => ({ label: "打开工程配置", run: () => vscode.postMessage({ type: "openConfig" }) }),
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

document.querySelector<HTMLButtonElement>("#open-config")!.onclick = () => vscode.postMessage({ type: "openConfig" });
vscode.postMessage({ type: "ready" });
