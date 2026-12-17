const anchorPattern = /^([^.]*)\.(top|right|bottom|left|center)$/u;

function endpoint(reference, elements, getBounds) {
  const match = typeof reference === "string" && anchorPattern.exec(reference);
  if (!match) return;
  const element = elements.get(match[1]);
  if (!element || element.type === "connector") return;
  const box = getBounds(element);
  if (!box) return;
  const [left, top, width, height] = box;
  const middleX = left + width / 2;
  const middleY = top + height / 2;
  return {
    top: [middleX, top, 0, -1], right: [left + width, middleY, 1, 0],
    bottom: [middleX, top + height, 0, 1], left: [left, middleY, -1, 0],
    center: [middleX, middleY, 0, 0],
  }[match[2]];
}

function validateConnections(elements, getBounds) {
  const nodes = new Map(elements.filter(item => item.id).map(item => [item.id, item]));
  for (const item of elements) {
    if (item.type === "connector") {
      for (const key of ["from", "to"])
        if (!endpoint(item.attrs[key], nodes, getBounds)) throw new Error("无效的连接端点 " + item.attrs[key]);
    }
    if (item.elements) validateConnections(item.elements, getBounds);
  }
}

function connectorPoints(item, elements, getBounds) {
  const from = endpoint(item.attrs.from, elements, getBounds);
  const to = endpoint(item.attrs.to, elements, getBounds);
  if (!from || !to) return;
  const [startX, startY, startDx, startDy] = from;
  const [endX, endY, endDx, endDy] = to;
  const distance = Math.max(12, Math.hypot(endX - startX, endY - startY) / 3);
  const start = [startX, startY];
  const end = [endX, endY];
  const controlA = [startX + startDx * distance, startY + startDy * distance];
  const controlB = [endX + endDx * distance, endY + endDy * distance];
  if (item.attrs.route === "curve") return { start, end, controlA, controlB };
  if (item.attrs.route === "orthogonal") {
    const corner = startDx ? [controlB[0], controlA[1]] : [controlA[0], controlB[1]];
    return { start, end, elbows: [controlA, corner, controlB] };
  }
  return { start, end };
}

module.exports = { connectorPoints, validateConnections };
