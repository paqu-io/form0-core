/**
 * Where a room's label goes: inside the room, well away from its edges. The search finds the point
 * farthest from the edges (the pole of inaccessibility, by quadtree search as in Mapbox's polylabel);
 * of the points it measured at least 85% as far, the one nearest the room's centre of area wins, so
 * a rectangle gives its centre and an L-shaped room a point on an arm, never on a wall or outside
 * the room. Units are the caller's (metres or canvas pixels).
 */
const NEAR_BEST = 0.85;
// Candidates per axis besides the search's own cells, so the choice near the centre is not
// limited to where the search refined.
const GRID = 20;

function inside(point, vertices) {
  let result = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i];
    const b = vertices[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      result = !result;
  }
  return result;
}

function segmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/** Distance to the nearest edge: positive inside the room, negative outside. */
function signedDistance(point, vertices) {
  let nearest = Infinity;
  for (let i = 0; i < vertices.length; i++)
    nearest = Math.min(
      nearest,
      segmentDistance(point, vertices[i], vertices[(i + 1) % vertices.length])
    );
  return inside(point, vertices) ? nearest : -nearest;
}

const cell = (x, y, half, vertices) => {
  const distance = signedDistance({ x, y }, vertices);
  return { x, y, half, distance, potential: distance + half * Math.SQRT2 };
};

function centroidCell(vertices) {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i];
    const b = vertices[j];
    const f = a.x * b.y - b.x * a.y;
    x += (a.x + b.x) * f;
    y += (a.y + b.y) * f;
    area += f * 3;
  }
  return area
    ? cell(x / area, y / area, 0, vertices)
    : cell(vertices[0].x, vertices[0].y, 0, vertices);
}

/**
 * The label point, and `candidates()`: it and the other points measured, nearest the centre of area
 * first. Those are many, so they are measured only when asked for: a drag asks for the label point of
 * a new outline at every step, and mostly the centre is it. `precision`: when the search stops
 * (default 1% of the larger extent).
 */
function searchLabelPoint(vertices, precision) {
  const xs = vertices.map((point) => point.x);
  const ys = vertices.map((point) => point.y);
  const [minX, minY, maxX, maxY] = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ];
  const size = Math.min(maxX - minX, maxY - minY);
  if (!(size > 0)) {
    const point = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    return { point, candidates: () => [point], minX, minY, maxX, maxY };
  }
  const tolerance = precision ?? Math.max(maxX - minX, maxY - minY) / 100;
  const queue = [];
  for (let x = minX; x < maxX; x += size)
    for (let y = minY; y < maxY; y += size)
      queue.push(cell(x + size / 2, y + size / 2, size / 2, vertices));
  const centre = centroidCell(vertices);
  const middle = cell((minX + maxX) / 2, (minY + maxY) / 2, 0, vertices);
  let best = middle.distance > centre.distance ? middle : centre;
  const seen = [centre, middle, ...queue];
  while (queue.length) {
    let index = 0;
    for (let i = 1; i < queue.length; i++)
      if (queue[i].potential > queue[index].potential) index = i;
    const next = queue.splice(index, 1)[0];
    if (next.distance > best.distance) best = next;
    if (next.potential - best.distance <= tolerance) continue;
    const half = next.half / 2;
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const child = cell(next.x + dx * half, next.y + dy * half, half, vertices);
      queue.push(child);
      seen.push(child);
    }
  }
  const fromCentre = (entry) => Math.hypot(entry.x - centre.x, entry.y - centre.y);
  let measured = null;
  const measure = () => {
    for (let i = 0; i < GRID; i++)
      for (let j = 0; j < GRID; j++)
        seen.push(
          cell(
            minX + ((i + 0.5) * (maxX - minX)) / GRID,
            minY + ((j + 0.5) * (maxY - minY)) / GRID,
            0,
            vertices
          )
        );
    return seen.filter((entry) => entry.distance > 0).sort((a, b) => fromCentre(a) - fromCentre(b));
  };
  const candidates = () => (measured ??= measure());
  const good = (entry) => entry.distance > 0 && entry.distance >= best.distance * NEAR_BEST;
  const point = good(centre) ? centre : candidates().find(good) || best;
  return { point, candidates, minX, minY, maxX, maxY };
}

// The search's answers for the outlines drawn lately, and where a badge of a size went in each: a plan
// is drawn again at every step of a drag or a zoom with most of its rooms unchanged.
const FOUND = new Map();
const MOST_FOUND = 200;
const MOST_PLACED = 60;

function outlineOf(vertices) {
  let key = '';
  for (const { x, y } of vertices) key += `${x},${y};`;
  let found = FOUND.get(key);
  if (!found) {
    if (FOUND.size >= MOST_FOUND) FOUND.clear();
    found = { ...searchLabelPoint(vertices), vertices, placed: new Map() };
    FOUND.set(key, found);
  }
  return found;
}

// Badge sizes tried, largest first, until the badge fits inside the room.
const SCALES = [1, 0.85, 0.7, 0.55, 0.4];

// Exactly on one of the room's edges.
const onEdge = (point, vertices) =>
  vertices.some((a, i) => segmentDistance(point, a, vertices[(i + 1) % vertices.length]) === 0);

/** A rectangle centred at `point` lies inside the room: its corners inside, no room corner inside it. */
function badgeFits({ vertices, minX, minY, maxX, maxY }, point, width, height) {
  const [left, right, top, bottom] = [
    point.x - width / 2,
    point.x + width / 2,
    point.y - height / 2,
    point.y + height / 2,
  ];
  // Most that don't fit reach past the room's extent, which costs nothing to see.
  if (left < minX || right > maxX || top < minY || bottom > maxY) return false;
  const holds = (x, y) => inside({ x, y }, vertices) || onEdge({ x, y }, vertices);
  return (
    holds(left, top) &&
    holds(right, top) &&
    holds(right, bottom) &&
    holds(left, bottom) &&
    !vertices.some((v) => v.x > left && v.x < right && v.y > top && v.y < bottom)
  );
}

// Whether a badge fits at a point at a scale, a margin of 15% of its height keeping it off the walls.
const fitting = (outline, { width, height }) => {
  const [w, h] = [width + height * 0.3, height * 1.3];
  return (at, scale) => badgeFits(outline, at, w * scale, h * scale);
};

function placeBadge(outline, width, height) {
  const { point, candidates } = outline;
  const fitsAt = fitting(outline, { width, height });
  let index = SCALES.findIndex((scale) => fitsAt(point, scale));
  let chosen = point;
  // Too large there: the candidate nearest the centre where the badge can be largest.
  const larger = index === -1 ? SCALES : SCALES.slice(0, index);
  for (const [order, scale] of larger.entries()) {
    const candidate = candidates().find((at) => fitsAt(at, scale));
    if (!candidate) continue;
    [chosen, index] = [candidate, order];
    break;
  }
  return {
    x: chosen.x,
    y: chosen.y,
    scale: index === -1 ? SCALES.at(-1) : SCALES[index],
    fits: index !== -1,
  };
}

function placeInOutline(outline, { width = 0, height = 0 } = {}) {
  const key = `${width}|${height}`;
  let placement = outline.placed.get(key);
  if (!placement) {
    if (outline.placed.size >= MOST_PLACED) outline.placed.clear();
    placement = placeBadge(outline, width, height);
    outline.placed.set(key, placement);
  }
  return { ...placement };
}

/**
 * Where a room's label badge goes and how large it can be.
 *
 * @param {Array<{x: number, y: number}>} vertices The room's outline.
 * @param {{width?: number, height?: number}} [badge] The badge's size at full scale, in the
 *   outline's units; without it the scale is 1.
 * @returns {{x: number, y: number, scale: number, fits: boolean} | null} The badge's centre, and
 *   the largest of 1, 0.85, 0.7, 0.55 and 0.4 at which it fits inside the room with a small
 *   margin (0.4 when none does, and `fits` false).
 */
export function buildingPlanLabelPlacement(vertices, badge) {
  if (!Array.isArray(vertices) || vertices.length < 3) return null;
  return placeInOutline(outlineOf(vertices), badge);
}

/**
 * Other places for a badge in a room, where its own is taken: `points()`, nearest the room's centre
 * first, and whether it fits at one at a scale. The points are measured once an outline.
 * @param {Array<{x: number, y: number}>} vertices The room's outline.
 * @param {{width: number, height: number}} badge The badge's size at full scale.
 */
export function buildingPlanLabelPlaces(vertices, badge) {
  const outline = outlineOf(vertices);
  return { points: outline.candidates, fitsAt: fitting(outline, badge) };
}

/** The smallest a room's name shrinks before it is cut instead (3b hand test, 2026-12-11). */
export const LEAST_UNCUT = 0.7;

/**
 * A room's name as the canvas shows it (3b, decided 2026-12-11): in full, shrunk as far as 0.7;
 * below that cut with "…" to the longest start that fits at 0.7 or larger. Only when not even one
 * letter fits at 0.7 does it shrink further, in full, or cut to one letter at 0.4.
 *
 * @param {Array<{x: number, y: number}>} vertices The room's outline.
 * @param {string} text The room's name.
 * @param {(text: string) => {width: number, height: number}} badgeOf A badge's size at full
 *   scale for a text, in the outline's units.
 * @returns {{text: string, x: number, y: number, scale: number, fits: boolean} | null}
 */
export function buildingPlanFittedLabel(vertices, text, badgeOf) {
  if (!Array.isArray(vertices) || vertices.length < 3) return null;
  const outline = outlineOf(vertices);
  const place = (value) => ({ ...placeInOutline(outline, badgeOf(value)), text: value });
  const large = (placement) => placement.fits && placement.scale >= LEAST_UNCUT;
  const full = place(text);
  if (large(full)) return full;
  const letters = [...text];
  const cut = (count) => `${letters.slice(0, count).join('').trimEnd()}…`;
  let best = null;
  // The longest start that fits at 0.7 or larger, by halving.
  for (let low = 1, high = letters.length - 1; low <= high; ) {
    const middle = Math.floor((low + high) / 2);
    const tried = place(cut(middle));
    if (large(tried)) [best, low] = [tried, middle + 1];
    else high = middle - 1;
  }
  return best || (full.fits ? full : place(cut(1)));
}
