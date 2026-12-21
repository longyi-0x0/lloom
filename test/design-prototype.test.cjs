const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { test } = require("node:test");
const { buildSync } = require("esbuild");
const { readDocument } = require("@lonyi/lloom-core");
const { compileScene } = require("@lonyi/lloom-scene");
const { projectSizeResolver, readDesignProject } = require("../apps/design-project.cjs");

const exportsObject = {};
const { outputFiles: [bundle] } = buildSync({
  entryPoints: [resolve(__dirname, "../apps/design/src/prototype.mts")],
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
});
const compiled = { exports: exportsObject };
new Function("module", "exports", "require", bundle.text)(compiled, exportsObject, require);
const { createPrototype } = compiled.exports;

test("Codex plugin views stay inside host viewports and verify the selected proposal", () => {
  const root = resolve(__dirname, "../apps/design");
  const { platforms } = readDesignProject(readFileSync(resolve(root, "lloom.design.json"), "utf8"));
  const { surfaces, flows } = platforms.Codex;
  const views = [
    ["对话预览", "inline.lloom", "InlinePreview", "插件/多方案对比"],
    ["对话预览", "inline.lloom", "InlineReference", "插件/工程引用"],
    ["对话预览", "inline.lloom", "InlineSketch", "插件/独立试稿"],
    ["对话预览", "inline.lloom", "InlineComposition", "插件/组合预览"],
    ["文件查看器", "file.lloom", "FileOverview", "工作区/单文件"],
    ["全局入口", "project.lloom", "GlobalOverview", "工作区/全景"],
    ["全局入口", "gallery.lloom", "GlobalGallery", "工作区/画廊"],
    ["全局入口", "project.lloom", "GlobalComments", "工作区/评论"],
  ];
  assert.deepEqual(Object.keys(surfaces).sort(), [...new Set(views.map(([slot]) => slot)), "全屏预览"].sort());
  const docs = {};
  for (const [slot, file, region, page] of views) {
    const id = resolve(root, "docs/codex", file);
    const doc = readDocument(readFileSync(id, "utf8"), region, {
      id, resolveRegionSize: projectSizeResolver(platforms),
      resolveImport(specifier, importer) {
        const path = resolve(dirname(importer), specifier);
        return { id: path, source: readFileSync(path, "utf8") };
      },
    });
    assert.equal(doc.annotations.find(note => note.name === "page")?.argument, page);
    assert.equal(doc.annotations.find(note => note.name === "viewport")?.argument, "Codex/" + slot);
    const surface = surfaces[slot];
    const { x, y, width, height } = surface.viewports.default;
    assert.match(readFileSync(resolve(root, surface.background), "utf8"), /<svg/);
    assert.ok(y > 0 && x + width <= surface.width && y + height <= surface.height);
    assert.deepEqual([doc.width, doc.height], [width, height]);
    docs[region] = doc;
  }
  const openGallery = createPrototype(docs.GlobalOverview);
  assert.equal(openGallery.dispatch("click", openGallery.hit([190, 24], ["click"])).output, "openGallery");
  const gallery = createPrototype(docs.GlobalGallery);
  for (const [point, expected] of [[[90, 184], "Player"], [[90, 239], "Paused"], [[60, 120], "All"]]) {
    const result = gallery.dispatch("click", gallery.hit(point, ["click"]));
    assert.deepEqual(result.diagnostics, []);
    assert.equal(gallery.scene.state, expected);
  }
  for (const [x, event, page] of [[118, "openPlatform", "工作区/全景"], [154, "openCanvas", "工作区/画布"]]) {
    assert.equal(gallery.dispatch("click", gallery.hit([x, 24], ["click"])).output, event);
    assert.equal(flows.find(flow => flow.from.page === "工作区/画廊" && flow.event === event)?.to.page, page);
  }
  const commentStates = ["Idle", "Box", "BoxMarked", "Pen", "Arrow", "Point", "Edit", "Marked",
    "Saved", "Preview", "Failed", "Sent"];
  assert.deepEqual(docs.GlobalComments.states.map(state => state.id), commentStates);
  for (const state of commentStates) {
    const scene = compileScene(docs.GlobalComments, { state });
    const board = scene.children.flatMap(layer => layer.children).find(node => node.region === "ReviewBoard");
    assert.equal(board?.state, state);
  }
  for (const [point, event, destination] of [
    [[242, 26], "commentsToOverview", "工作区/全景"],
    [[625, 59], "finishComments", "工作区/画布"],
  ]) {
    const comment = createPrototype(docs.GlobalComments);
    if (event === "finishComments") comment.dispatch("click", comment.hit(point, ["click"]));
    const result = comment.dispatch("click", comment.hit(point, ["click"]));
    assert.equal(result.output, event);
    const flow = flows.find(item => item.event === event && item.from.page === "工作区/评论");
    assert.deepEqual(flow?.to, { surface: "全局入口", page: destination });
  }
  const comment = createPrototype(docs.GlobalComments);
  function clickComment(x, y) {
    const result = comment.dispatch("click", comment.hit([x, y], ["click"]));
    assert.deepEqual(result.diagnostics, []);
    assert.ok(result.changed);
    return result.output;
  }
  clickComment(625, 59);
  clickComment(530, 540);
  clickComment(320, 686);
  clickComment(380, 686);
  clickComment(460, 686);
  clickComment(530, 540);
  assert.equal(clickComment(752, 570), undefined);
  assert.equal(clickComment(777, 686), "addCommentToDraft");
  clickComment(642, 508);
  const sent = comment.hit([642, 508], ["draftSent"]);
  assert.ok(comment.target("draftSent", sent)?.endsWith(".Marker.note"));
  assert.ok(comment.dispatch("draftSent", sent).changed);

  function run(document, ...steps) {
    const session = createPrototype(document);
    function find(node, suffix) {
      if (node.id?.endsWith("." + suffix)) return node;
      for (const child of [...(node.children ?? []), ...(node.portals ?? [])]) {
        const match = find(child, suffix);
        if (match) return match;
      }
    }
    for (const step of steps) {
      const target = find(session.scene, step);
      assert.ok(target, step);
      const result = session.dispatch("click", target.id);
      assert.deepEqual(result.diagnostics, []);
      assert.ok(result.changed, step);
    }
    return session.scene;
  }
  assert.equal(run(docs.InlineReference, "Playing.mode1", "Actions.quote", "Added.back",
    "Actions.action", "Reference.missing", "Missing.retry").state, "Paused");
  assert.equal(run(docs.InlineSketch, "Unsaved.action", "Source.copy", "Source.back",
    "Unsaved.save", "Save.cancel", "Unsaved.save", "Save.write", "Saved.back").state, "Sketch");
  assert.equal(run(docs.InlineComposition, "Composition.action", "CompareSource.back").state, "Compare");
  for (const [point, state, window] of [
    [[525, 145], "FullscreenDetail", "DetailWindow"],
    [[428, 36], "FullscreenCompare", "CompareWindow"],
  ]) {
    const reply = createPrototype(docs.InlineComposition);
    const open = reply.dispatch("click", reply.hit(point, ["click"]));
    assert.deepEqual(open.diagnostics, []);
    assert.equal(reply.scene.state, state);
    assert.equal(reply.scene.portals.length, 1);
    assert.ok(reply.scene.portals[0].id.endsWith("." + window));
    const close = reply.dispatch("click", reply.hit([695, -128], ["click"]));
    assert.deepEqual(close.diagnostics, []);
    assert.equal(reply.scene.state, "Compare");
    assert.equal(reply.scene.portals.length, 0);
  }

  for (const [region, point, initial, destination] of [
    ["InlinePreview", [630, 40], "Options", "插件/工程引用"],
    ["InlineReference", [560, 283], "Playing", "插件/多方案对比"],
  ]) {
    const reply = createPrototype(docs[region]);
    const result = reply.dispatch("click", reply.hit(point, ["click"]));
    const page = docs[region].annotations.find(note => note.name === "page").argument;
    const flow = flows.find(item => item.event === result.output && item.from.page === page);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(reply.scene.state, initial);
    assert.deepEqual(flow?.to, { surface: "对话预览", page: destination });
  }
  const comparison = createPrototype(docs.InlinePreview);
  for (const [point, state] of [[[500, 40], "Comparison"], [[695, -128], "Options"]]) {
    const result = comparison.dispatch("click", comparison.hit(point, ["click"]));
    assert.deepEqual(result.diagnostics, []);
    assert.equal(comparison.scene.state, state);
    assert.equal(comparison.scene.portals.length, state === "Comparison" ? 1 : 0);
  }
  for (const [variant, x] of [["A", 100], ["B", 270], ["C", 440], ["Mix", 610]]) {
    const reply = createPrototype(docs.InlinePreview);
    function click(x, y, state, output) {
      const result = reply.dispatch("click", reply.hit([x, y], ["click"]));
      assert.deepEqual(result.diagnostics, []);
      if (output) assert.equal(result.output, output);
      else assert.doesNotMatch(result.output ?? "", /confirmWrite|requestCapture|select[A-C]|selectMix/);
      assert.equal(reply.scene.state, state);
      assert.equal(reply.scene.portals.length, state.startsWith("Zoom") || state.startsWith("Original") ? 1 : 0);
    }
    const confirm = "Confirm" + variant;
    const result = "Result" + variant;
    const close = state => click(695, -128, state);
    click(x, 160, "ZoomOptions" + variant);
    close("Options");
    click(x, 273, confirm, "select" + variant);
    click(110, 160, "Original" + variant);
    close(confirm);
    click(296, 160, "Zoom" + confirm);
    close(confirm);
    click(184, 365, "Feedback" + confirm, "requestFeedback");
    click(66, 365, confirm);
    click(79, 366, "Options");
    click(x, 273, confirm, "select" + variant);
    click(488, 366, "Cancelled");
    click(70, 366, "Options");
    click(x, 273, confirm, "select" + variant);
    click(615, 366, result, "confirmWrite" + variant);
    click(120, 171, "Zoom" + result);
    close(result);
    if (variant !== "A") click(500, 366, "Checked" + variant, "requestCapture" + variant);
    click(620, 366, (variant === "A" ? "Done" : "Closed") + variant);
    click(300, 290, variant === "A" ? result : "Checked" + variant);
  }
});

test("prototype changes only the clicked instance and routes its declared output to a page", () => {
  const doc = readDocument(`region Page (160, 60) {
    layer Content {
      Toggle left (0,0,60,60)
      Toggle right (70,0,60,60) { state: "On" }
    }
    on enabled Content.left -> open
  }
  region Toggle (60,60) {
    layer Off { rect control (0,0,60,60) { fill: #222222 } }
    layer On { rect control (0,0,60,60) { fill: #777777 } }
    default state Off { Off }
    state On { On }

    @setState("On")
    on click Off.control in Off -> enabled

    @setState("Off")
    on click On.control in On -> disabled
  }`);
  const session = createPrototype(doc);
  const instanceStates = () => session.scene.children[0].children.map(child => child.state);
  assert.deepEqual(instanceStates(), ["Off", "On"]);
  const click = point => session.dispatch("click", session.hit(point, ["click"]));
  assert.deepEqual(click([30, 30]), { changed: true, output: "open", diagnostics: [] });
  assert.deepEqual(instanceStates(), ["On", "On"]);
  assert.equal(click([30, 30]).output, undefined);
  assert.deepEqual(instanceStates(), ["Off", "On"]);
  assert.equal(doc.regions[1].states[0].id, "Off");
  assert.equal(click([80, 30]).changed, true);
  assert.deepEqual(instanceStates(), ["Off", "Off"]);
});

test("scopes flow endpoints and trigger uniqueness to a platform, surface and page", () => {
  const start = { surface: "Side", page: "Files/Canvas" };
  const next = { surface: "Window", page: "Files/Canvas" };
  const help = { surface: "Side", page: "Help" };
  const steps = [
    { from: start, to: next, label: "Continue", event: "open" },
    { from: start, to: help, label: "Show help" },
    { from: next, to: start, label: "Return", event: "open" },
  ];
  const project = flows => readDesignProject(JSON.stringify({ name: "Demo", platforms: {
    Codex: { surfaces: { Side: "desktop", Window: "desktop" }, flows },
    Web: { surfaces: { Browser: "desktop" } },
  } }));
  assert.deepEqual(project(steps).platforms.Codex.flows, steps);
  assert.throws(() => project([...steps, { ...steps[0], to: help }]), /重复绑定/);
  assert.throws(() => project([{ ...steps[0], event: "" }]), /非空字符串/);
  assert.throws(() => project([{ ...steps[0], to: { ...help, surface: "Browser" } }]), /未知空间/);
  assert.throws(() => project([{ ...steps[0], to: { ...help, page: "Help/" } }]), /完整 page 路径/);
});

test("reports invalid application state independently of Core parsing", () => {
  const doc = readDocument(`region Screen (10,10) {
    layer L { rect control (0,0,10,10) }
    @setState("Missing")
    on click L.control -> select
  }`);
  const session = createPrototype(doc);
  const result = session.dispatch("click", session.hit([5, 5], ["click"]));
  assert.equal(result.changed, false);
  assert.equal(result.output, "select");
  assert.match(result.diagnostics[0], /@setState/);
});

test("Design shells share page selection and playback while keeping their host actions", () => {
  const root = resolve(__dirname, "../apps/design");
  const { platforms } = readDesignProject(readFileSync(resolve(root, "lloom.design.json"), "utf8"));
  function open(file, region) {
    const id = resolve(root, "docs", file + ".lloom");
    const doc = readDocument(readFileSync(id, "utf8"), region, {
      id, resolveRegionSize: projectSizeResolver(platforms),
      resolveImport(specifier, importer) {
        const path = resolve(dirname(importer), specifier);
        return { id: path, source: readFileSync(path, "utf8") };
      },
    });
    const session = createPrototype(doc);
    function find(node, predicate) {
      if (predicate(node)) return node;
      for (const child of node.children ?? []) {
        const match = find(child, predicate);
        if (match) return match;
      }
    }
    return {
      state: name => name === region ? session.scene.state : find(session.scene, node => node.region === name)?.state,
      clickAt(x, y) {
        const result = session.dispatch("click", session.hit([x, y], ["click"]));
        assert.deepEqual(result.diagnostics, []);
        return result.output;
      },
      click(suffix) {
        const target = find(session.scene, node => node.id?.endsWith("." + suffix));
        assert.ok(target, region + " " + suffix);
        const result = session.dispatch("click", target.id);
        assert.deepEqual(result.diagnostics, []);
        return result.output;
      },
    };
  }

  assert.equal(open("desktop/start", "Home").clickAt(74, 798), "openLogin");
  const desktopLogin = open("desktop/login", "DesktopLogin");
  const webLogin = open("web/login", "WebLogin");
  for (const login of [desktopLogin, webLogin]) {
    assert.equal(login.clickAt(910, 542), "requestLink");
    assert.equal(login.state("LoginForm"), "Waiting");
  }
  assert.equal(desktopLogin.clickAt(1095, 635), "skipLogin");

  const project = open("lib/project", "Project");
  project.clickAt(895, 30);
  assert.equal(project.state("Project"), "Flow");
  project.clickAt(895, 30);
  assert.equal(project.state("Project"), "Overview");
  assert.equal(project.clickAt(540, 320), "openCanvas");

  const canvas = open("lib/events", "Events");
  assert.equal(canvas.clickAt(895, 30), "openOverview");
  canvas.clickAt(78, 308);
  assert.equal(canvas.state("Events"), "ViewQueue");
  canvas.clickAt(78, 274);
  assert.equal(canvas.state("Events"), "ViewPlaying");

  const tree = open("lib/navigation", "ProjectTree");
  tree.clickAt(160, 28);
  assert.equal(tree.state("ProjectTree"), "PlatformMenu");
  tree.clickAt(141, 99);
  assert.equal(tree.state("ProjectTree"), "Pages");
  tree.clickAt(160, 28);
  tree.clickAt(141, 68);
  assert.equal(tree.state("ProjectTree"), "Platform");
  assert.equal(tree.clickAt(82, 460), "showMini");

  for (const [file, region, action] of [
    ["desktop/project", "DesktopProject", "openCanvas"],
    ["web/project", "CloudProject", "openCanvas"],
    ["vscode/project", "VSCode", "Config"],
    ["codex/project", "GlobalDesign", "Player"],
  ]) {
    const view = open(file, region);
    if (region === "GlobalDesign") {
      const firstLaunch = open(file, "GlobalRecent");
      assert.equal(firstLaunch.click("NoRecent.choose"), "chooseWorkspace");
      assert.equal(firstLaunch.state(region), "NoRecent");
      assert.equal(view.click("Recent.choose"), "chooseWorkspace");
      assert.equal(view.state(region), "Recent");
      view.click("Recent.wave");
      assert.equal(view.state(region), "Player");
      view.clickAt(1000, 685);
      assert.equal(view.state(region), "Discover");
      view.click("Run0.next");
      view.click("Run1.next");
      assert.equal(view.state(region), "RunPlayer");
      view.click("Run2.exit");
      assert.equal(view.state(region), "Player");
      for (const [y, space] of [[460, "Mini"], [550, "Widget"]]) {
        view.clickAt(82, y);
        assert.equal(view.state(region), space);
        view.clickAt(1000, 40);
        assert.equal(view.state(region), "Discover" + space);
        view.click("Run0.next");
        view.click("Run1.exit");
        assert.equal(view.state(region), space);
        view.click(space + ".back");
      }
      assert.equal(view.clickAt(233, 23), "openOverview");
      assert.equal(view.state(region), "Overview");
      view.clickAt(80, 690);
      view.clickAt(80, 634);
      assert.equal(view.state(region), "OverviewPicker");
      view.click("Picker.cancel");
      assert.equal(view.state(region), "Overview");
      assert.equal(view.clickAt(450, 240), "openCanvas");
      assert.equal(view.state(region), "Player");
      view.clickAt(80, 690);
      view.clickAt(80, 589);
      assert.equal(view.state(region), "DesignProject");
      view.clickAt(80, 690);
      view.clickAt(80, 550);
      assert.equal(view.state(region), "Player");
      view.clickAt(280, 685);
      assert.equal(view.state(region), "Browse");
    }
    view.click("PlayerPage.edit");
    assert.equal(view.state("Proof"), "Select");
    view.click("Swatches.vinyl");
    assert.equal(view.state("Proof"), "Draft");
    view.click("Edited.undo");
    assert.equal(view.state("Proof"), "Select");
    view.click("Selection.replace");
    view.click("Edited.review");
    for (const [control, state] of [["paused", "Pause"], ["loading", "Buffer"], ["playing", "Review"]]) {
      view.click("Controls." + control);
      assert.equal(view.state("Proof"), state);
      view.click("Scope.check");
      view.click("Inspect.detail");
      view.click("Detail.fit");
      view.click("Verify.return");
      assert.equal(view.state("Proof"), state);
    }
    view.click("Frame.back");
    assert.equal(view.state("Studio"), "Player");
    view.click("Controls.toPaused");
    assert.equal(view.state("Playback"), "Paused");
    view.click("Single.open");
    assert.equal(view.state("Studio"), "Overview");
    view.click("Boards.pickQueue");
    assert.equal(view.state("Studio"), "Queue");
    view.click("Rows.pickPlayer");
    assert.equal(view.state("Studio"), "Player");
    // Click the label itself. Codex scales the 1320 × 864 workspace to 1100 × 720.
    const output = region === "GlobalDesign" ? view.clickAt(925, 33) : view.clickAt(1230, region === "DesktopProject" ? 76 : 40);
    if (action === "openCanvas") assert.equal(output, action);
    else assert.equal(view.state(region), action);
  }

  const mobile = open("mobile/project", "MobileProject");
  mobile.click("PlayerPage.compare");
  mobile.click("Review.verify");
  assert.equal(mobile.state("MobileProject"), "VerifyTrial");
  mobile.click("Check.back");
  assert.equal(mobile.state("MobileProject"), "Trial");
  mobile.click("After.prev");
  mobile.click("Review.verify");
  mobile.click("Check.back");
  assert.equal(mobile.state("MobileProject"), "Original");
  mobile.click("Review.back");
  mobile.click("Controls.toLoading");
  assert.equal(mobile.state("Playback"), "Loading");
  mobile.click("Header.back");
  mobile.click("Rows.pickAlbum");
  assert.equal(mobile.state("MobileProject"), "Album");
});

test("desktop window controls follow the desktop condition without changing the web tour", () => {
  const { renderPlan } = require("@lonyi/lloom-renderer-svg");
  const root = resolve(__dirname, "../apps/design");
  const { platforms } = readDesignProject(readFileSync(resolve(root, "lloom.design.json"), "utf8"));
  const id = resolve(root, "docs/index.lloom");
  const tour = desktop => readDocument(readFileSync(id, "utf8"), "Tour", {
    id, conditions: { desktop }, resolveRegionSize: projectSizeResolver(platforms),
    resolveImport(specifier, importer) {
      const path = resolve(dirname(importer), specifier);
      return { id: path, source: readFileSync(path, "utf8") };
    },
  });
  const mac = tour("macOS");
  const windows = tour("Windows");
  assert.match(renderPlan(mac, { state: "Desktop" }).markup, /#ff6259/);
  assert.doesNotMatch(renderPlan(windows, { state: "Desktop" }).markup, /#ff6259/);
  assert.equal(renderPlan(mac, { state: "Web" }).markup, renderPlan(windows, { state: "Web" }).markup);
});

test("slot placements relay clicks and child outputs, including repeated and empty fills", () => {
  const page = fill => createPrototype(readDocument(`
    region Page (120, 40) {
      layer L { Card card (0, 0, 120, 40) { ${fill} } }
      on follow L.card -> received
      on direct L.card -> tapped
    }
    region Card (120, 40) {
      slot Actions = Button
      layer L { Actions left (0, 0, 40, 40) Actions right (80, 0, 40, 40) }
      on press L.left -> follow
      on click L.left -> direct
    }
    region Button (40, 40) {
      layer Off { rect r (0, 0, 40, 40) }
      layer On { circle c (20, 20, 16) }
      default state Idle { Off }
      state Active { On }
      @setState("Active")
      on click -> press
    }
    region Actions (40, 40) { layer L {} on click -> unrelated }
  `));
  for (const fill of ["", "Actions: Button", "Actions { Button b (0, 0, 40, 40) }"]) {
    const p = page(fill);
    const result = p.dispatch("click", p.hit([10, 10], ["click"]));
    assert.deepEqual(result, { changed: true, output: "received", diagnostics: [] });
    const [left, right] = p.scene.children[0].children[0].children[0].children;
    const button = node => node.inline ? node.children[0].children[0] : node;
    assert.equal(button(left).state, "Active");
    assert.equal(button(right).state, "Idle");
  }
  for (const fill of ["Actions {}", "Actions { rect r (0, 0, 40, 40) }"]) {
    const p = page(fill);
    assert.equal(p.dispatch("click", p.hit([10, 10], ["click"])).output, "tapped");
  }
});

test("caller binds inline buttons by slot name without implicit click handlers", () => {
  const source = `
    region Page (240, 40) {
      layer Main {
        Card profile (0, 0, 240, 40) {
          Actions {
            Button follow (0, 0, 40, 40)
            group row (60, 0) { Button message (0, 0, 40, 40) }
          }
        }
      }
      layer Done {}
      default state Ready { Main }
      state Sent { Done }
      on click Main.profile.Actions.follow -> followUser
      on pointerEnter Main.profile.Actions.follow -> highlight
      @setState("Sent")
      on click Main.profile.Actions.row.message -> sendMessage
    }
    region Card (240, 40) {
      slot Actions
      layer Footer { Actions left (0, 0, 100, 40) Actions right (120, 0, 100, 40) }
    }
    region Button (40, 40) { layer L { rect bg (0, 0, 40, 40) } }
  `;
  const p = createPrototype(readDocument(source));
  const click = x => p.dispatch("click", p.hit([x, 10], ["click"]));
  assert.equal(click(10).output, "followUser");
  assert.equal(click(130).output, "followUser");
  const hovered = p.hit([130, 10], ["pointerEnter"]);
  assert.equal(p.target("pointerEnter", hovered), "Page.Main.profile.Footer.right.Main.follow");
  assert.equal(click(50).output, undefined);
  assert.deepEqual(click(190), { changed: true, output: "sendMessage", diagnostics: [] });
  assert.equal(p.scene.state, "Sent");
  assert.equal(click(130).output, undefined);

  const passive = createPrototype(readDocument(source.replace(/      on click Main[\s\S]*?sendMessage/, "")));
  assert.equal(passive.target("click", passive.hit([10, 10], ["click"])), undefined);
  assert.deepEqual(passive.dispatch("click", "Page.Main.profile.Footer.left.Main.follow"),
    { changed: false, output: undefined, diagnostics: [] });
});

test("nested caller receives named output from inline content before placement fallback", () => {
  const p = createPrototype(readDocument(`
    region Page (100, 40) {
      layer Main { Panel first (0, 0, 40, 40) Panel second (60, 0, 40, 40) }
      on chosen Main.second -> secondPicked
    }
    region Panel (40, 40) {
      layer Main { Card c (0, 0, 40, 40) { Body { Button b (0, 0, 40, 40) } } }
      on press Main.c.Body.b -> chosen
    }
    region Card (40, 40) {
      slot Body
      layer L { Body b (0, 0, 40, 40) }
      on press L.b -> fallback
    }
    region Button (40, 40) { layer L { rect r (0, 0, 40, 40) } on click -> press }
  `));
  assert.equal(p.dispatch("click", p.hit([65, 5], ["click"])).output, "secondPicked");
  assert.equal(p.dispatch("click", p.hit([5, 5], ["click"])).output, undefined);
});
