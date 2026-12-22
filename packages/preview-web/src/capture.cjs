const { captureBox } = require("@lonyi/lloom-preview-runner/presentation");
const { access, readFile } = require("node:fs/promises");
const { dirname, join } = require("node:path");
const { digest } = require("@lonyi/lloom-preview");
const runtime = require("./lifecycle.browser");

const site = "http://lloom-preview.local";
const implementationSite = "http://lloom-implementation.local";
const paneGap = 16;
const documentMarkup = content => (
  '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}body{background:white}</style>' +
  '</head><body>' + content + '</body></html>'
);
const assetLoaders = Object.fromEntries(
  [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".avif", ".woff", ".woff2", ".ttf", ".otf"]
    .map(extension => [extension, "dataurl"]),
);

async function compile(candidate) {
  if (candidate.bundle) {
    const { directory, revision, css } = candidate.bundle;
    const [js, style] = await Promise.all([
      readFile(join(directory, revision + ".js"), "utf8"),
      css ? readFile(join(directory, revision + ".css"), "utf8") : undefined,
    ]);
    if (digest(css ? [js, style] : [js]) !== revision) throw new Error("Preview bundle contents changed: " + candidate.id);
    return { js, css: style, revision };
  }
  const setups = (await Promise.all(["lloom.setup.ts", "lloom.setup.tsx"].map(async name => {
    const file = join(candidate.root, name);
    return await access(file).then(() => file, error => {
      if (error.code !== "ENOENT") throw error;
    });
  }))).filter(Boolean);
  if (setups.length > 1) throw new Error("Choose one lloom.setup.ts or lloom.setup.tsx.");
  const absWorkingDir = candidate.root;
  const { outputFiles } = await require("esbuild").build({
    absWorkingDir,
    plugins: candidate.sdk === "@lonyi/lloom-vue" ? [require("./vue.cjs")()] : [],
    stdin: {
      contents: [
        `import * as previews from ${JSON.stringify(candidate.file)};`,
        `import { mountPreview } from ${JSON.stringify(candidate.sdk)};`,
        setups.length ? `import setup from ${JSON.stringify(setups[0])};` : "const setup = undefined;",
        runtime,
      ].join("\n"),
      resolveDir: dirname(candidate.file),
      sourcefile: "lloom-entry.ts",
    },
    outfile: "lloom-component.js",
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    jsx: "automatic",
    define: {
      "process.env.NODE_ENV": '"development"',
      __VUE_OPTIONS_API__: "true", __VUE_PROD_DEVTOOLS__: "false", __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
    },
    loader: { ...assetLoaders, ".lloom": "text" },
    logLevel: "silent",
  });
  const js = outputFiles.find(file => file.path.endsWith(".js")).text;
  const css = outputFiles.find(file => file.path.endsWith(".css"))?.text;
  return { js, css, revision: digest(css ? [js, css] : [js]) };
}

const toDataImage = buffer => "data:image/png;base64," + buffer.toString("base64");

async function cropPanes(page, screenshot, viewport, crop, panes) {
  return page.evaluate(async ({ source, viewport, crop, panes }) => {
    const canvas = document.createElement("canvas");
    canvas.width = crop.width;
    canvas.height = crop.height;
    const context = canvas.getContext("2d");
    const image = new Image();
    image.src = source;
    await image.decode();
    function png(pane, [x, y]) {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, crop.width, crop.height);
      context.drawImage(image, pane, 0, viewport.width, viewport.height,
        -x, -y, viewport.width, viewport.height);
      return canvas.toDataURL().split(",")[1];
    }
    return Object.fromEntries(panes.map(({ name, offset, position }) => [name, png(offset, position)]));
  }, { source: toDataImage(screenshot), viewport, crop, panes });
}

function browserActions(page) {
  return async ({ frame }, operation, target, value) => {
    if (operation === "pointerUp") return page.mouse.up();
    const locate = {
      role: () => frame.getByRole(target.value, target.options),
      label: () => frame.getByLabel(target.value, { exact: true }),
      text: () => frame.getByText(target.value, { exact: true }),
      testId: () => frame.getByTestId(target.value),
      css: () => frame.locator(target.value),
    };
    const locator = locate[target.query]();
    switch (operation) {
      case "click":
        await locator.scrollIntoViewIfNeeded();
        // Real pointer input on disabled controls allows observing suppressed activation.
        if (await locator.isEnabled()) return locator.click();
        const bounds = await locator.boundingBox();
        if (!bounds) throw new Error("The disabled control is not visible.");
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        const hitsControl = await locator.evaluate(element => {
          const { left, top, width, height } = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
        });
        if (!hitsControl) throw new Error("Another element covers the disabled control.");
        return page.mouse.click(x, y);
      case "hover": return locator.hover();
      case "pointerDown":
        await locator.hover();
        return page.mouse.down();
      case "fill": return locator.fill(value);
      case "press": return locator.press(value);
      case "toBeDisabled": return locator.isDisabled();
      case "toBeVisible": return locator.isVisible();
      case "toBeFocused": return locator.evaluate(element => element.ownerDocument.activeElement === element);
      case "toHaveCount": return locator.count();
      case "toHaveValue": return locator.inputValue();
    }
    throw new Error(operation + " failed for " + JSON.stringify(target));
  };
}

async function stabilize(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

async function withinTimeout(promise, timeout, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + " timed out after " + timeout + " ms")), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function instanceCapture(frame, focus, viewport, offset) {
  const target = frame.locator(focus.selector);
  const bounds = await target.boundingBox();
  if (!bounds || !bounds.width || !bounds.height)
    throw new Error("The instance selector must match one visible implementation element.");
  const expected = focus.frame;
  const observed = [bounds.x - offset + viewport.x, bounds.y + viewport.y, bounds.width, bounds.height];
  const deltas = observed.map((value, index) => value - expected[index]);
  const [x, y, width, height] = focus.crop;
  const left = Math.floor(x);
  const top = Math.floor(y);
  const w = Math.ceil(x + width) - left;
  const h = Math.ceil(y + height) - top;
  if (w < 1 || h < 1 || w * h > 8_000_000) throw new Error("Instance crop exceeds the supported image size.");
  const crop = { x: left, y: top, width: w, height: h };
  return {
    crop,
    positions: [
      [left - viewport.x, top - viewport.y],
      // Align the panels for appearance comparison and record original positions separately.
      [left - viewport.x + deltas[0], top - viewport.y + deltas[1]],
    ],
    geometry: {
      instance: focus.id, selector: focus.selector, region: focus.region, state: focus.state,
      expected, observed, deltas, status: deltas.every(value => Math.abs(value) < 0.01) ? "passed" : "review",
    },
  };
}

async function capture(browser, bundle, input, svg, settings) {
  return captureImplementation(browser, bundle, input, captureBox(svg), { ...settings, svg });
}

async function captureImplementation(browser, bundle, input, box, { svg, timeout, operation = "compare" }) {
  const { width, height } = box;
  const offset = svg ? width + paneGap : 0;
  const environment = {
    viewport: { width, height }, deviceScaleFactor: 1, locale: "en-US",
    colorScheme: "light", reducedMotion: "reduce", timezoneId: "UTC",
  };
  const context = await browser.newContext({
    ...environment, viewport: { width: width + offset, height }, serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  const problems = [];
  page.on("pageerror", error => problems.push(error.message));
  const pane = (title, url) => `<iframe title="${title}" width="${width}" height="${height}" src="${url}" style="display:block;border:0"></iframe>`;
  const routes = new Map([
    [implementationSite + "/actual", {
      contentType: "text/html",
      body: documentMarkup('<div id="lloom-preview-root"></div>'),
    }],
  ]);
  if (svg) {
    routes.set(site + "/compare", {
      contentType: "text/html",
      body: documentMarkup(`<main style="display:flex;gap:${paneGap}px">${pane("Design", site + "/design")}${pane("Implementation", implementationSite + "/actual")}</main>`),
    });
    routes.set(site + "/design", {
      contentType: "text/html",
      body: documentMarkup(`<img alt="" style="position:absolute;left:${box.svgX}px;top:${box.svgY}px" src="data:image/svg+xml;base64,${Buffer.from(svg.markup).toString("base64")}">`),
    });
  }
  if (bundle.css) routes.set(implementationSite + "/component.css", { contentType: "text/css", body: bundle.css });
  await context.route("**/*", route => {
    const response = routes.get(route.request().url());
    if (response) return route.fulfill(response);
    problems.push("Resource was not bundled: " + route.request().url());
    return route.abort();
  });
  await page.exposeBinding("__lloomBrowser", browserActions(page));
  const shot = { animations: "disabled", caret: "hide", scale: "css" };
  let implementation;
  let mounted = false;
  try {
    return await withinTimeout((async () => {
      await page.goto(svg ? site + "/compare" : implementationSite + "/actual");
      const design = svg && page.frame({ url: site + "/design" });
      implementation = svg ? page.frame({ url: implementationSite + "/actual" }) : page.mainFrame();
      if (!implementation || (svg && !design)) throw new Error("Preview panes did not load.");
      if (bundle.css) await implementation.addStyleTag({ url: implementationSite + "/component.css" });
      // Set the Region's local origin inside the shared portal capture.
      await implementation.evaluate(({ input, box }) => {
        window.__lloomInput = input;
        const root = document.getElementById("lloom-preview-root");
        Object.assign(root.style, {
          position: "absolute", left: -box.x + "px", top: -box.y + "px",
          width: input.size.width + "px", height: input.size.height + "px",
        });
      }, { input, box });
      await implementation.addScriptTag({ content: bundle.js });
      mounted = true;
      const play = await implementation.evaluate(() => {
        // Keep the promise reachable even when a Preview's callback never settles.
        window.__lloom.pending = window.__lloom.mount();
        return window.__lloom.pending;
      });
      if (play.status === "failed") return { execution: "play-failed", play, environment, box };
      await Promise.all([stabilize(implementation), ...(design ? [stabilize(design)] : [])]);
      if (problems.length) throw new Error(problems.join("\n"));
      const verify = async () => {
        const verification = await implementation.evaluate(() => {
          window.__lloom.pending = window.__lloom.verify();
          return window.__lloom.pending;
        });
        if (problems.length) throw new Error(problems.join("\n"));
        return verification;
      };
      if (operation === "verify") return { execution: "captured", play, environment, ...await verify() };
      const overflow = await implementation.locator("body *").evaluateAll(elements => elements.some(element => {
        if (getComputedStyle(element).visibility === "hidden") return false;
        const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
        return width > 0 && height > 0 && (left < -0.5 || top < -0.5 || right > innerWidth + 0.5 || bottom > innerHeight + 0.5);
      }));
      const focus = input.focus && await instanceCapture(implementation, input.focus, box, offset);
      const crop = focus?.crop ?? box;
      const screenshot = await page.screenshot(shot);
      const [designPosition, actualPosition] = focus?.positions ?? [[0, 0], [0, 0]];
      const panes = [{ name: "actual", offset, position: actualPosition }];
      if (design) panes.push({ name: "design", offset: 0, position: designPosition });
      const evidence = await cropPanes(page, screenshot, box, crop, panes);
      const verification = operation === "compare" ? await verify() : undefined;
      await implementation.evaluate(() => window.__lloom.dispose());
      mounted = false;
      return {
        execution: "captured",
        ...(evidence.design && { design: Buffer.from(evidence.design, "base64") }),
        actual: Buffer.from(evidence.actual, "base64"),
        play, overflow, environment, box: crop, geometry: focus?.geometry, ...verification,
      };
    })(), timeout, "Browser Preview");
  } finally {
    try {
      if (mounted) await withinTimeout(implementation.evaluate(() => window.__lloom?.dispose()), 500, "Preview cleanup");
    } catch {
      // Closing the isolated context also tears down pending work.
    } finally {
      await context.close();
    }
  }
}

async function startBrowser() {
  try {
    return await require("playwright").chromium.launch();
  } catch (error) {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    throw new Error("Install the runner's Chromium with npx playwright@1.59.1 install chromium.");
  }
}

module.exports = { captureBox, compile, capture, captureImplementation, startBrowser, withinTimeout };
