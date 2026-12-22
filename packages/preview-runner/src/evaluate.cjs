const { mkdir, mkdtemp, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { validateImage, compareImages } = require("./image.cjs");

const { writeGallery } = require("./report.cjs");

const actions = ["export", "list", "inspect", "run", "compare", "check", "pack", "render", "build"];
const message = error => error instanceof Error ? error.message : String(error);
const executes = action => ["run", "compare", "check", "render", "build"].includes(action);

function options(input) {
  const {
    action, root = ".", address, targets = [], candidate, state, conditions,
    width, height, timeout = 10000, channelTolerance = 0, maxDiffRatio = 0, toleranceReason,
    output, instance, selector, evidence,
  } = input;
  if (!actions.includes(action)) throw new Error("Expected a preview action: " + actions.join(", "));
  if (["inspect", "run", "compare", "render"].includes(action) && !address) throw new Error(action + " requires a design address.");
  if (action === "pack" && (targets.length !== 1 || targets[0].roots.length !== 1 || address || output))
    throw new Error("pack requires one target with one implementation directory, and no address or output.");
  if ((state !== undefined || candidate) && !address) throw new Error("Select a design address with state or candidate.");
  if (Boolean(instance) !== Boolean(selector) || (instance && !address))
    throw new Error("Instance capture requires a parent design address, instance path and unique CSS selector.");
  if (action === "export" && (targets.length || candidate || instance || output))
    throw new Error("export returns design JSON only. Redirect stdout to a file.");
  if (evidence && (!executes(action) || targets.length || instance || candidate))
    throw new Error("Use --evidence with run, compare or check without Web targets or selectors.");
  if (executes(action) && !evidence && !targets.length && !input.packageMode) throw new Error("Select at least one trusted implementation target to run.");
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 60000) throw new Error("timeout must be 1–60000 ms.");
  if (!Number.isInteger(channelTolerance) || channelTolerance < 0 || channelTolerance > 255)
    throw new Error("channelTolerance must be an integer between 0 and 255.");
  if (!Number.isFinite(maxDiffRatio) || maxDiffRatio < 0 || maxDiffRatio > 1)
    throw new Error("maxDiffRatio must be between 0 and 1.");
  if ((channelTolerance || maxDiffRatio) && !toleranceReason?.trim())
    throw new Error("A nonzero visual tolerance requires a reason.");
  for (const [key, value] of Object.entries({ width, height })) {
    if (value !== undefined && (!Number.isFinite(value) || value <= 0)) throw new Error(key + " must be positive.");
  }
  return {
    action, root: resolve(root), address, targets, candidate, state, conditions, width, height,
    timeout, channelTolerance, maxDiffRatio, toleranceReason, output, instance, selector, evidence,
  };
}

function publicIndex(index) {
  return {
    root: index.root,
    targets: index.targets,
    diagnostics: index.diagnostics,
    components: index.components.map(({ document, checks, ...component }) => ({
      ...component, checks,
      inputs: document && { props: document.props, slots: document.slots, conditions: document.conditions },
    })),
  };
}

function summarize(cases, targets) {
  return Object.fromEntries(targets.map(target => {
    const rows = cases.filter(row => row.target === target);
    const designs = new Set(rows.map(row => row.design));
    const matched = new Set(rows.filter(row => row.candidate).map(row => row.design));
    return [target, {
      components: { matched: matched.size, required: designs.size },
      states: { mapped: rows.filter(row => row.mapping === "present").length, required: rows.length },
      results: Object.fromEntries(["passed", "failed", "review", "unverified", "rendered"].map(status => [
        status, rows.filter(row => row.status === status).length,
      ])),
    }];
  }));
}

function checkBehavior(cases) {
  for (const row of cases) {
    if (row.execution !== "captured") continue;
    const observed = new Set(row.observedEvents.filter(item => item.phase === "verify").map(item => item.name));
    const missing = [...new Set(row.events.map(item => item.name))].filter(name => !observed.has(name));
    const negative = row.eventReads.filter(item => item.phase === "verify" && item.count === 0);
    const withoutPositive = negative.filter(item => !cases.some(other =>
      other.target === row.target && other.design === row.design && other.candidate?.id === row.candidate?.id &&
      other.observedEvents?.some(event => event.phase === "verify" && event.name === item.name),
    )).map(item => item.name);
    if (row.behavior.status !== "failed" && (missing.length || withoutPositive.length)) {
      row.behavior.status = "unverified";
      for (const check of row.constraints) if (check.annotation === "behavior" && check.status === "passed")
        check.status = "unverified";
    }
    if (missing.length) row.behavior.missingEvents = missing;
    if (withoutPositive.length) row.behavior.unconfirmedListeners = [...new Set(withoutPositive)];

    if (row.behavior.status === "failed" || row.constraints.some(item => item.status === "failed")) row.status = "failed";
    else if (row.visual.status === "review") row.status = "review";
    else if (row.behavior.status === "unverified" || row.constraints.some(item => item.status === "unverified")) row.status = "unverified";
    else row.status = "passed";
  }
}

async function evaluate(index, settings, createSession, destination) {
  const result = { schemaVersion: 1, ...publicIndex(index), replay: settings };
  const components = new Map(index.components.map(component => [component.design, component]));
  let rows = index.cases.filter(row => settings.state === undefined || row.state === settings.state);
  if ((settings.action === "run" || (settings.action === "render" && !settings.allStates)) && settings.state === undefined) {
    const preferred = rows.find(row => row.default)?.state;
    if (preferred === undefined && rows.length)
      throw new Error("This design has no default state. Select a state explicitly.");
    if (preferred !== undefined) rows = rows.filter(row => row.state === preferred);
  }
  const cases = rows.map(row => ({
    ...row,
    execution: "not-run",
    status: "unverified",
    constraints: row.constraints.map(item => ({ ...item, status: "unverified" })),
  }));
  result.cases = cases;

  if (!executes(settings.action)) {
    result.coverage = summarize(cases, index.targets);
    return result;
  }

  const base = destination ?? (settings.output ? resolve(settings.output) : tmpdir());
  await mkdir(base, { recursive: true });
  const output = destination ?? await mkdtemp(join(base, "lloom-preview-"));
  result.report = join(output, "report.json");
  result.comparison = {
    channelTolerance: settings.channelTolerance, maxDiffRatio: settings.maxDiffRatio, reason: settings.toleranceReason,
  };
  const session = createSession();
  try {
    for (const [index, row] of cases.entries()) {
      const component = components.get(row.design);
      row.size = component.size;
      if (row.mapping !== "present") continue;
      if (!component.document) {
        row.execution = "design-error";
        row.error = component.problem;
        row.status = "failed";
        continue;
      }
      try {
        const evidence = await session.read(component, row, settings);
        row.implementationRevision = evidence.revision;
        row.inputId = evidence.inputId;
        row.execution = evidence.execution;
        row.play = evidence.play;
        row.environment = evidence.environment;
        row.capture = evidence.box;
        row.geometry = evidence.geometry;
        if (row.execution !== "captured") {
          row.status = "failed";
          continue;
        }
        if (settings.action === "render") {
          validateImage(evidence.actual, evidence.box);
          row.image = (row.state ?? "base") + ".png";
          if (!/^[^/\\]+\.png$/.test(row.image)) throw new Error("Invalid state filename.");
          await writeFile(join(output, row.image), evidence.actual);
          row.status = "rendered";
          continue;
        }
        const diff = compareImages(evidence.design, evidence.actual, evidence.box, settings.channelTolerance);
        const names = {
          design: `case-${index + 1}-design.png`,
          actual: `case-${index + 1}-actual.png`,
          diff: `case-${index + 1}-diff.png`,
        };
        await Promise.all([
          writeFile(join(output, names.design), evidence.design),
          writeFile(join(output, names.actual), evidence.actual),
          writeFile(join(output, names.diff), diff.image),
        ]);
        row.visual = {
          status: !evidence.overflow && evidence.geometry?.status !== "review" &&
            diff.ratio <= settings.maxDiffRatio ? "passed" : "review",
          diffRatio: diff.ratio, pixels: diff.count, bounds: diff.bounds,
          maxChannelDelta: diff.maxChannelDelta, oneLevelPixels: diff.oneLevelPixels,
          overflow: evidence.overflow, images: names,
        };
        row.behavior = evidence.behavior;
        if (!row.events.length && !row.constraints.some(c => c.annotation === "behavior") && !row.behavior.checks.length && !row.behavior.error)
          row.behavior.status = "not-required";
        row.observedEvents = evidence.events;
        row.eventReads = evidence.eventReads;
        row.constraints = row.constraints.map(item => {
          const matches = evidence.constraints.filter(check => check.id === item.id);
          const failed = matches.find(check => check.status === "failed");
          const passed = matches.find(check => check.status === "passed");
          return { ...item, ...(failed ?? passed) };
        });
      } catch (error) {
        row.error = message(error);
        row.execution = /timed out|Timeout \d+ms exceeded/i.test(row.error) ? "timeout" : "failed";
        row.status = "failed";
      }
    }
  } finally {
    await session.close?.();
  }
  if (settings.action !== "render") checkBehavior(cases);
  result.coverage = summarize(cases, index.targets);
  result.passed = cases.length > 0 && cases.every(row => row.status === (settings.action === "render" ? "rendered" : "passed")) && !result.diagnostics.length;
  if (settings.action !== "render") result.gallery = await writeGallery(output, index, cases);
  if (!destination) await writeFile(result.report, JSON.stringify(result, null, 2) + "\n");
  return result;
}

module.exports = { evaluate, options, summarize };
