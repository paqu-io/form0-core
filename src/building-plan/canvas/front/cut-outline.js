/**
 * The outline of a box with parts of it cut out, as an SVG path of closed rings (`M`, `L`, `Z`): what
 * is left of a sill band where doors and windows reach into it (2026-12-29). A part cut out of its
 * middle is a ring the other way round, so a fill leaves it open. Empty when nothing is left. In px.
 */

/** @typedef {{ x: number, y: number, w: number, h: number }} Box */

/** The values between two ends, both included, in order, once each. */
const stations = (values, from, to) =>
  [...new Set([from, ...values.filter((value) => value > from && value < to), to])].sort(
    (a, b) => a - b
  );

/**
 * @param {Box} box
 * @param {Box[]} holes the parts cut out; they may reach past the box
 * @returns {string}
 */
export function cutOutline({ x, y, w, h }, holes) {
  const xs = stations(
    holes.flatMap((hole) => [hole.x, hole.x + hole.w]),
    x,
    x + w
  );
  const ys = stations(
    holes.flatMap((hole) => [hole.y, hole.y + hole.h]),
    y,
    y + h
  );
  // Whether the cell between two stations each way is left.
  const left = (i, j) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const [cx, cy] = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    return !holes.some(
      (hole) => cx > hole.x && cx < hole.x + hole.w && cy > hole.y && cy < hole.y + hole.h
    );
  };
  // Each cell's edges on the outside of what is left, what is left on their right.
  const next = new Map();
  const edge = (from, to) => next.set(from.join(), [...(next.get(from.join()) || []), to]);
  for (let j = 0; j < ys.length - 1; j += 1)
    for (let i = 0; i < xs.length - 1; i += 1) {
      if (!left(i, j)) continue;
      if (!left(i, j - 1)) edge([i, j], [i + 1, j]);
      if (!left(i + 1, j)) edge([i + 1, j], [i + 1, j + 1]);
      if (!left(i, j + 1)) edge([i + 1, j + 1], [i, j + 1]);
      if (!left(i - 1, j)) edge([i, j + 1], [i, j]);
    }
  const rings = [];
  for (const start of [...next.keys()])
    while (next.get(start)?.length) {
      const ring = [];
      let at = start.split(',').map(Number);
      do {
        ring.push(at);
        at = next.get(at.join()).shift();
      } while (at.join() !== start);
      rings.push(ring);
    }
  // Only the corners: a point its neighbours run straight past is left out.
  const corners = (ring) =>
    ring.filter((point, index) => {
      const [before, after] = [ring.at(index - 1), ring[(index + 1) % ring.length]];
      return [0, 1].every((axis) => before[axis] !== point[axis] || after[axis] !== point[axis]);
    });
  return rings
    .map(
      (ring) =>
        `${corners(ring)
          .map(([i, j], index) => `${index ? 'L' : 'M'}${xs[i]} ${ys[j]}`)
          .join(' ')} Z`
    )
    .join(' ');
}
