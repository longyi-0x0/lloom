const { readFile } = require("node:fs/promises");
const { digest } = require("@lonyi/lloom-preview");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");
const { captureBox } = require("./image.cjs");

// No implementation paths or code cross this boundary. The reference is always
// recomputed locally, including on import, so a changed input cannot reuse a result.
function reference(component, check, settings) {
  if (!component.document) throw new Error(component.problem ?? "No design document.");
  const { Resvg } = require("@resvg/resvg-js");
  const { design, snapshot, size, document } = component;
  const svg = renderPlan(document, { ...size, state: check.state ?? undefined, viewport: "visible" });
  const { x, y, width, height } = captureBox(svg);
  const box = { x, y, width, height };
  const markup = svg.markup.replace(/^<svg[^>]*>/,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">`);
  const png = new Resvg(markup, { background: "white" }).render().asPng().toString("base64");
  const input = {
    design, snapshot, state: check.state, size, box, props: document.props,
    conditions: Object.fromEntries(Object.entries(settings.conditions ?? {}).sort()), events: check.events, constraints: check.constraints,
  };
  return { ...input, inputId: digest([input, png]), png };
}

function exportDesign(index, settings) {
  const cases = [];
  const components = index.components.map(component => {
    const { design, name, group, states, description } = component;
    for (const check of component.checks) {
      if (settings.state !== undefined && check.state !== settings.state) continue;
      cases.push(reference(component, check, settings));
    }
    return { design, name, group, states, description };
  });
  return { schemaVersion: 1, components, cases, diagnostics: index.diagnostics };
}

const key = item => JSON.stringify([item.design, item.state]);
const text = value => typeof value === "string" && value.trim().length > 0;

async function importEvidence(file, index) {
  const data = JSON.parse(await readFile(file, "utf8"));
  if (data?.schemaVersion !== 1 || !text(data.target) || !text(data.revision) || !Array.isArray(data.cases))
    throw new Error("Expected evidence schemaVersion 1, target, revision and cases.");
  const evidence = new Map();
  const designs = new Set();
  for (const item of data.cases) {
    if (!text(item?.design) || !(item.state === null || text(item.state)) || !text(item.inputId))
      throw new Error("Invalid design, state or inputId in evidence.");
    if (evidence.has(key(item))) throw new Error("Duplicate evidence for " + key(item));
    evidence.set(key(item), item);
    designs.add(item.design);
  }
  index.targets = [data.target];
  index.cases = index.components.flatMap(component => component.checks.map(check => {
    const { design, snapshot } = component;
    const id = key({ design, state: check.state });
    const present = evidence.has(id);
    return {
      ...check, design, snapshot, target: data.target,
      candidate: designs.has(design) ? { id: design, implementation: { version: data.revision } } : undefined,
      mapping: present ? "present" : designs.has(design) ? "missing-state" : "missing-implementation",
    };
  }));
  const known = new Set(index.cases.map(key));
  for (const id of evidence.keys()) if (!known.has(id))
    index.diagnostics.push({ file, code: "unknown-evidence", message: "Outside the selected design scope: " + id });

  return (component, row, settings) => {
    const item = evidence.get(key(row));
    const check = component.checks.find(check => check.state === row.state);
    const ref = reference(component, check, settings);
    if (item.inputId !== ref.inputId) throw new Error("Stale evidence: design input or reference image changed.");
    if (text(item.error)) throw new Error(item.error);
    if (!text(item.png)) throw new Error("Missing implementation PNG.");
    const verification = verifyEvidence(item, row);
    return {
      execution: "captured", box: ref.box, environment: data.environment, revision: data.revision,
      design: Buffer.from(ref.png, "base64"), actual: Buffer.from(item.png, "base64"),
      inputId: ref.inputId, overflow: item.overflow === true, ...verification,
    };
  };
}

function verifyEvidence(item, check) {
  const events = item.events ?? [];
  const assertions = item.checks ?? [];
  if (!Array.isArray(events) || !events.every(text) || !Array.isArray(assertions))
    throw new Error("Expected event names and checks.");
  const eventReads = [];
  const constraints = [];
  const checks = assertions.map(assertion => {
    const { constraint, event, expected } = assertion;
    if (constraint !== undefined && !check.constraints.some(c => c.id === constraint))
      throw new Error("Unknown constraint: " + constraint);
    if (!text(assertion.assertion) || !Object.hasOwn(assertion, "expected") ||
        !["number", "boolean", "string"].includes(typeof expected))
      throw new Error("Expected a named check with a scalar expected value.");
    let observed = assertion.observed;
    if (event !== undefined) {
      if (!text(event) || !Number.isSafeInteger(expected) || expected < 0) throw new Error("Invalid event count check.");
      observed = events.filter(name => name === event).length;
      eventReads.push({ phase: "verify", name: event, count: observed });
    } else if (!Object.hasOwn(assertion, "observed")) throw new Error("Missing observed value.");
    const status = Object.is(observed, expected) ? "passed" : "failed";
    if (constraint !== undefined) constraints.push({ id: constraint, status });
    return { assertion: assertion.assertion, constraint, event, expected, observed, status };
  });
  const status = checks.some(c => c.status === "failed") ? "failed" : checks.length ? "passed" : "unverified";
  return { constraints, behavior: { status, checks },
    events: events.map(name => ({ name, phase: "verify" })), eventReads };
}

module.exports = { exportDesign, importEvidence, reference, verifyEvidence };
