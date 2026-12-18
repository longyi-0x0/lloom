// Source-only information follows layout copies without entering the public model.
const references = new WeakMap();
const originalTypes = new WeakMap();
const trivia = new WeakMap();

function copyMetadata(from, to) {
  for (const map of [references, originalTypes, trivia]) {
    if (map.has(from)) map.set(to, map.get(from));
  }
  return to;
}

module.exports = { references, originalTypes, trivia, copyMetadata };
