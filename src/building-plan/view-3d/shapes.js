import { add, multiply, polygonArea, subtract } from '../geometry.js';
import { triangles } from '../footprints.js';

/**
 * The 3D view's plain shapes: triangles and lines as flat lists of numbers, three a point, in
 * metres as [x, up, y]: the plan's x to the right, its y towards the viewer. Right-handed, as
 * Three.js and glTF take them; triangles run counter-clockwise seen from their outer side.
 */

/** @typedef {{ x: number, y: number }} Point */

const DASH = 0.12;
const DASH_STEP = 0.2;

export const lifted = (point, level) => [point.x, level, point.y];

/** A flat polygon at a level, seen from above (`down`: from below). */
export function plate(polygon, level, down = false) {
  return triangles(polygon).flatMap((triangle) => {
    // Clockwise on the plan (y down) is counter-clockwise from above once y points to the viewer.
    const faces = polygonArea(triangle) > 0 ? 'down' : 'up';
    const points = (faces === 'down') === down ? triangle : [...triangle].reverse();
    return points.flatMap((point) => lifted(point, level));
  });
}

export const flat = (polygons, level) => polygons.flatMap((polygon) => plate(polygon, level));

/** An upright rectangle on the line a to b, seen from its `normal`'s side. */
export function upright(a, b, bottom, top, normal) {
  const run = subtract(b, a);
  const [start, end] = run.y * normal.x - run.x * normal.y < 0 ? [a, b] : [b, a];
  const corners = [
    lifted(start, bottom),
    lifted(end, bottom),
    lifted(end, top),
    lifted(start, top),
  ];
  return [0, 1, 2, 0, 2, 3].flatMap((index) => corners[index]);
}

export const line = (a, bottom, b, top) => [...lifted(a, bottom), ...lifted(b, top)];

/** A level line in dashes: the drawn top of something of unknown height. */
export function dashedLine(a, b, level) {
  const run = subtract(b, a);
  const length = Math.hypot(run.x, run.y);
  const result = [];
  for (let from = 0; from < length; from += DASH_STEP) {
    const at = (along) => add(a, multiply(run, Math.min(along, length) / length));
    result.push(...line(at(from), level, at(from + DASH), level));
  }
  return result;
}

/** How dark a face is drawn, 0 to 1, by the way it looks on the plan: corners read without lights. */
export const shadeOf = (normal) => 0.5 - 0.5 * (normal.x * 0.55 + normal.y * 0.835);

/** An upright solid on a convex footprint: its sides, each with its shade, and its edges. */
export function prism(polygon, bottom, top) {
  const turn = Math.sign(polygonArea(polygon)) || 1;
  const sides = polygon.map((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    const run = subtract(b, a);
    const size = Math.hypot(run.x, run.y) || 1;
    const normal = { x: (run.y / size) * turn, y: (-run.x / size) * turn };
    return { a, b, normal, shade: shadeOf(normal), positions: upright(a, b, bottom, top, normal) };
  });
  return {
    sides,
    top: plate(polygon, top),
    bottom: plate(polygon, bottom, true),
    /** @param {{ open?: boolean }} [options] `open`: no known top, its top edges dashed */
    edges: ({ open = false } = {}) =>
      sides.flatMap(({ a, b }) => [
        ...line(a, bottom, b, bottom),
        ...line(a, bottom, a, top),
        ...(open ? dashedLine(a, b, top) : line(a, top, b, top)),
      ]),
  };
}

/** A convex footprint a little larger all round, so it never shares a surface with what it fills. */
export function grown(polygon, by) {
  const middle = multiply(
    polygon.reduce((sum, point) => add(sum, point), { x: 0, y: 0 }),
    1 / polygon.length
  );
  return polygon.map((point) => {
    const out = subtract(point, middle);
    return add(point, multiply(out, by / (Math.hypot(out.x, out.y) || 1)));
  });
}
