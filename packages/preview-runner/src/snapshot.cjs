const { watch } = require("node:fs");
const { createServer } = require("node:http");
const { randomUUID } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { dirname, join } = require("node:path");
const { digest } = require("@lonyi/lloom-preview");
const { galleryHtml, galleryRows } = require("./report.cjs");

const message = error => error instanceof Error ? error.message : String(error);

async function startSnapshot(settings, execute, live) {
  async function scan() {
    const result = await execute({ ...settings, action: "list", state: undefined });
    const index = result._index;
    const mapped = new Set(index.cases.filter(row => row.mapping === "present").map(row => row.design));
    const byId = new Map(index.components.map(component => [digest(component.design), component]));
    return { index, implementation: result.replay.package, byId, mapped, live: Boolean(live && result.capabilities?.live) };
  }

  const base = "/" + randomUUID() + "/";
  let scope = await scan();
  const initial = settings.address && scope.index.components[0];
  if (settings.state !== undefined && !initial?.states.some(state => state.id === settings.state))
    throw new Error("Unknown state " + settings.state + " in " + settings.address);
  const hash = initial ? "#" + new URLSearchParams({
    file: initial.path, region: initial.region, ...(settings.state && { state: settings.state }),
  }) : "";
  let visited = false;
  let rescan;
  const snapshots = new Map();
  const pending = new Set();
  const liveSessions = new Map();
  const clients = new Set();
  const watchers = [];
  let debounce;
  function invalidate(_, file) {
    if (!file || /(^|[\\/])(node_modules|dist|build|\.git|\.build|coverage)([\\/]|$)/.test(file)) return;
    if (!/\.(?:lloom|css|scss|vue|svelte|[cm]?[jt]sx?|swift|kt|dart|rs|py|sh|woff2?|ttf|png|svg)$/.test(file) &&
        !/(^|[\\/])lloom\.design\.json$/.test(file)) return;
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      snapshots.clear();
      for (const client of clients) client.write("data: refresh\n\n");
    }, 250);
  }

  function refresh() {
    if (!rescan) {
      rescan = scan().then(next => {
        scope = next;
        snapshots.clear();
      }).finally(() => { rescan = undefined; });
    }
    return rescan;
  }

  async function capture(component) {
    const directory = await mkdtemp(join(tmpdir(), "lloom-gallery-"));
    try {
      const result = await execute({ ...settings, action: "compare", address: component.design, state: undefined, output: directory });
      const rows = await galleryRows([component], result.cases, dirname(result.report));
      return { rows, diagnostics: result.diagnostics };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  function snapshotsFor(id, component, recapture) {
    const existing = snapshots.get(id);
    if (existing && (!recapture || pending.has(existing))) return existing;
    const result = capture(component).catch(error => {
      if (snapshots.get(id) === result) snapshots.delete(id);
      throw error;
    }).finally(() => pending.delete(result));
    snapshots.set(id, result);
    pending.add(result);
    return result;
  }

  function openLive(id, component, state) {
    const key = JSON.stringify([id, state]);
    if (!liveSessions.has(key)) {
      const launched = Promise.resolve().then(() => live({
        ...settings, address: component.design, state, port: 0,
      })).then(session => {
        if (session.done) {
          const remove = () => {
            if (liveSessions.get(key) === launched) liveSessions.delete(key);
          };
          session.done.then(remove, remove);
        }
        return session;
      }).catch(error => {
        liveSessions.delete(key);
        throw error;
      });
      liveSessions.set(key, launched);
    }
    return liveSessions.get(key);
  }

  let origin;
  const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.headers.host !== "127.0.0.1:" + server.address()?.port ||
        !request.url?.startsWith(base)) return response.writeHead(404).end();
    const path = request.url.slice(base.length);
    try {
      if (request.method === "GET" && path === "changes") {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.write(": listening\n\n");
        clients.add(response);
        response.on("close", () => clients.delete(response));
        return;
      }
      if (request.method === "GET" && !path) {
        if (visited) await refresh();
        visited = true;
        const html = await galleryHtml(scope.index, scope.index.cases, undefined, { live: scope.live });
        response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'self'; form-action 'self' http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'");
        return response.writeHead(200, { "Content-Type": "text/html;charset=utf-8" }).end(html);
      }
      const route = /^(snapshots|recapture|live)\/([a-f0-9]{64})(?:\/(\d+))?$/.exec(path);
      const sameOriginForm = route?.[1] === "live" && request.headers.origin === "null" &&
        request.headers["sec-fetch-site"] === "same-origin" && request.headers["sec-fetch-mode"] === "navigate";
      if (request.method !== "POST" || (request.headers.origin !== origin && !sameOriginForm))
        return response.writeHead(404).end();
      const component = route && scope.byId.get(route[2]);
      if (!component?.document || !scope.mapped.has(component.design)) return response.writeHead(404).end();
      const [, action, id, index] = route;
      if (action === "live") {
        const state = index === undefined ? undefined : component.states[Number(index)]?.id;
        if (!scope.live || (index !== undefined && (state === undefined || state === null)))
          return response.writeHead(404).end();
        const session = await openLive(id, component, state);
        if (session.url) return response.writeHead(303, { Location: session.url }).end();
        return response.writeHead(200, { "Content-Type": "text/plain;charset=utf-8" }).end("已在原生窗口打开。");
      }
      if (index !== undefined) return response.writeHead(404).end();
      const result = await snapshotsFor(id, component, action === "recapture");
      response.writeHead(200, { "Content-Type": "application/json;charset=utf-8" }).end(JSON.stringify(result));
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/plain;charset=utf-8" }).end(message(error));
    }
  });
  await new Promise((ready, reject) => server.once("error", reject).listen(settings.port ?? 0, "127.0.0.1", ready));
  origin = "http://127.0.0.1:" + server.address().port;
  for (const root of new Set([scope.index.root, scope.implementation].filter(Boolean))) {
    try {
      const watcher = watch(root, { recursive: true }, invalidate);
      watcher.on("error", () => watcher.close());
      watchers.push(watcher);
    } catch { /* Network drives may not support file watching. Manual refresh remains available. */ }
  }
  let closed;
  return {
    url: origin + base + hash,
    close() {
      for (const watcher of watchers) watcher.close();
      clearTimeout(debounce);
      for (const client of clients) client.end();
      closed ??= new Promise((done, reject) => server.close(error => error ? reject(error) : done())).then(async () => {
        snapshots.clear();
        await Promise.allSettled(pending);
        await Promise.allSettled([...liveSessions.values()].map(async session => (await session).close()));
      });
      return closed;
    },
  };
}

module.exports = { startSnapshot };
