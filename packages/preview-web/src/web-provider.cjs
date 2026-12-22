const { writeFile } = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { isAbsolute, join, relative, sep } = require("node:path");
const { createInterface } = require("node:readline");
const { version } = require("../package.json");
const { captureImplementation, compile, startBrowser, withinTimeout } = require("./capture.cjs");
const { startGallery } = require("./dev.cjs");
const { discoverWeb } = require("./web-index.ts");

const message = error => error instanceof Error ? error.message : String(error);
const finite = value => typeof value === "number" && Number.isFinite(value);
const scalar = value => typeof value === "string" || typeof value === "boolean" || finite(value);

function webRunner(adapter, root) {
  const sdk = "@lonyi/lloom-" + adapter;
  const candidates = new Map();
  const galleries = new Set();
  let designRoot;
  let browser;

  function describe(params) {
    if (params.protocolVersion !== 1 || typeof params.designRoot !== "string" || !isAbsolute(params.designRoot))
      throw new Error("Expected Preview Runner protocol version 1 and an absolute designRoot.");
    designRoot = params.designRoot;
    return {
      protocolVersion: 1, id: adapter, version,
      capabilities: { list: true, render: true, verify: true, live: true },
    };
  }

  function list() {
    const { declarations, diagnostics } = discoverWeb(root);
    candidates.clear();
    const implementations = declarations.filter(entry => entry.sdk === sdk).map(entry => {
      const file = relative(root, entry.file).split(sep).join("/");
      const id = file + "#" + entry.name;
      candidates.set(id, { ...entry, root, id });
      return { id, design: entry.design, name: entry.name, states: entry.states, source: { file, line: entry.line } };
    });
    return { implementations, diagnostics };
  }

  async function execute(operation, params) {
    const candidate = candidates.get(params.implementation);
    if (!candidate) throw new Error("Unknown Preview implementation: " + params.implementation);
    const { inputId, size, box, state, props, focus, timeout = 10_000, output } = params;
    if (typeof inputId !== "string" || !inputId ||
        !size || ![size.width, size.height].every(value => finite(value) && value > 0) ||
        !box || ![box.x, box.y, box.width, box.height].every(Number.isSafeInteger) ||
        box.width < 1 || box.height < 1 || box.width > 4096 || box.height > 4096 || box.width * box.height > 8_000_000 ||
        !finite(timeout) || timeout <= 0 ||
        typeof output !== "string" || !isAbsolute(output))
      throw new Error("Expected a valid Preview input, viewport and absolute output directory.");
    const bundle = await withinTimeout(compile(candidate), timeout, "Preview build");
    browser ??= await startBrowser();
    const evidence = await captureImplementation(browser, bundle, {
      export: candidate.name, address: candidate.design, stateKeys: candidate.states, size, state, props, focus,
      constraints: (params.constraints ?? []).map(item => item.id),
    }, box, { timeout, operation });
    if (evidence.execution === "play-failed") throw new Error(evidence.play.error ?? "Preview state preparation failed.");
    const identity = { inputId, revision: bundle.revision };
    if (operation === "verify") {
      const { behavior, events, eventReads, constraints } = evidence;
      const checks = behavior.checks.flatMap(({ assertion, expected, observed, constraint }) =>
        scalar(expected) && scalar(observed) ? [{ assertion, expected, observed, constraint }] : []);
      const error = behavior.error ?? behavior.checks.find(check =>
        check.status === "failed" && (!scalar(check.expected) || !scalar(check.observed)))?.error;
      return {
        ...identity, checks, error, constraints, eventReads, observedEvents: events,
        events: events.filter(event => event.phase === "verify").map(event => event.name),
      };
    }
    const image = randomUUID() + ".png";
    await writeFile(join(output, image), evidence.actual, { flag: "wx" });
    return {
      ...identity, image, play: evidence.play, overflow: evidence.overflow, box: evidence.box, geometry: evidence.geometry,
      environment: { ...evidence.environment, browser: browser.version(), platform: process.platform },
    };
  }

  return {
    describe, list,
    render: params => execute("render", params),
    verify: params => execute("verify", params),
    async live({ address, state, port, conditions, width, height, props, candidate }) {
      if (!designRoot) throw new Error("Call describe before opening a live Preview.");
      const gallery = await startGallery({ root: designRoot, implementation: root, address: address && "./" + address, state, port, sdk, conditions, width, height, props, candidate });
      galleries.add(gallery);
      return { url: gallery.url };
    },
    async close() {
      await Promise.all([browser?.close(), ...[...galleries].map(gallery => gallery.close())]);
      return {};
    },
  };
}

async function serveWebRunner(adapter) {
  const runner = webRunner(adapter, process.cwd());
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let closed = false;
  const reply = object => new Promise((resolve, reject) => {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...object }) + "\n", error => error ? reject(error) : resolve());
  });
  try {
    for await (const line of lines) {
      let request;
      try {
        request = JSON.parse(line);
      } catch {
        await reply({ id: null, error: { code: -32700, message: "Invalid JSON." } });
        continue;
      }
      const { id, method, params } = request ?? {};
      if (request?.jsonrpc !== "2.0" || !Number.isSafeInteger(id) || typeof method !== "string") {
        await reply({ id: Number.isSafeInteger(id) ? id : null, error: { code: -32600, message: "Invalid JSON-RPC request." } });
        continue;
      }
      if (!Object.hasOwn(runner, method)) {
        await reply({ id, error: { code: -32601, message: "Unknown Runner method: " + method } });
        continue;
      }
      let result;
      try {
        result = await runner[method](params ?? {});
        if (method === "close") closed = true;
      } catch (error) {
        await reply({ id, error: { code: -32000, message: message(error) } });
        continue;
      }
      await reply({ id, result });
      if (closed) break;
    }
  } finally {
    lines.close();
    if (!closed) await runner.close();
    process.stdin.pause();
  }
}

module.exports = { serveWebRunner };
