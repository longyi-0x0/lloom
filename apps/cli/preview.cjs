const { spawn } = require("node:child_process");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { parseArgs } = require("node:util");
const { executePackage, executePreview, startGallery, startLive, startSnapshotGallery } = require("@lonyi/lloom-preview-runner");

const usage = `Usage: lloom preview [./file.lloom#Region]
       lloom preview <list|inspect|render|compare|check|live|build> [./file.lloom#Region]
       lloom preview <dev|export|list|inspect|run|compare|check|pack> [./file.lloom#Region] [legacy options]

  --package <directory>        Implementation project (default: working directory)
  --missing                    list: show missing previews and states
  --group <path>               list: filter by gallery group
  --props <json>               Override design props with a JSON object
  --format png                 render: write PNG bytes to stdout unless --output is set
  --all-states                 render: save every state using --output <directory>
  --single-file                build: include snapshot assets in one HTML file
  --open                       Open the served gallery in the default browser
  --port <number>              Gallery loopback port (default: random)
  --root <directory>           Design root (default: working directory)
  --evidence <file>            Compare results from an independent implementation
  --target <name=directory>    Trusted implementation root, repeatable
  --candidate <module#export>  Select one export when a target has multiple candidates
  --instance <path>            Focus a visible instance in the parent Region
  --selector <css>             Unique implementation locator for the focused instance
  --state <id>                 Select a design state
  --condition <name=value>     Select a design condition, repeatable
  --width <n> --height <n>      Region outer dimensions
  --timeout <ms>               Time budget per build and browser capture (default: 10000)
  --output <path>              PNG file, directory for artifacts, or HTML destination
  --channel-tolerance <n>      Per-channel difference allowed (0–255)
  --max-diff-ratio <n>          Allowed ratio of differing pixels (0–1)
  --tolerance-reason <text>    Required when allowing a visual tolerance
  --json                       Print the complete report
`;

const legacyActions = new Set(["dev", "export", "run", "pack"]);
const packageActions = new Set(["list", "inspect", "render", "compare", "check", "live", "build"]);
const sharedActions = new Set(["list", "inspect", "compare", "check"]);

function pairs(items = [], flag) {
  return items.map(item => {
    const index = item.indexOf("=");
    if (index <= 0 || index === item.length - 1) throw new Error(flag + " expects name=value.");
    return [item.slice(0, index), item.slice(index + 1)];
  });
}

function parseProps(value) {
  if (value === undefined) return undefined;
  let props;
  try {
    props = JSON.parse(value);
  } catch {
    throw new Error("--props expects a JSON object.");
  }
  if (!props || typeof props !== "object" || Array.isArray(props)) throw new Error("--props expects a JSON object.");
  return props;
}

function serve(gallery, open) {
  function close(signal) {
    process.off("SIGINT", close);
    process.off("SIGTERM", close);
    process.exitCode = signal === "SIGINT" ? 130 : 143;
    Promise.resolve().then(() => gallery.close()).catch(error => {
      process.stderr.write(error.message + "\n");
    });
  }
  process.on("SIGINT", close);
  process.on("SIGTERM", close);
  if (open && gallery.url) {
    const [command, ...args] = process.platform === "darwin" ? ["open"] :
      process.platform === "win32" ? ["rundll32.exe", "url.dll,FileProtocolHandler"] : ["xdg-open"];
    const opener = spawn(command, [...args, gallery.url], { stdio: "ignore", detached: true });
    opener.on("error", error => process.stderr.write(error.message + "\n"));
    opener.unref();
  }
  return gallery.url;
}

function summarize(report) {
  return [
    ...report.components.map(component => [component.group.join("/"), component.design].filter(Boolean).join("  ")),
    ...report.cases.map(row => [row.design, row.state ?? "(base)", row.target, row.mapping, row.execution,
      row.execution === "not-run" ? "" : row.status, row.error].filter(Boolean).join("  ")),
    ...report.diagnostics.map(issue => [issue.code, issue.file, issue.export, issue.message].filter(Boolean).join("  ")),
    ...[report.image, report.report, report.gallery, report.manifest].filter(Boolean),
  ].join("\n");
}

async function runPreview(args) {
  const { values, positionals: [command, selected, ...extra] } = parseArgs({
    args, allowPositionals: true,
    options: {
      evidence: { type: "string" },
      port: { type: "string" },
      help: { type: "boolean", short: "h" },
      json: { type: "boolean" },
      root: { type: "string" },
      package: { type: "string" },
      props: { type: "string" },
      group: { type: "string" },
      missing: { type: "boolean" },
      format: { type: "string" },
      "all-states": { type: "boolean" },
      "single-file": { type: "boolean" },
      open: { type: "boolean" },
      target: { type: "string", multiple: true },
      candidate: { type: "string" },
      state: { type: "string" },
      instance: { type: "string" },
      selector: { type: "string" },
      condition: { type: "string", multiple: true },
      width: { type: "string" },
      height: { type: "string" },
      timeout: { type: "string" },
      output: { type: "string" },
      "channel-tolerance": { type: "string" },
      "max-diff-ratio": { type: "string" },
      "tolerance-reason": { type: "string" },
    },
  });
  if (values.help) return usage;
  if (extra.length) throw new Error(usage);
  const snapshot = command === undefined || command.includes("#");
  if (snapshot && selected !== undefined) throw new Error(usage);
  const action = snapshot ? "snapshot" : command;
  const address = snapshot ? command : selected;
  const packageOptions = ["package", "props", "group", "missing", "format", "all-states", "single-file"];
  const usesPackageOptions = packageOptions.some(key => values[key] !== undefined);
  const legacy = legacyActions.has(action) || (sharedActions.has(action) && !usesPackageOptions &&
    (values.root !== undefined || values.target !== undefined || values.evidence !== undefined));
  if (!legacy && !snapshot && !packageActions.has(action)) throw new Error(usage);
  if (legacy && usesPackageOptions) throw new Error("Use the package preview commands for " +
    packageOptions.filter(key => values[key] !== undefined).map(key => "--" + key).join(", ") + ".");
  if (!legacy && (values.target !== undefined || values.evidence !== undefined))
    throw new Error("--target and --evidence select legacy preview operations.");
  const serving = snapshot || action === "live" || action === "dev";
  if (!serving && (values.port !== undefined || values.open)) throw new Error("--port and --open require a gallery command.");
  const targets = new Map();
  for (const [name, root] of pairs(values.target, "--target")) {
    if (!targets.has(name)) targets.set(name, []);
    targets.get(name).push(resolve(root));
  }
  const number = key => values[key] === undefined ? undefined : Number(values[key]);
  const settings = {
    action, address, root: values.root, candidate: values.candidate, state: values.state, output: values.output,
    instance: values.instance, selector: values.selector,
    conditions: Object.fromEntries(pairs(values.condition, "--condition")),
    width: number("width"), height: number("height"), timeout: number("timeout"),
    channelTolerance: number("channel-tolerance"), maxDiffRatio: number("max-diff-ratio"),
    toleranceReason: values["tolerance-reason"],
  };
  if (action === "dev") {
    if (targets.size || values.evidence || values.state || values.instance || values.selector || values.output)
      throw new Error("Start dev in the implementation directory. Choose states in the gallery.");
    return serve(await startGallery({ ...settings, port: number("port") }), values.open);
  }
  if (legacy) {
    const report = await executePreview({
      ...settings, evidence: values.evidence,
      targets: Array.from(targets, ([name, roots]) => ({ name, roots })),
    });
    if (["check", "pack"].includes(action) && !report.passed) process.exitCode = 1;
    if (action === "pack" && !values.json)
      return report.index ?? report.diagnostics.map(issue => issue.file + "  " + issue.message).join("\n");
    return values.json || action === "export" || action === "inspect" ? JSON.stringify(report, null, 2) : summarize(report);
  }
  if (["inspect", "render", "compare"].includes(action) && !address) throw new Error(action + " requires a design address.");
  if (values.format !== undefined && (action !== "render" || values.format !== "png"))
    throw new Error("--format png requires render.");
  if (values["all-states"] && (action !== "render" || values.output === undefined || values.state !== undefined))
    throw new Error("--all-states requires render with an output directory and no --state.");
  if (values["single-file"] && action !== "build") throw new Error("--single-file requires build.");
  if ((values.missing || values.group !== undefined) && action !== "list") throw new Error("--missing and --group require list.");
  const binary = values.format === "png" && values.output === undefined;
  if (binary && values.json) throw new Error("Use --format png or --json for stdout.");
  const options = {
    ...settings, package: values.package, props: parseProps(values.props), allStates: values["all-states"],
    singleFile: values["single-file"], missing: values.missing, group: values.group, port: number("port"),
  };
  if (serving) {
    const start = snapshot ? startSnapshotGallery : startLive;
    return serve(await start(options), values.open);
  }
  const report = await executePackage(options);
  if ((action === "check" || action === "build") && !report.passed) process.exitCode = 1;
  if (action === "render" && (options.allStates ? !report.passed : !report.image)) process.exitCode = 1;
  if (action === "compare" && !report.image) process.exitCode = 1;
  if (binary) {
    if (!report.image) throw new Error(summarize(report) || "No PNG was captured.");
    return readFile(report.image);
  }
  return values.json || action === "inspect" ? JSON.stringify(report, null, 2) : summarize(report);
}

module.exports = { runPreview };
