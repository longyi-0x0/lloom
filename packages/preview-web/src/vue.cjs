const { createRequire } = require("node:module");
const { readFile } = require("node:fs/promises");
const { dirname } = require("node:path");
const { digest } = require("@lonyi/lloom-preview");

// Compile with the implementation's Vue version. Keep style URL resolution relative to the SFC.
module.exports = function vuePlugin() {
  const styles = new Map();
  return {
    name: "lloom-vue",
    setup(build) {
      build.onResolve({ filter: /^lloom-style:/ }, args => ({ path: args.path, namespace: "lloom-style" }));
      build.onLoad({ filter: /.*/, namespace: "lloom-style" }, ({ path }) => styles.get(path));
      build.onLoad({ filter: /\.vue$/ }, async ({ path: filename }) => {
        const compiler = createRequire(filename)("vue/compiler-sfc");
        const source = await readFile(filename, "utf8");
        const { descriptor, errors } = compiler.parse(source, { filename });
        if (errors.length) throw errors[0];
        const scoped = descriptor.styles.some(style => style.scoped);
        const id = "data-v-" + digest(filename).slice(0, 10);
        const script = descriptor.script || descriptor.scriptSetup
          ? compiler.compileScript(descriptor, { id, genDefaultAs: "__component" }) : undefined;
        const parts = [script?.content ?? "const __component = {};"];
        const lang = (descriptor.scriptSetup ?? descriptor.script)?.lang ?? "js";
        if (!["js", "jsx", "ts", "tsx"].includes(lang)) throw new Error("Unsupported Vue script language: " + lang);
        if (descriptor.template) {
          if (descriptor.template.lang || descriptor.template.src) throw new Error("Use an inline HTML template.");
          const template = compiler.compileTemplate({
            source: descriptor.template.content, filename, id, scoped,
            compilerOptions: { bindingMetadata: script?.bindings, isTS: lang.startsWith("ts") },
          });
          if (template.errors.length) throw template.errors[0];
          parts.push(template.code, "__component.render = render;");
        }
        if (scoped) parts.push("__component.__scopeId = " + JSON.stringify(id) + ";");
        for (const [i, style] of descriptor.styles.entries()) {
          if (style.module || style.src || (style.lang && style.lang !== "css"))
            throw new Error("Use inline CSS or scoped CSS in Vue Previews.");
          const result = compiler.compileStyle({ source: style.content, filename, id, scoped: !!style.scoped });
          if (result.errors.length) throw result.errors[0];
          const key = "lloom-style:" + id + "-" + i;
          styles.set(key, { contents: result.code, loader: "css", resolveDir: dirname(filename) });
          parts.push("import " + JSON.stringify(key) + ";");
        }
        parts.push("export default __component;");
        return { contents: parts.join("\n"), loader: lang };
      });
    },
  };
};
