// Runs inside one sandboxed frame. Only play prepares the view. Verification belongs to the runner.
import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";

const send = data => parent.postMessage({ lloom: true, ...data }, "*");
const error = reason => send({ error: String(reason?.message || reason) });
window.addEventListener("error", event => error(event.message || "组件加载失败"));
window.addEventListener("unhandledrejection", event => error(event.reason));
window.addEventListener("pagehide", () => window.__lloom?.dispose(), { once: true });
const user = userEvent.setup();
const locate = ({ query, value, options }) => ({
  role: () => screen.queryAllByRole(value, options),
  label: () => screen.queryAllByLabelText(value),
  text: () => screen.queryAllByText(value),
  testId: () => screen.queryAllByTestId(value),
  css: () => document.querySelectorAll(value),
})[query]();
window.__lloomBrowser = async (operation, target, value) => {
  if (operation === "pointerUp") return user.pointer("[/MouseLeft]");
  const matches = locate(target);
  if (operation === "toHaveCount" && matches.length === value) return value;
  if (matches.length !== 1) throw new Error("匹配到 " + matches.length + " 个元素");
  const [node] = matches;
  switch (operation) {
    case "click": return user.click(node);
    case "hover": return user.hover(node);
    case "pointerDown": return user.pointer({ target: node, keys: "[MouseLeft>]" });
    case "fill": await user.clear(node); return user.type(node, value);
    case "press": node.focus(); return user.keyboard(value.length === 1 ? value : "{" + value + "}");
    case "toBeVisible": if (node.checkVisibility({ visibilityProperty: true })) return true; break;
    case "toBeFocused": if (node === document.activeElement) return true; break;
    case "toBeDisabled": if (node.matches(":disabled,[aria-disabled=true]")) return true; break;
    case "toHaveValue": if (node.value === value) return value; break;
  }
  throw new Error("状态准备失败 · " + operation);
};
window.addEventListener("load", async () => {
  try {
    const result = await window.__lloom.mount();
    if (result.status === "failed") throw new Error(result.error || "状态准备失败");
    const counts = new Map();
    window.__lloomOnEvent = ({ name }) => {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      send({ event: name + " × " + counts.get(name) });
    };
    send({ ready: true });
  } catch (failure) { error(failure); }
});
