/**
 * A corner dragged sideways at the end of a slanted wall slides along that wall, so the wall stays
 * straight; held level it would leave the wall's line, by 12 % of the distance on a mild slant, and
 * the room beside would get a step. Level is still there: once the hand is clearly nearer to it.
 * Pure functions in canvas units; the interaction helper calls them.
 */

// Less slanted than this runs along x or y.
const STRAIGHT = 1e-3;
// A wall within about 53° of the way the corner goes can be followed.
const ALONG = 0.6;
// Pixels the hand must be nearer to level to leave the wall's line, and to stay off it.
const LEAVE_PX = 5;
const RETURN_PX = 3;
// How near its start (pixels) a corner lands on it, as the other pulls reach.
const REACH_PX = 8;

/**
 * The directions of the slanted walls that meet at a room's corner (none on a plan drawn square).
 * @param {Array<{x: number, y: number}>} vertices the room's
 * @param {{x: number, y: number}} at the corner
 * @returns {Array<{x: number, y: number}>} unit vectors, away from the corner
 */
export function slantsAt(vertices, at) {
  const index = vertices.findIndex((v) => Math.hypot(v.x - at.x, v.y - at.y) < STRAIGHT);
  if (index < 0) return [];
  return [vertices.at(index - 1), vertices[(index + 1) % vertices.length]].flatMap((vertex) => {
    const [dx, dy] = [vertex.x - at.x, vertex.y - at.y];
    const length = Math.hypot(dx, dy);
    if (!(Math.min(Math.abs(dx), Math.abs(dy)) > STRAIGHT * length)) return [];
    return [{ x: dx / length, y: dy / length }];
  });
}

/**
 * The slanted wall the hand follows instead of `axis`, or null.
 * @param {Array<{x: number, y: number}>} slants `slantsAt`
 * @param {{x: number, y: number}} moved the hand, from where the corner was
 * @param {'x' | 'y'} axis
 * @param {{ zoom: number, isFollowing: boolean }} options whether it followed one until now
 */
export function followedSlant(slants, moved, axis, { zoom, isFollowing }) {
  const offWall = (slant) => Math.abs(moved.x * slant.y - moved.y * slant.x);
  const [nearest] = slants
    .filter((slant) => Math.abs(slant[axis]) > ALONG)
    .sort((a, b) => offWall(a) - offWall(b));
  if (!nearest) return null;
  const offLevel = Math.abs(moved[axis === 'x' ? 'y' : 'x']);
  const nearer = (offWall(nearest) - offLevel) * zoom;
  return nearer <= (isFollowing ? LEAVE_PX : RETURN_PX) ? nearest : null;
}

/** The hand's place on the slanted wall's line, the distance along it on the step. */
export function onSlant(slant, origin, moved, step) {
  const along = moved.x * slant.x + moved.y * slant.y;
  const distance = step > 0 ? Math.round(along / step) * step : along;
  return { x: origin.x + slant.x * distance, y: origin.y + slant.y * distance };
}

/** Where that line is at `target` along `axis` (another corner's x or y). */
export function slantAt(slant, origin, target, axis) {
  const distance = (target - origin[axis]) / slant[axis];
  return { x: origin.x + slant.x * distance, y: origin.y + slant.y * distance };
}

/**
 * Whether a corner dragged along `axis` at the end of a slanted wall lands on `start`, where it
 * stood before its drags: the hand is near it. It comes before the other corners' pulls: a drag out
 * level leaves a bend a centimetre or two beside the start, which is nearer half the time.
 */
export const landsOnStart = (slants, start, hand, axis, zoom) =>
  Boolean(start) &&
  slants.some((slant) => Math.abs(slant[axis]) > ALONG) &&
  Math.hypot(start.x - hand.x, start.y - hand.y) * zoom <= REACH_PX;
