import { multiply, transformRect, unionBounds } from "@lonyi/lloom-scene";
import type { Command, DisplayList, Matrix, Rect } from "./index.js";

function footprint(cmd: Command): Rect | undefined {
  let box: Rect;
  if (cmd.op === "drawRect") box = cmd.rect;
  else if (cmd.op === "drawCircle") {
    const [x, y] = cmd.center;
    box = [x - cmd.radius, y - cmd.radius, 2 * cmd.radius, 2 * cmd.radius];
  } else return;
  // The miter limit also bounds joins on zero-radius rectangles.
  const margin = cmd.paint.stroke ? cmd.paint.width * 2 : 0;
  return [box[0] - margin, box[1] - margin, box[2] + 2 * margin, box[3] + 2 * margin];
}

/** undefined requests complete redraw, null means that the pixels are unchanged. */
export function drawingDamage(before: DisplayList, after: DisplayList): Rect | null | undefined {
  if (before.commands.length !== after.commands.length || before.font !== after.font || before.images !== after.images
      || before.viewport.some((n, i) => n !== after.viewport[i])) return;
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  let damage: Rect | null = null;
  for (let i = 0; i < before.commands.length; i++) {
    const old = before.commands[i], next = after.commands[i];
    if (old !== next && JSON.stringify(old) !== JSON.stringify(next)) {
      const a = footprint(old), b = footprint(next);
      if (!a || !b) return;
      const changed = unionBounds(transformRect(matrix, a), transformRect(matrix, b));
      damage = damage ? unionBounds(damage, changed) : changed;
    }
    if (next.op === "beginLayer") return;
    if (next.op === "save") stack.push(matrix);
    if (next.op === "restore") matrix = stack.pop()!;
    if (next.op === "transform") matrix = multiply(matrix, next.matrix);
  }
  return damage;
}
