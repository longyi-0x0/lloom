const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseHTML } = require("linkedom");
const { mountGallery } = require("@lonyi/lloom-ui/gallery");
const { scanProject } = require("@lonyi/lloom-ui/gallery-catalog");

const catalog = scanProject([{ path: "ui.lloom", source: `
  @gallery
  region Button (80, 40) {
    layer Base {}
    state A { Base }
    state B { Base }
    state Other { Base }
  }
  @gallery region Label (80, 40) { layer Base {} }
` }]);
const component = "#file=ui.lloom&region=Button";
const first = component + "&state=A";
const extension = "&view=implementation";

function open(views, hash = first) {
  const { document, Event } = parseHTML("<html><body></body></html>");
  const changes = [];
  let onChange;
  const navigation = {
    read: () => hash,
    go(next, replace) { changes.push({ next, replace }); hash = next; },
    subscribe(fn) { onChange = fn; return () => { onChange = undefined; }; },
  };
  const gallery = mountGallery(document.body, { navigation, views });
  gallery.update(catalog);
  return {
    gallery, changes, document,
    visit(next) { hash = next; onChange(); },
    tabs: () => [...document.querySelectorAll(".tab")].map(el => el.textContent),
    click(selector) {
      const event = new Event("click", { bubbles: true, cancelable: true });
      event.button = 0;
      document.querySelector(selector).dispatchEvent(event);
    },
  };
}

test("gallery views validate registrations and leave ordinary navigation intact", () => {
  const view = { id: "implementation", label: "实现", available: () => true, mount: () => () => {} };
  for (const id of ["", "source", "preview", "implementation"])
    assert.throws(() => open([view, { ...view, id }]), /视图/);
  const base = open();
  assert.deepEqual(base.tabs(), ["预览", "源码"]);
  base.gallery.destroy();
  const host = open([view], component);
  assert.deepEqual(host.tabs(), []);
  host.visit("#file=ui.lloom&region=Label" + extension);
  assert.deepEqual(host.tabs(), ["预览", "实现", "源码"]);
  assert.equal(host.document.querySelector(".tab.active").textContent, "实现");
  host.visit(first + "&view=unknown");
  assert.deepEqual(host.changes.at(-1), { next: first, replace: true });
  host.gallery.destroy();
});

test("gallery views handle deep links, state switches, history, rescan and disposal", () => {
  const events = [];
  const bindings = new Map([
    ["ui.lloom#Button", new Map([["A", { disabled: false }], ["B", { disabled: true }]])],
  ]);
  const lookup = (component, state) => bindings.get(component.path + "#" + component.id)?.get(state?.id);
  const view = {
    id: "implementation", label: "实现",
    available: ({ component, state }) => !!lookup(component, state),
    mount(container, { component, state, preview }, signal) {
      events.push([component.id, state.id, lookup(component, state).disabled, preview.width]);
      signal.addEventListener("abort", () => events.push("abort"));
      return () => events.push(container.isConnected ? "cleanup" : "detached");
    },
  };
  const host = open([view], first + extension);
  assert.deepEqual(host.tabs(), ["预览", "实现", "源码"]);
  assert.deepEqual(events, [["Button", "A", false, 80]]);
  host.click('nav a[href*="state=B"]');
  assert.deepEqual(host.changes.at(-1), { next: component + "&state=B" + extension, replace: false });
  assert.deepEqual(events.slice(1), ["abort", "cleanup", ["Button", "B", true, 80]]);
  host.click('nav a[href*="state=Other"]');
  assert.deepEqual(host.changes.at(-1), { next: component + "&state=Other", replace: true });
  assert.deepEqual(host.tabs(), ["预览", "源码"]);
  host.visit(first + extension);
  host.visit(first);
  assert.equal(host.document.querySelector(".tab.active").textContent, "预览");
  host.click('.tab[href*="implementation"]');
  host.gallery.update(catalog);
  assert.deepEqual(events.slice(-3), ["abort", "cleanup", ["Button", "A", false, 80]]);
  host.gallery.showMessage({ title: "扫描中" });
  assert.deepEqual(events.slice(-2), ["abort", "cleanup"]);
  host.gallery.update(catalog);
  host.gallery.destroy();
  host.gallery.destroy();
  assert.equal(events.filter(event => event === "cleanup").length, 6);
  assert.equal(host.document.body.childElementCount, 0);
});

test("a failed mount cancels pending work and offers a return to preview", () => {
  let pending;
  const host = open([{
    id: "implementation", label: "实现", available: () => true,
    mount(container, selection, signal) {
      pending = signal;
      container.textContent = "partial";
      throw new Error("组件未注册");
    },
  }], first + extension);
  assert.equal(pending.aborted, true);
  assert.match(host.document.querySelector(".notice").textContent, /组件未注册/);
  assert.equal(host.document.querySelector(".extension-view"), null);
  host.click(".notice a");
  assert.ok(host.document.querySelector(".full-preview img"));
  host.gallery.destroy();
});
