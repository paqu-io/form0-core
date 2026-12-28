/**
 * Where each length's pill goes (step 2, S11): on its line's middle when it fits there, or beside
 * the middle on the line when another pill is there; past one end of its line, on the line
 * extended, when it doesn't fit (a spot inside the room first, then one past the chain's outer
 * end); stepped off the line with a short leader when both spots are taken, as far as it takes and
 * on the line's other side if need be. Pills keep clear of each other only, and only where nothing
 * is clear does one cover another, the least it can. Pure geometry: canvas units, sizes in screen
 * pixels (`pixel` is one screen pixel in canvas units).
 */

/** A pill's height, in screen pixels. */
export const PILL_HEIGHT = 18;
// A pill fits on its line with this much to spare.
const FIT_MARGIN = 8;
// How far past the line's end a pill starts.
const PAST_GAP = 6;
// How far beyond its line a stepped-out pill's middle stands: one step, then as many as needed.
const STEP_OUT = 22;
const STEPS_OUT = 4;
// Beside the middle a pill is tried every so many screen pixels along its line.
const STEP_ALONG = 6;
// Pills keep this far apart.
const CLEAR = 2;
// Lines that turn by less than this (sine) are in line.
const IN_LINE = 1e-3;

/** @typedef {{ x: number, y: number }} Point */
/**
 * @typedef {{ a: Point, b: Point, u: Point, n: Point, angle: number, width: number,
 *   changing?: boolean, faded?: boolean }} PillLine
 *   the length's line, standing off what it measures (`a` to `b`, `u` along it, `n` the way it
 *   stands off), the pill's angle and width in screen pixels; `changing` ones choose first, `faded`
 *   ones last
 */
/** @typedef {{ centre: Point, leader: [Point, Point] | null }} PillSpot */

const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
const gap = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);

/**
 * @param {PillLine[]} lines
 * @param {{ pixel: number, isInside?: ((point: Point) => boolean) | null }} options `isInside`:
 *   whether a point is inside the room the lengths are about (no room: every spot is)
 * @returns {PillSpot[]} one per line, in order
 */
export function layoutPills(lines, { pixel, isInside = null }) {
  const placed = [];
  const spots = new Array(lines.length).fill(null);
  const boxOf = (centre, line) => {
    const cos = Math.abs(Math.cos(line.angle));
    const sin = Math.abs(Math.sin(line.angle));
    const hx = ((cos * line.width) / 2 + (sin * PILL_HEIGHT) / 2) * pixel;
    const hy = ((sin * line.width) / 2 + (cos * PILL_HEIGHT) / 2) * pixel;
    return { x0: centre.x - hx, x1: centre.x + hx, y0: centre.y - hy, y1: centre.y + hy };
  };
  // How much of a pill there is over the pills placed, `CLEAR` around it counted in.
  const covered = (box) =>
    placed.reduce((sum, other) => {
      const wide = Math.min(other.x1, box.x1) - Math.max(other.x0, box.x0) + CLEAR * pixel;
      const high = Math.min(other.y1, box.y1) - Math.max(other.y0, box.y0) + CLEAR * pixel;
      return wide > 0 && high > 0 ? sum + wide * high : sum;
    }, 0);
  const clear = (box) => !covered(box);
  const place = (index, centre, leader = null) => {
    spots[index] = { centre, leader };
    placed.push(boxOf(centre, lines[index]));
  };
  // An end is the chain's inner end when another line in line with this one starts or ends there.
  const inner = (line, end) =>
    lines.some(
      (other) =>
        other !== line &&
        Math.abs(line.u.x * other.u.y - line.u.y * other.u.x) < IN_LINE &&
        (gap(other.a, end) < pixel / 2 || gap(other.b, end) < pixel / 2)
    );

  const middleOf = ({ a, b }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // On the line itself, from its middle outwards; none when the pill doesn't fit there.
  const along = (line) => {
    const spare = gap(line.a, line.b) / pixel - line.width - FIT_MARGIN;
    if (spare < 0) return [];
    const middle = middleOf(line);
    const steps = Math.floor(spare / 2 / STEP_ALONG);
    return Array.from({ length: 2 * steps + 1 }, (_, order) => {
      const step = Math.ceil(order / 2) * (order % 2 ? 1 : -1);
      return { centre: add(middle, line.u, step * STEP_ALONG * pixel), leader: null };
    });
  };
  const pastEnds = (line) => {
    const reach = (PAST_GAP + line.width / 2) * pixel;
    return [
      { end: line.b, centre: add(line.b, line.u, reach) },
      { end: line.a, centre: add(line.a, line.u, -reach) },
    ]
      .map((option, order) => ({
        ...option,
        order,
        inside: isInside ? isInside(option.centre) : true,
        outer: !inner(line, option.end),
        leader: [option.end, option.centre],
      }))
      .sort((p, q) => q.inside - p.inside || q.outer - p.outer || p.order - q.order);
  };
  const offLine = (line) => {
    const middle = middleOf(line);
    const at = (step, side) => ({
      centre: add(middle, line.n, side * step * STEP_OUT * pixel),
      leader: [middle, add(middle, line.n, side * (step * STEP_OUT - PILL_HEIGHT / 2) * pixel)],
    });
    const steps = Array.from({ length: STEPS_OUT }, (_, index) => index + 1);
    return [...steps.map((step) => at(step, 1)), ...steps.map((step) => at(step, -1))];
  };

  // What changes has its place first, what is faded last.
  const rank = ({ changing = false, faded = false }) => (changing ? 0 : faded ? 2 : 1);
  const order = lines.map((_, index) => index).sort((p, q) => rank(lines[p]) - rank(lines[q]));
  for (const index of order) {
    const line = lines[index];
    const spot = along(line).find(({ centre }) => clear(boxOf(centre, line)));
    if (spot) place(index, spot.centre);
  }
  for (const index of order) {
    if (spots[index]) continue;
    const line = lines[index];
    const options = [...pastEnds(line), ...offLine(line)].map((option) => ({
      ...option,
      covers: covered(boxOf(option.centre, line)),
    }));
    const spot =
      options.find(({ covers }) => !covers) ||
      options.reduce((best, option) => (option.covers < best.covers ? option : best));
    place(index, spot.centre, spot.leader);
  }
  return spots;
}
