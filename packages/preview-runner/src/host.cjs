const { mkdir, mkdtemp, copyFile, writeFile, readFile, rm, realpath, rename } = require("node:fs/promises");
const { join, resolve, dirname, isAbsolute } = require("node:path");
const { tmpdir } = require("node:os");
const { indexPreviews, splitAddress } = require("@lonyi/lloom-preview");
const { evaluate, options } = require("./evaluate.cjs");
const { reference, verifyEvidence } = require("./exchange.cjs");
const { project, canonicalAddress, packDesign, inside } = require("./project.cjs");
const { connect } = require("./rpc.cjs");
const { comparison } = require("./sheet.cjs");

function declarations(result, cwd) {
  if (!Array.isArray(result?.implementations)) throw new Error("Invalid Runner list response.");
  const ids = new Set();
  const diagnostics = [...(result.diagnostics ?? [])];
  const declarations = [];
  for (const item of result.implementations) {
    if (typeof item?.id !== "string" || !item.id || ids.has(item.id)) throw new Error("Invalid or duplicate implementation id.");
    ids.add(item.id);
    try {
      const file = resolve(cwd, item.source?.file ?? "lloom.package.json");
      if (!inside(cwd, file)) throw new Error("Source outside implementation root.");
      const states = item.states ?? [];
      if (!Array.isArray(states) || !states.every(state => state === null || typeof state === "string"))
        throw new Error("Invalid state mapping.");
      declarations.push({ runnerId: item.id, name: item.name ?? item.id, file, line: item.source?.line ?? 1,
        states: states.filter(state => state !== null), design: canonicalAddress(item.design) });
    } catch (error) {
      diagnostics.push({ file: item.source?.file ?? item.id, message: error.message, code: "invalid-preview" });
    }
  }
  return { declarations, diagnostics };
}

async function catalog(settings, pkg, rpc) {
  const address = settings.address && canonicalAddress(settings.address);
  if (address) {
    const [path] = splitAddress(address);
    const file = await realpath(resolve(pkg.root, path));
    if (!inside(pkg.root, file) || (pkg.designFiles && !pkg.designFiles.includes(file)))
      throw new Error("Design address outside catalog: " + address);
  }
  const discovered = rpc && declarations(await rpc.request("list"), pkg.cwd);
  const index = await indexPreviews({
    ...settings, address: address && "./" + address, packageMode: true,
    root: pkg.root, designFiles: pkg.designFiles,
    targets: rpc ? [{ name: pkg.name, roots: [pkg.cwd] }] : [],
  }, () => discovered);
  if (settings.props !== undefined) {
    if (!address || !settings.props || Array.isArray(settings.props) || typeof settings.props !== "object")
      throw new Error("Design props require one address and an object.");
    for (const component of index.components) {
      const doc = component.document;
      if (!doc) continue;
      for (const [key, value] of Object.entries(settings.props)) {
        if (!Object.hasOwn(doc.props, key) || typeof doc.props[key] !== typeof value ||
            (typeof value !== "string" && !Number.isFinite(value))) throw new Error("Unknown or invalid prop: " + key);
      }
      component.document = { ...doc, props: { ...doc.props, ...settings.props } };
    }
  }
  if (settings.group) {
    const selected = new Set(index.components.filter(component => {
      const path = component.group.join("/");
      return path === settings.group || path.startsWith(settings.group + "/");
    }).map(component => component.design));
    index.components = index.components.filter(c => selected.has(c.design));
    index.cases = index.cases.filter(row => selected.has(row.design));
  }
  return index;
}

async function readEvidence(rpc, component, row, settings, output) {
  const { png, ...input } = reference(component, row, settings);
  const params = { ...input, implementation: row.candidate.id, output, timeout: settings.timeout };
  const response = await rpc.request("render", params);
  if (response?.inputId !== input.inputId || !response.revision || typeof response.revision !== "string")
    throw new Error("Stale input or missing implementation revision.");
  if (typeof response.image !== "string" || isAbsolute(response.image)) throw new Error("Expected a relative PNG path.");
  const path = await realpath(join(output, response.image));
  if (!inside(output, path)) throw new Error("Image outside Runner output directory.");
  const actual = await readFile(path);
  let verification = verifyEvidence({}, row);
  if (rpc.info.capabilities.verify && ["check", "build"].includes(settings.action)) {
    const result = await rpc.request("verify", params);
    if (result?.inputId !== input.inputId || result.revision !== response.revision)
      throw new Error("Implementation or input changed during verification.");
    verification = verifyEvidence(result, row);
    if (result.error) verification.behavior = { ...verification.behavior, status: "failed", error: result.error };
    for (const read of result.eventReads ?? []) {
      if (read.phase !== "verify") continue;
      if (typeof read.name !== "string" || !Number.isSafeInteger(read.count) || read.count < 0) throw new Error("Invalid event read.");
      verification.eventReads.push(read);
    }
  }
  return {
    execution: "captured", actual, design: Buffer.from(png, "base64"), inputId: input.inputId, box: input.box,
    revision: response.revision, environment: response.environment, overflow: response.overflow,
    play: response.play, geometry: response.geometry, ...verification,
  };
}

const save = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + "\n");
async function artifacts(settings, index, result, directory, file) {
  const { action, singleFile } = settings;
  if (action === "render") {
    if (!settings.allStates && result.cases[0]?.image) {
      result.image = join(directory, result.cases[0].image);
      if (file) {
        await copyFile(result.image, file);
        result.image = file;
      }
    }
    if (settings.allStates) {
      result.manifest = join(directory, "manifest.json");
      await save(result.manifest, { version: 1, cases: result.cases });
    }
  } else if (action === "compare" && result.cases.some(row => row.visual)) {
    result.image = file ?? join(directory, "comparison.png");
    await comparison(result, directory, result.image);
  } else if (action === "build") {
    result.gallery = file ?? join(directory, singleFile ? "gallery.html" : "index.html");
    const generated = join(directory, "gallery.html");
    if (file) await copyFile(generated, file);
    else if (!singleFile) await rename(generated, result.gallery);
    result.passed = !result.cases.some(row => ["failed", "timeout", "design-error"].includes(row.execution));
    if (!singleFile) {
      result.manifest = join(directory, "catalog.json");
      await save(result.manifest, { version: 1, components: index.components.map(({ design, name, group, states }) =>
        ({ design, name, group, states })) });
    }
  }
  await save(result.report, result);
}

async function executePackage(input) {
  const pkg = await project(input);
  const settings = { ...input, ...options({ ...input, root: pkg.root, packageMode: true }), package: pkg.cwd };
  const { action } = settings;
  if (!["list", "inspect", "render", "compare", "check", "build"].includes(action)) throw new Error("Unsupported package action.");
  if (settings.instance || settings.selector) throw new Error("Instance capture currently requires --target.");
  const reading = action === "list" || action === "inspect";
  if (!pkg.runner && !reading) throw new Error("Select an implementation with lloom.package.json.");
  if (settings.allStates && (action !== "render" || settings.state !== undefined))
    throw new Error("allStates requires render without a state.");
  const rpc = pkg.runner && await connect(pkg, settings.timeout);
  let temporary;
  try {
    const index = await catalog(settings, pkg, rpc);
    let directory, file;
    if (!reading) {
      temporary = await realpath(await mkdtemp(join(tmpdir(), "lloom-runner-")));
      const dest = input.output && resolve(input.output);
      if (dest && /\.png$/i.test(dest)) {
        if (!["render", "compare"].includes(action) || settings.allStates) throw new Error("Expected an output directory.");
        file = dest;
      } else if (action === "build" && (settings.singleFile || /\.html?$/i.test(dest ?? ""))) {
        settings.singleFile = true;
        file = dest && /\.html?$/i.test(dest) ? dest : join(dest ?? resolve("dist/lloom"), "gallery.html");
      }
      if (file) await mkdir(dirname(file), { recursive: true });
      if (!file) directory = dest ?? (action === "build" ? resolve("dist/lloom") : undefined);
      directory ??= await mkdtemp(join(tmpdir(), "lloom-preview-"));
    }
    const result = await evaluate(index, settings, () => ({
      read: (component, row) => readEvidence(rpc, component, row, settings, temporary),
    }), directory);
    result.package = pkg.name;
    result.runner = rpc?.info.id;
    result.capabilities = rpc?.info.capabilities;
    result.runnerVersion = rpc?.info.version;
    Object.defineProperty(result, "_index", { value: index });
    if (settings.missing) {
      result.cases = result.cases.filter(row => row.mapping !== "present");
      const remaining = new Set(result.cases.map(row => row.design));
      result.components = result.components.filter(c => remaining.has(c.design));
    }
    if (!reading) await artifacts(settings, index, result, directory, file);
    return result;
  } finally {
    await rpc?.close();
    if (temporary) await rm(temporary, { recursive: true, force: true });
  }
}

async function startLive(settings = {}) {
  const pkg = await project(settings);
  if (!pkg.runner) throw new Error("Live preview requires a Runner.");
  const rpc = await connect(pkg, settings.timeout ?? 15000);
  try {
    if (!rpc.info.capabilities.live) throw new Error("Runner does not support live preview.");
    const index = await catalog(settings, pkg, rpc);
    const cases = index.cases.filter(row => row.mapping === "present" &&
      (settings.state === undefined || settings.state === row.state)).map(row => {
      const component = index.components.find(item => item.design === row.design);
      return { design: row.design, implementation: row.candidate.id, state: row.state,
        size: component.size, props: component.document.props };
    });
    const result = await rpc.request("live", {
      cases,
      address: settings.address && canonicalAddress(settings.address),
      state: settings.state, port: settings.port, width: settings.width, height: settings.height, conditions: settings.conditions, props: settings.props, candidate: settings.candidate,
    });
    return { url: result.url, close: rpc.close, done: rpc.done };
  } catch (error) { await rpc.close(); throw error; }
}

function startSnapshotGallery(settings = {}) {
  return require("./snapshot.cjs").startSnapshot(settings, executePackage, startLive);
}

module.exports = { executePackage, startSnapshotGallery, startLive, packDesign };
