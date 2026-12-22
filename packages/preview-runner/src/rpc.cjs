const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

// Each CLI invocation owns one connection, including all cases in a batch.
async function connect(project, timeout) {
  const { command, args, options, id } = project.runner;
  const child = spawn(command, args, { cwd: project.cwd, stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let serial = 0, failure, closing;
  const done = new Promise(resolve => child.once("close", resolve));
  function fail(error) {
    failure ??= error;
    for (const call of pending.values()) call.reject(failure);
    pending.clear();
    if (!child.killed && child.exitCode === null) child.kill();
  }
  child.on("error", error => fail(new Error("Runner " + command + ": " + error.message)));
  child.stdin.on("error", fail);
  child.on("exit", (code, signal) => fail(new Error("Runner exited: " + (signal ?? code))));
  lines.on("line", line => {
    try {
      const msg = JSON.parse(line);
      if (msg.jsonrpc !== "2.0") throw new Error("Expected JSON-RPC 2.0.");
      if (msg.method === "closed" && msg.id === undefined) { void close(); return; }
      const call = pending.get(msg.id);
      if (!call || (!msg.error && !Object.hasOwn(msg, "result"))) throw new Error("Invalid Runner response.");
      pending.delete(msg.id);
      if (msg.error) call.reject(new Error(msg.error.message || "Runner request failed."));
      else call.resolve(msg.result);
    } catch (error) { fail(error); }
  });
  function request(method, params = {}, deadline = timeout) {
    if (failure) return Promise.reject(failure);
    const id = ++serial;
    let timer;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      timer = setTimeout(() => fail(new Error("Runner " + method + " timed out after " + deadline + "ms.")), deadline);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    }).finally(() => clearTimeout(timer));
  }
  function close() {
    return closing ??= (async () => {
      if (!failure) await request("close", {}, 1000).catch(() => {});
      child.stdin.end();
      const force = setTimeout(() => child.kill("SIGKILL"), 1000);
      await done;
      clearTimeout(force);
    })();
  }
  try {
    const info = await request("describe", { protocolVersion: 1, designRoot: project.root, options });
    if (info?.protocolVersion !== 1 || typeof info.id !== "string" || !info.id || (id && info.id !== id) ||
        info.capabilities?.list !== true || info.capabilities.render !== true)
      throw new Error("Expected Preview Runner protocol v1 with list and render: " + command);
    return { info, request, close, done };
  } catch (error) { await close(); throw error; }
}
module.exports = { connect };
