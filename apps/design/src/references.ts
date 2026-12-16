export interface FdReference {
  from: string;
  to: string;
  layer: string;
  instance: string;
  coords: readonly number[];
  state?: string;
}

export interface FdDefinition {
  id: string;
  width: number;
  height: number;
  layers: number;
}

interface NodeInfo extends FdDefinition {
  incoming: FdReference[];
  outgoing: FdReference[];
  children: Map<NodeInfo, FdReference[]>;
  rank: number;
  reachable: boolean;
  x: number;
  y: number;
}

const W = 156, H = 62, GAP = 80, ROW = 100, PAD = 30;

function arrange(definitions: readonly FdDefinition[], references: readonly FdReference[]) {
  const nodes = new Map<string, NodeInfo>();
  for (const item of definitions) nodes.set(item.id, {
    ...item, children: new Map(), incoming: [], outgoing: [], rank: 0, reachable: false, x: 0, y: 0,
  });
  for (const site of references) {
    const from = nodes.get(site.from)!;
    const to = nodes.get(site.to)!;
    from.outgoing.push(site);
    to.incoming.push(site);
    if (!from.children.has(to)) from.children.set(to, []);
    from.children.get(to)!.push(site);
  }

  // Assign each definition to the right of all its parents, including shared children.
  const root = nodes.get(definitions[0].id)!;
  root.reachable = true;
  const queue = [...nodes.values()].filter(node => !node.incoming.length);
  const pending = new Map([...nodes.values()].map(node => [node, node.incoming.length]));
  const columns: NodeInfo[][] = [];
  for (const node of queue) {
    (columns[node.rank] ??= []).push(node);
    for (const [child, sites] of node.children) {
      child.reachable ||= node.reachable;
      child.rank = Math.max(child.rank, node.rank + 1);
      const left = pending.get(child)! - sites.length;
      pending.set(child, left);
      if (!left) queue.push(child);
    }
  }
  if (queue.length !== nodes.size) throw new Error("Region 不能循环引用");
  const rows = Math.max(...columns.map(column => column.length));
  const hasSkip = queue.some(n => [...n.children.keys()].some(c => c.rank > n.rank + 1));
  const margin = hasSkip ? 68 : PAD;
  columns.forEach((column, i) => {
    column.sort((a,b) => Number(b.reachable) - Number(a.reachable));
    column.forEach((node,j) => {
      node.x = PAD + i * (W + GAP);
      node.y = margin + (j + (rows - column.length) / 2) * ROW;
    });
  });
  return { nodes, root, width: 2 * PAD + columns.length * (W + GAP) - GAP,
    height: margin + (rows - 1) * ROW + H + PAD };
}

export function mountFdReferences(
  host: HTMLElement, definitions: readonly FdDefinition[], references: readonly FdReference[],
  current: string, onOpen: (id: string, layer?: string) => void,
) {
  const doc = host.ownerDocument;
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text?: string) {
    const el = doc.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(parent: HTMLElement, label: string, action: () => void, cls = "") {
    const el = add(parent, "button", cls, label);
    el.type = "button";
    el.onclick = action;
    return el;
  }
  const { nodes, root, width, height } = arrange(definitions, references);
  const box = add(host,"div","fd-refs");
  const head = add(box,"div","fd-refs-head");
  const select = add(head,"select","fd-refs-select");
  select.setAttribute("aria-label","定位 Region");
  for (const node of nodes.values()) add(select,"option","",node.id).value = node.id;
  add(head,"span","fd-refs-summary",`${nodes.size} 个定义 · ${references.length} 处引用`);
  const zoom = add(head,"div","fd-refs-zoom");
  const body = add(box,"div","fd-refs-body");
  const viewport = add(body,"div","fd-refs-viewport");
  const extent = add(viewport,"div","fd-refs-extent");
  const graph = add(extent,"div","fd-refs-graph");
  const panel = add(body,"section","fd-refs-detail");
  panel.setAttribute("aria-label", "Region 详情");
  const detailBar = add(panel,"div","fd-refs-detail-bar");
  const detailTitle = add(detailBar,"h3","");
  const closeDetail = button(detailBar,"收起",hideDetail,"fd-refs-collapse");
  const detail = add(panel,"div","fd-refs-detail-content");
  const svg = doc.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("width",String(width));
  svg.setAttribute("height",String(height));
  svg.setAttribute("aria-hidden","true");
  graph.append(svg);
  graph.style.width = width + "px";
  graph.style.height = height + "px";
  let active = nodes.get(current) ?? root;
  let scale = 1;
  let detailInvoker: HTMLElement | undefined;
  function showDetail(invoker: HTMLElement, focus: boolean) {
    detailInvoker = invoker;
    body.dataset.detailsOpen = "";
    if (focus && closeDetail.getClientRects().length) closeDetail.focus({ preventScroll: true });
  }
  function hideDetail() {
    delete body.dataset.detailsOpen;
    detailInvoker?.focus({ preventScroll: true });
  }
  box.addEventListener("keydown", event => {
    if (event.key !== "Escape" || body.dataset.detailsOpen === undefined || !closeDetail.getClientRects().length) return;
    event.preventDefault();
    hideDetail();
  });
  function center() {
    viewport.scrollLeft = (active.x + W/2) * scale - viewport.clientWidth/2;
    viewport.scrollTop = (active.y + H/2) * scale - viewport.clientHeight/2;
  }
  const minus = button(zoom,"−",() => resize(scale - 0.15));
  minus.setAttribute("aria-label","缩小");
  const fit = button(zoom,"适应",() => resize(Math.min(1,viewport.clientWidth/width,viewport.clientHeight/height)));
  fit.title = "适应窗口";
  const plus = button(zoom,"+",() => resize(scale + 0.15));
  plus.setAttribute("aria-label","放大");
  function resize(value: number) {
    scale = Math.max(0.25,Math.min(1.6,value));
    graph.style.transform = `scale(${scale})`;
    extent.style.width = width * scale + "px";
    extent.style.height = height * scale + "px";
    minus.disabled = scale <= 0.25;
    plus.disabled = scale >= 1.6;
    center();
  }
  const buttons = new Map<NodeInfo, HTMLButtonElement>();
  const edges: { from: NodeInfo; to: NodeInfo; group: SVGGElement }[] = [];
  let lane = 0;
  for (const node of nodes.values()) {
    const el = button(graph,"",() => choose(node,false),"fd-refs-node");
    el.addEventListener("click", event => showDetail(el, event.detail === 0));
    buttons.set(node,el);
    el.style.left = node.x + "px";
    el.style.top = node.y + "px";
    el.style.width = W + "px";
    el.style.height = H + "px";
    el.title = node.id;
    el.setAttribute("aria-label",node.id);
    el.ondblclick = () => onOpen(node.id);
    if (!node.reachable) el.classList.add("is-unused");
    add(el,"strong","",node.id);
    const tag = node === root ? "入口" : !node.reachable ? "未接入" : node.incoming.length > 1 ? "共享" : "";
    add(el,"span","",[tag,node.layers + " 层",node.incoming.length + " 处引用"].filter(Boolean).join(" · "));
    const targets = [...node.children].sort(([a],[b]) => a.y-b.y);
    targets.forEach(([to,sites],i) => {
      const group = doc.createElementNS(svg.namespaceURI!,"g") as SVGGElement;
      edges.push({from:node,to,group});
      svg.append(group);
      const x = node.x + W, y = node.y + H/2 + (i-(targets.length-1)/2) * Math.min(14,40/targets.length);
      const tx = to.x-2, ty = to.y + H/2;
      const skip = to.rank > node.rank + 1;
      const top = 12 + (lane % 4)*12;
      if (skip) lane++;
      const line = doc.createElementNS(svg.namespaceURI!,"path");
      line.setAttribute("d",skip
        ? `M${x} ${y} H${x+18} V${top} H${tx-18} V${ty} H${tx}`
        : `M${x} ${y} C${x+40} ${y} ${tx-40} ${ty} ${tx} ${ty}`);
      const arrow = doc.createElementNS(svg.namespaceURI!,"polygon");
      arrow.setAttribute("points",`${tx},${ty} ${tx-7},${ty-4} ${tx-7},${ty+4}`);
      group.append(line,arrow);
      if (sites.length > 1) {
        const count = doc.createElementNS(svg.namespaceURI!,"text");
        count.setAttribute("x",String((x+tx)/2));
        count.setAttribute("y",String((skip ? top : (y+ty)/2)+4));
        count.textContent = "×" + sites.length;
        group.append(count);
      }
    });
  }

  function section(title: string, sites: FdReference[], incoming: boolean) {
    add(detail,"h4","",title + " · " + sites.length);
    if (!sites.length) add(detail,"p","fd-refs-empty",incoming ? "没有其他定义引用它" : "没有子 Region");
    for (const site of sites) {
      const peer = nodes.get(incoming ? site.from : site.to)!;
      const row = add(detail,"div","fd-refs-row");
      const link = button(row,peer.id,() => {
        choose(peer,true);
        if (closeDetail.getClientRects().length) closeDetail.focus({ preventScroll: true });
        else buttons.get(peer)?.focus({ preventScroll: true });
      },"fd-refs-link");
      link.title = "查看 " + peer.id;
      const location = button(row,site.layer + " / " + site.instance,
        () => onOpen(site.from,site.layer),"fd-refs-location");
      location.title = "定位到 " + site.from + " 的引用图层";
      const [x,y,w,h] = site.coords;
      add(row,"span","",`(${x}, ${y}) · ${w} × ${h}` + (site.state ? " · " + site.state : ""));
    }
  }
  function choose(node: NodeInfo, scroll: boolean) {
    active = node;
    select.value = node.id;
    for (const [item,el] of buttons) el.setAttribute("aria-pressed",String(item === node));
    for (const {from,to,group} of edges) {
      const highlighted = from === node || to === node;
      group.classList.toggle("is-active",highlighted);
      if (highlighted) svg.append(group);
    }
    detail.replaceChildren();
    detailTitle.textContent = node.id;
    add(detail,"span","fd-refs-size",`${node.width} × ${node.height} · ${node.layers} 个图层`);
    if (!node.reachable) add(detail,"p","fd-refs-empty","从入口无法到达此定义");
    button(detail,"打开定义",() => onOpen(node.id),"fd-refs-open");
    section("被引用",node.incoming,true);
    section("引用了",node.outgoing,false);
    detail.scrollTop = 0;
    if (scroll) center();
  }
  select.onchange = () => {
    choose(nodes.get(select.value)!,true);
    showDetail(select, false);
  };
  choose(active,false);
  resize(1);
  const frame = doc.defaultView?.requestAnimationFrame(() => {
    resize(Math.min(1, Math.max(0.7, viewport.clientWidth/width)));
  });
  return { destroy() {
    if (frame !== undefined) doc.defaultView?.cancelAnimationFrame(frame);
    box.remove();
  } };
}
