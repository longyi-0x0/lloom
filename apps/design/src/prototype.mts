import { part, resolveEvents, type Document, type Region, type ResolvedEvent } from "@lonyi/lloom-core";
import { compileScene, createSceneIndex, type Point, type SceneNode } from "@lonyi/lloom-scene";

interface Scope {
  id: string;
  region: Region;
  bindings: ResolvedEvent[];
  state?: string;
}
interface Delivery {
  scope: Scope;
  binding: ResolvedEvent;
  target: string;
}

export function stateAction(region: Region, binding: ResolvedEvent) {
  const notes = binding.annotations?.filter(note => note.name === "setState") ?? [];
  if (!notes.length) return undefined;
  const next = notes[0].argument;
  return notes.length === 1 && typeof next === "string" && region.states.some(state => state.id === next) ? next : null;
}

export function createPrototype(document: Document) {
  const states = new Map<string, string>();
  const definitions = new Map(document.regions.map(region => [region.id, region]));
  const root = part(document.id);
  const scopes = new Map<string, Scope>();
  const inlineSlots = new Map<string, { owner: string; source: string; layer: string }>();
  let scene = build();
  let index = createSceneIndex(scene);

  function build() {
    const result = compileScene(document, { state: states.get(root), instanceState: id => states.get(id) });
    scopes.clear();
    inlineSlots.clear();
    function add(id: string, region: Region, state: string | null) {
      scopes.set(id, { id, region, state: state ?? undefined, bindings: resolveEvents(region, state ?? undefined) });
    }
    function visit(node: SceneNode) {
      if (node.type === "instance") {
        if (node.inline) {
          const layer = node.children[0];
          inlineSlots.set(node.id, {
            owner: node.inlineOwner!, source: layer.source.slice(layer.source.indexOf(".") + 1), layer: layer.id,
          });
        } else add(node.id, definitions.get(node.region)!, node.state);
        for (const layer of node.children) layer.children.forEach(visit);
      } else if (node.type === "group") node.children.forEach(visit);
    }
    add(root, document, result.state);
    for (const layer of [...result.children, ...result.portals]) layer.children.forEach(visit);
    return result;
  }

  function route(type: string, target: string) {
    const deliveries: Delivery[] = [];
    let output: string | undefined;
    let current = target;
    let path = target;
    function match(scope: Scope, relative?: string, prefix?: string) {
      return scope.bindings.filter(binding => binding.type === type &&
        (!prefix || binding.target?.startsWith(prefix + ".")) &&
        (!binding.target || relative === binding.target ||
          (deliveries.length === 0 && relative?.startsWith(binding.target + "."))))
        .reduce<ResolvedEvent | undefined>((best, next) =>
          !best || (next.target?.length ?? 0) > (best.target?.length ?? 0) ? next : best, undefined);
    }
    while (path) {
      const slot = inlineSlots.get(path);
      let scope = scopes.get(path);
      let binding: ResolvedEvent | undefined;
      let concrete: string | undefined;
      if (slot) {
        // Prefer an explicit caller binding. Keep the physical placement for
        // hover and focus even when the same fill is drawn more than once.
        const caller = scopes.get(slot.owner);
        if (caller && current.startsWith(slot.layer + ".")) {
          const relative = slot.source + current.slice(slot.layer.length);
          binding = match(caller, relative, slot.source);
          if (binding) {
            scope = caller;
            path = caller.id;
            concrete = slot.layer + binding.target!.slice(slot.source.length);
          }
        }
        if (!binding) current = path;
      }
      if (scope) {
        binding ??= match(scope, current === path ? undefined : current.slice(path.length + 1));
        if (binding) {
          const target = concrete ?? (binding.target ? scope.id + "." + binding.target : scope.id);
          deliveries.push({ scope, binding, target });
          type = binding.name;
          if (path === root) output = type;
        } else if (deliveries.length) break;
        current = path;
      }
      path = path.slice(0, Math.max(0, path.lastIndexOf(".")));
    }
    return { deliveries, output };
  }

  function hit(point: Point, types: string[]) {
    const node = index.hitTest(point, {
      include: node => types.some(type => route(type, node.id).deliveries.length > 0),
      localBounds(node) {
        // Point text stores a baseline anchor in Core. Give it a hit area in the preview.
        if (node.type === "text") {
          const [x, y] = node.coords;
          const size = Number(node.attrs.size) || 16;
          const width = [...node.content].reduce((sum, ch) => sum + (/[^\u0000-\u00ff]/u.test(ch) ? size : size * 0.6), 0);
          const align = node.attrs.align;
          return [x - (align === "center" || align === "middle" ? width / 2 : align === "end" ? width : 0), y - size, width, size * 1.25];
        }
        return "frame" in node ? node.frame : node.bounds;
      },
    });
    if (node) return node.id;
    const [x, y, width, height] = scene.frame;
    if (point[0] >= x && point[0] <= x + width && point[1] >= y && point[1] <= y + height) return root;
  }

  return {
    get scene() { return scene; },
    hit,
    dispatch(type: string, target = root) {
      if (target !== root && !index.findById(target)) target = root;
      const { deliveries, output } = route(type, target);
      let changed = false;
      const diagnostics: string[] = [];
      for (const { scope, binding } of deliveries) {
        const next = stateAction(scope.region, binding);
        if (next === undefined) continue;
        if (next === null) {
          diagnostics.push(scope.region.id + " 的 @setState 需要一个本 Region 的状态 ID。");
          continue;
        }
        if (scope.state !== next) {
          states.set(scope.id, next);
          changed = true;
        }
      }
      if (changed) {
        scene = build();
        index = createSceneIndex(scene);
      }
      return { changed, output, diagnostics };
    },
    /** Use the actual bound object as the hover/focus target across changes to its decoration. */
    target(type: string, id?: string) {
      if (!id) return;
      const delivery = route(type, id).deliveries[0];
      return delivery?.target;
    },
  };
}
