const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");
const { readFileSync } = require("node:fs");
const { check, geometryBounds, inspect, layoutInstance, layoutRegion, proposePatch, readDocument,
  readSourceRegions, revision, writeDocument } = require("@lonyi/lloom-core");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");

const example = resolve(__dirname, "../examples/07-responsive.lloom");

test("uses the immediate viewport for percentages, centers, far edges, groups and points", () => {
  const doc = readDocument(`region Page (400, 200) {
    layer Main {
      rect a (50%, 50%, 120, 36)
      rect b (center, center, 120, 36)
      rect c (end(16), end(16), 120, 36)
      rect d (16, 24, toEnd(16), toEnd(24))
      circle dot (center(-8), end(-4), 4)
      text caption (50%, center(5)) "Hello" { align: center }
      group wrapper (20, 10) { rect nested (50%, 0, 25%, 10) }
      text box (12.5%, 10, toEnd(8), 40) { content: "Hello" wrap: true }
    }
  }`);
  assert.deepEqual(doc.layers[0].elements.map(e => e.coords), [
    [200,100,120,36], [140,82,120,36], [264,148,120,36], [16,24,368,152],
    [192,204,4], [200,105], [20,10], [50,10,342,40],
  ]);
  assert.deepEqual(geometryBounds(doc.layers[0].elements[6]), [220,10,100,10]);
  const { markup } = renderPlan(doc, { width: 600, height: 300 });
  assert.match(markup, /x="464" y="248" width="120" height="36"/);
  assert.match(markup, /x="300" y="155" text-anchor="middle"/);
  assert.match(markup, /translate\(20 10\).*x="300" y="0" width="150"/);
  assert.deepEqual(inspect(doc, "Page.Main.c").bounds, [264,148,120,36]);
});

test("lays out the same imported component twice, retaining fixed geometry unless explicitly scaled", () => {
  const doc = readDocument(`import { Child } from "./child.lloom"
    region Page (500, 160) { layer Main {
      Child a (0, 0, 200, 60)
      Child b (200, 0, 300, 60)
      scale Child thumb (0, 80, 250, 50)
    } }`, undefined, { resolveImport: () => ({ id: "child", source: `
      region Child (100, 60) { layer Main {
        rect box (0, 0, 100%, 100%) { radius: 8 }
        rect fixed (12, 4, 18, 18)
        text label (center, center) "Text" { size: 14 }
      } }` }) });
  const { markup } = renderPlan(doc);
  assert.match(markup, /viewBox="0 0 200 60".*<rect x="0" y="0" width="200" height="60" rx="8"/);
  assert.match(markup, /viewBox="0 0 300 60".*x="150" y="30" font-size="14"/);
  assert.match(markup, /width="250" height="50" viewBox="0 0 100 60"/);
  assert.deepEqual(check(doc).map(row => row.target), ["Page.Main.thumb"]);
  assert.match(writeDocument(doc), /scale Child thumb/);
  assert.deepEqual(doc.regions[1].layers[0].elements[0].coords, [0,0,100,60]);
  const fixed = readDocument("region A (200,100) { layer L { B b (0,0,200,100) } } region B (100,50) { layer L { rect r (5,5,90,40) } }");
  assert.match(renderPlan(fixed).markup, /viewBox="0 0 200 100" preserveAspectRatio="none" overflow="hidden"><rect x="5" y="5" width="90"/);
});

test("lays out grid spans, nested instances, cropped selections and fractional columns without rounding", () => {
  const source = readFileSync(example, "utf8");
  const doc = readDocument(source);
  const wide = layoutRegion(doc, 920, 400);
  assert.equal(renderPlan(wide).markup, renderPlan(doc, { width: 920, height: 400 }).markup);
  assert.match(writeDocument(wide), /Stat climb \(5c, 76, 4c, 144\)/);
  const card = wide.layers[0].elements.find(e => e.id === "climb");
  assert.deepEqual(card.coords, [320,76,280,144]);
  const instance = layoutInstance(doc.regions[1], card);
  assert.deepEqual(instance.layers[0].elements.find(e => e.id === "mark").coords, [258,30,5]);
  assert.deepEqual(inspect(doc, "Weekly.Main.climb").coords, [240,76,200,144]);
  const result = renderPlan(doc, { width: 920, height: 400, target: "Weekly.Main.climb" });
  assert.equal(result.width, 280);
  assert.match(result.markup, /viewBox="320 76 280 144"/);
  assert.match(result.markup, /cx="258" cy="30" r="5"/);
  const last = layoutRegion(doc, 541, 336).layers[0].elements.find(e => e.id === "active");
  assert.ok(Math.abs(last.coords[0] + last.coords[2] - 517) < 1e-10);
  assert.equal(readSourceRegions(source)[0].id, "Weekly");
  assert.equal(renderPlan(readDocument(writeDocument(doc)), { width: 541 }).markup, renderPlan(doc, { width: 541 }).markup);
});

test("resolves portals against the instance, their contents against the portal, and connectors after layout", () => {
  const doc = readDocument(`region Page (400, 80) { layer L { Select s (20, 20, toEnd(20), 40) { state: "Open" } } }
    region Select (120,40) {
      layer Trigger { rect field (0,0,100%,100%) }
      portal Menu (0, 48, 100%, 128) {
        rect first (8, 12, 24, 20)
        rect last (end(8), 12, 24, 20)
        connector wire { from: "first.right" to: "last.left" }
        rect bar (8, end(4), toEnd(8), 4)
      }
      state Open { Trigger Menu }
      state Closed { Trigger }
    }`);
  const view = renderPlan(doc, { width: 500 });
  assert.equal(view.height, 196);
  assert.match(view.markup, /x="20" y="68" width="460" height="128"/);
  assert.match(view.markup, /x="8" y="120" width="444" height="4"/);
  assert.match(view.markup, /M32 22 L428 22/);
  const states = renderPlan(doc, { target: "Select", width: 360, states: ["Closed", "Open"] });
  assert.equal(states.width, 744);
  assert.equal(renderPlan(doc, { viewport: "design" }).height, 80);
  assert.match(writeDocument(doc), /portal Menu \(0, 48, 100%, 128\)/);
});

test("preserves token offsets and grid source across saves and adjusts anchored positions during edits", async () => {
  const source = `token Space = { edge: 16 columns: 4 }
region Bar (400, 80) {
  // columns
  col (Space.columns, Space.edge, 8)
  layer L {
    rect a (end(Space.edge), center, 25%, 20)
    rect b (1c, 0, 2c, toEnd(Space.edge))
  }
}`;
  const saved = writeDocument(readDocument(source));
  assert.match(saved, /\/\/ columns\n  col \(Space.columns, Space.edge, 8\)/);
  assert.match(saved, /end\(Space.edge\), center, 25%, 20/);
  assert.match(saved, /1c, 0, 2c, toEnd\(Space.edge\)/);
  const { after } = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "update", target: "Bar.L.a", dx: 8, dy: -4, set: { width: 120 } },
  ] });
  assert.match(after, /rect a \(end\(8\), center\(-4\), 30%, 20\)/);
  assert.deepEqual(inspect(readDocument(after), "Bar.L.a").bounds, [272,26,120,20]);
  const resized = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "update", target: "Bar", set: { width: 600 } },
  ] });
  assert.deepEqual(inspect(readDocument(resized.after), "Bar.L.a").bounds, [434,30,150,20]);
});

test("inserts into the local portal viewport and freezes coordinates on extraction", async () => {
  const source = `region Control (100, 40) {
    col (2, 8, 4)
    layer Main { rect card (2c, 8, 1c, toEnd(8)) }
    portal Menu (0, 48, 100%, 160) {}
  }`;
  const { after } = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "insert", target: "Control.Menu", source: "rect bottom (8, 120, toEnd(8), toEnd(8))" },
    { op: "extract", target: "Control.Main", start: 0, count: 1, name: "Tile", id: "tile" },
  ] });
  const doc = readDocument(after);
  assert.deepEqual(inspect(doc, "Control.Menu.bottom").coords, [8,120,84,32]);
  assert.deepEqual(inspect(doc, "Tile.Main.card").coords, [0,0,40,24]);
  assert.deepEqual(inspect(doc, "Control.Main.tile").coords, [52,8,40,24]);
});

test("rejects conflicting, out-of-scope and unresolved coordinates at the affected size", () => {
  const parse = (tuple, grid = "") => readDocument("region A (200,80) { "+grid+" layer L { rect r ("+tuple+") } }");
  assert.throws(() => parse("end,0,toEnd,10"), /同轴/);
  assert.throws(() => parse("0,center,10,toEnd(4)"), /纵轴.*同轴/);
  assert.throws(() => parse("1c,0,10,10"), /col/);
  assert.throws(() => parse("0,1c,10,10", "col (4,8,4)"), /横轴/);
  assert.throws(() => parse("3c,0,3c,10", "col (4,8,4)"), /越界/);
  assert.throws(() => parse("0,0,10,10", "col (4,8,4) col (1,0,0)"), /col/);
  assert.throws(() => parse("0,0,10,10", "col (4,100,4)"), /列宽/);
  assert.throws(() => parse("toEnd,0,10,10"), /位置/);
  assert.throws(() => parse("0,0,center,10"), /尺寸/);
  assert.throws(() => parse("0,0,0%,10"), /正数/);
  assert.throws(() => readDocument("region A (50,50) { layer L { scale rect r (0,0,10,10) } }"), /实例/);
  assert.throws(() => readDocument("region A (50,50) { layer L { circle dot (0,0,10%) } }"), /半径/);
  assert.throws(() => readDocument("region A (50,50) { col (2,0,0) portal P (1c,0,2c,20) { rect r (1c,0,10,10) } }"), /col/);
  assert.throws(() => readDocument("region A (50,50) { layer L { B small (0,0,32,40) } } region B (80,40) { layer Inner { rect r (16,0,toEnd(16),10) } }"), /A.L.small.Inner.r.*横轴.*32.*toEnd\(16\)/);
});

test("CLI previews other sizes without changing the design", () => {
  const cli = resolve(__dirname, "../apps/cli/cli.cjs");
  const run = (...args) => spawnSync(process.execPath, [cli, "render", example, ...args], { encoding: "utf8" });
  const wide = run("--width", "920", "--height", "400");
  assert.equal(wide.status, 0, wide.stderr);
  assert.match(wide.stdout, /x="768" y="332" width="128" height="44"/);
  assert.notEqual(run("--width", "0").status, 0);
});

test("resolves per-axis size limits, keeps their source, and warns without clamping", () => {
  const source = `token Limits = { width: 200 height: 120 }
region Card (200, 120) {
  prop label = "Hello"
  // minimum width
  minSize (Limits.width, _)
  maxSize (_, Limits.height)
  col (4, 8, 4)
  layer Main { rect surface (0,0,100%,100%) }
}`;
  const doc = readDocument(source);
  assert.deepEqual(inspect(doc, "Card").minSize, [200, null]);
  assert.deepEqual(doc.maxSize, [null, 120]);
  assert.deepEqual(check(doc), []);
  assert.deepEqual(check(doc, "Card", { width: 500, height: 20 }), []);
  const warnings = check(doc, "Card", { width: 160, height: 180 });
  assert.equal(warnings.length, 2);
  assert.match(warnings[0].warning, /160.*minSize.*200/);
  assert.match(warnings[1].warning, /180.*maxSize.*120/);
  assert.match(renderPlan(doc, { width: 160, height: 180 }).markup, /<rect x="0" y="0" width="160" height="180"/);
  const saved = writeDocument(doc);
  assert.match(saved, /\/\/ minimum width\n  minSize \(Limits.width, _\)\n  maxSize \(_, Limits.height\)/);
  assert.deepEqual(check(readDocument(saved)), []);
});

test("rejects invalid declarations and out-of-range default or host sizes", () => {
  const parse = (body) => readDocument("region Card (200,80) { " + body + " layer L {} }");
  for (const limits of ["minSize (0, _)", "maxSize (_, -1)", "minSize (200, _) minSize (_, 12)",
    "maxSize (300, _) maxSize (400, _)", "minSize (250, _) maxSize (100, _)",
    "minSize (201, _)", "maxSize (_, 79)", "layer Early {} minSize (100, _)"]) {
    assert.throws(() => parse(limits), /minSize|maxSize/);
  }
  assert.throws(() => parse("minSize (50%, _)"));
  assert.throws(() => parse("minSize (20, _) prop x = 2"), /参数/);
  assert.throws(() => readDocument(`region Home { minSize (400, _) layer L {} }`, undefined,
    { resolveRegionSize: () => ({ width: 390, height: 844 }) }), /390.*minSize.*400/);
});

test("checks actual instance frames through groups, but scale uses the declared layout", () => {
  const doc = readDocument(`region Screen (400,200) {
    layer Main {
      group g (0,0) { Card tiny (0,0,60,40) }
      scale Card thumb (80,0,50,10)
      Card tall (0,60,200,100)
    }
  }
  region Card (200,40) {
    minSize (100, 30)
    maxSize (_, 80)
    layer L { rect badge (100,0,80,40) }
  }`);
  const rows = check(doc);
  assert.deepEqual(rows.map(row => row.target), ["Screen.Main.g.tiny", "Screen.Main.g.tiny.L.badge", "Screen.Main.tall"]);
  assert.match(rows[0].warning, /minSize/);
  assert.equal(rows[1].warning, "超出画布");
  assert.match(rows[2].warning, /maxSize/);
  assert.match(renderPlan(doc).markup, /width="50" height="10" viewBox="0 0 200 40"/);
  assert.match(writeDocument(doc), /scale Card thumb/);
  assert.throws(() => readDocument(writeDocument(doc).replace("scale Card", "@scale Card")), /请使用 scale/);
  const annotated = readDocument('@scale("info") region Card (100,40) { layer L {} }');
  assert.equal(annotated.annotations[0].argument, "info");
});

test("retains mixed Token coordinates and comments after resizing and saving", () => {
  const source = `token Pad = 8
region P (400,80) {
  layer L {
    // keep me
    rect box (end(Pad),Pad,25%,20)
  }
  portal Menu (Pad,48,100%,80) { rect mark (Pad,0,toEnd(Pad),10) }
}`;
  const out = writeDocument(layoutRegion(readDocument(source), 600, 80));
  assert.match(out, /\/\/ keep me\n    rect box \(end\(Pad\), Pad, 25%, 20\)/);
  const edited = readDocument(out.replace("Pad = 8", "Pad = 12"));
  assert.deepEqual(inspect(edited, "P.L.box").coords, [438,12,150,20]);
  assert.deepEqual(edited.layers[1].portal, [12,48,600,80]);
  assert.deepEqual(inspect(edited, "P.Menu.mark").coords, [12,0,576,10]);
});

test("applies dependent geometry edits in order and extracts local Regions with Tokens", async () => {
  const source = `token Pad = 8
region P (400,80) {
  layer L {
    rect box (end(Pad),Pad,25%,20)
    rect line (Pad,40,toEnd(Pad),8)
  }
}`;
  const patch = async (source, operations) =>
    (await proposePatch({ source, baseRevision: await revision(source), operations })).after;
  const ops = [
    { op: "update", target: "P", set: { width: 600 } },
    { op: "update", target: "P.L.box", set: { width: 120 } },
    { op: "update", target: "P.L.line", dx: 8 },
    { op: "update", target: "P.L.line", set: { width: 250 } },
  ];
  let sequential = source;
  for (const op of ops) sequential = await patch(sequential, [op]);
  assert.equal(await patch(source, ops), sequential);
  assert.deepEqual(inspect(readDocument(sequential), "P.L.box").coords, [472,8,120,20]);
  assert.deepEqual(inspect(readDocument(sequential), "P.L.line").coords, [16,40,250,8]);
  const extracted = await patch(source, [...ops,
    { op: "extract", target: "P.L", start: 0, count: 1, name: "Part", id: "part" }]);
  assert.deepEqual(inspect(readDocument(extracted), "P.L.part").coords, [472,8,120,20]);
  assert.deepEqual(inspect(readDocument(extracted), "Part.Main.box").coords, [0,0,120,20]);
});

test("reports the full instance path for invalid sizes including groups and portals", () => {
  const source = `region P (100,80) { layer L { A wrapper (0,0,100%,60) { state: "Open" } } }
    region A (100,60) {
      portal Menu (0,0,100%,50) { group G (0,0) { B inner (0,0,100%,50) } }
      state Open { Menu }
    }
    region B (100,50) { layer N { rect bar (16,0,toEnd(16),40) } }`;
  const path = /P\.L\.wrapper\.Menu\.G\.inner\.N\.bar.*32.*toEnd/;
  const doc = readDocument(source);
  assert.throws(() => renderPlan(doc, { width: 32 }), path);
  assert.throws(() => check(doc, "P", { width: 32 }), path);
  assert.throws(() => readDocument(source.replace("100,80", "32,80")), path);
});

test("CLI checks the requested layout size without affecting the declared size", () => {
  const cli = resolve(__dirname, "../apps/cli/cli.cjs");
  function run(...args) {
    const result = spawnSync(process.execPath, [cli, "check", example, ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  const narrow = run("--width", "400");
  assert.match(narrow.rows[0].warning, /400.*minSize.*480/);
  const wide = run("--width", "1300");
  assert.match(wide.rows[0].warning, /1300.*maxSize.*1200/);
  assert.equal(narrow.revision, wide.revision);
  assert.deepEqual(run().rows, []);
});

test("checks fractional grid edges without rounding the coordinates or hiding real overflow", () => {
  const doc = readDocument(`region Foo (481,481) {
    col (12,0,16)
    row (12,0,16)
    layer L {
      rect aligned (9c,9r,4c,4r)
      rect wide (9c,0,149.667,100)
      rect tall (0,9r,100,149.667)
    }
  }`);
  assert.deepEqual(check(doc).map(r => r.target), ["Foo.L.wide", "Foo.L.tall"]);
  const span = 4 * ((481 - 176) / 12) + 48;
  assert.deepEqual(inspect(doc, "Foo.L.aligned").coords.slice(2), [span, span]);
});

test("keeps resized imports read-only and extracted Regions local in modules with imports", async () => {
  const options = { resolveImport: () => ({
    id: "child", source: "region Card (120,40) { minSize (100,_) layer L { rect bg (0,0,100%,100%) } }",
  }) };
  const source = `import { Card } from "./card.lloom"
    region P (240,80) { layer L { Card card (0,0,50%,40) } }`;
  const imported = readDocument(source, "Card", options);
  assert.throws(() => writeDocument(layoutRegion(imported, 140, 40)), /声明文件/);
  const { after } = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "extract", target: "P.L", start: 0, count: 1, name: "Part", id: "part" },
    { op: "update", target: "Part.Main.card", set: { width: 90 } },
  ] }, undefined, options);
  assert.doesNotMatch(after, /region Card/);
  assert.match(after, /region Part/);
  assert.match(check(readDocument(after, undefined, options), "P")[0].warning, /90.*minSize.*100/);
});

test("resizes schedule columns and rows independently and includes only internal gaps", () => {
  const doc = readDocument(readFileSync(resolve(__dirname, "../examples/08-schedule.lloom"), "utf8"));
  const train = view => view.layers[0].elements.find(e => e.id === "train").coords;
  assert.deepEqual(train(doc), [276,216,240,284]);
  assert.deepEqual(train(layoutRegion(doc, 912, 520)), [316,216,280,284]);
  assert.deepEqual(train(layoutRegion(doc, 792, 620)), [276,256,240,344]);
  const view = layoutRegion(doc, 912, 620);
  assert.deepEqual(train(view), [316,256,280,344]);
  assert.match(renderPlan(view).markup, /x="316" y="256" width="280" height="344"/);
  assert.equal(renderPlan(readDocument(writeDocument(doc)), { width: 912, height: 620 }).markup, renderPlan(view).markup);
  assert.deepEqual(check(doc, undefined, { width: 620, height: 440 }), []);
});

test("preserves row tokens, comments and unedited coordinates across edits", async () => {
  const source = `token Tracks = { rows: 4 inset: 10 gap: 8 }
    region Panel (400,220) {
      // times
      row (Tracks.rows, Tracks.inset, Tracks.gap)
      col (4,16,8)
      layer L {
        rect row (2c,2r,2c,2r)
        rect col (1c,end(Tracks.inset),1c,1r)
      }
    }`;
  const doc = readDocument(source);
  assert.deepEqual(doc.row, [4,10,8]);
  assert.deepEqual(doc.col, [4,16,8]);
  assert.deepEqual(doc.layers[0].elements.map(e => e.coords), [[110,62,180,96], [16,166,86,44]]);
  assert.match(writeDocument(layoutRegion(doc, 600, 300)), /rect row \(2c, 2r, 2c, 2r\)/);
  const { after } = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "update", target: "Panel.L.row", dy: 5 },
    { op: "update", target: "Panel.L.col", dx: 3 },
    { op: "update", target: "Panel", set: { width: 600, height: 300 } },
  ] });
  assert.match(after, /\/\/ times\n  row \(Tracks.rows, Tracks.inset, Tracks.gap\)/);
  assert.match(after, /rect row \(2c, 67, 2c, 2r\)/);
  assert.match(after, /rect col \(19, end\(Tracks.inset\), 1c, 1r\)/);
  assert.deepEqual(readDocument(after).layers[0].elements.map(e => e.coords), [[160,67,280,136], [19,226,136,64]]);
});

test("uses local rows for groups, portal frames and instances at their layout size", () => {
  const doc = readDocument(`region Page {
    row (2,0,0)
    layer L {
      Child live (0,1r,200,1r)
      scale Child thumb (0,2r,200,1r)
    }
    portal Menu (10,2r,100,1r) { rect bg (0,0,100%,100%) }
  }
  region Child (200,220) {
    row (4,10,8)
    layer L {
      group g (0,5) { circle dot (20,2r,4) }
      rect bar (0,3r,50%,toEnd(10))
      rect centerBar (0,center,10,2r)
    }
  }`, undefined, { resolveRegionSize: () => ({ width: 200, height: 600 }) });
  const [live, thumb] = doc.layers[0].elements.map(item => layoutInstance(doc.regions[1], item));
  assert.deepEqual(live.layers[0].elements[0].elements[0].coords, [20,82,4]);
  assert.deepEqual(live.layers[0].elements[1].coords, [0,154,100,136]);
  assert.deepEqual(live.layers[0].elements[2].coords, [0,82,10,136]);
  assert.deepEqual(thumb.layers[0].elements[1].coords, [0,114,100,96]);
  const portal = layoutRegion(doc, 200, 700).layers[1];
  assert.deepEqual(portal.portal, [10,350,100,350]);
  assert.deepEqual(portal.elements[0].coords, [0,0,100,350]);
  assert.throws(() => renderPlan(doc, { height: 88 }), /Page.L.live.*44.*row.*行高/);
});

test("rejects legacy grid declarations, invalid rows and row references outside their scope", () => {
  const parse = (decl, tuple = "0,0,10,10") =>
    readDocument("region A (200,80) { " + decl + " layer L { rect r (" + tuple + ") } }");
  const rows = "row (4,8,4)";
  assert.throws(() => parse("grid (4,8,4)"), /grid.*col/);
  assert.throws(() => parse(rows + " " + rows), /row.*一次/);
  assert.throws(() => parse("layer B {} " + rows), /row.*图层/);
  assert.throws(() => parse(rows + " prop name = 1"), /参数/);
  for (const tuple of ["0,0,0", "1.5,0,0", "2,-1,0", "2,0,-1"])
    assert.throws(() => parse("row (" + tuple + ")"), /row.*行数/);
  assert.throws(() => parse("row (3,20,20)"), /行高/);
  assert.throws(() => parse("col (4,8,4)", "0,1r,10,10"), /row/);
  for (const tuple of ["1r,0,10,10", "0,0,1r,10"])
    assert.throws(() => parse(rows, tuple), /行坐标.*纵轴/);
  for (const tuple of ["0,5r,10,10", "0,0,10,5r", "0,3r,10,3r"])
    assert.throws(() => parse(rows, tuple), /行号或跨度越界/);
  for (const unit of ["0r", "-1r", "1.5r", "1e0r"])
    assert.throws(() => parse(rows, "0," + unit + ",10,10"), /正整数字面量/);
  assert.throws(() => readDocument("region A (50,50) { row (2,0,0) portal P (0,1r,50,2r) { rect a (0,1r,10,10) } }"), /row/);
  assert.throws(() => readDocument("region A (50,50) { row (2,0,0) layer L { B b (0,1r,50,1r) } } region B (50,25) { layer L { rect a (0,1r,10,10) } }"), /row/);
});
