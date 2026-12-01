import { columnFits, slideColumn } from './column-fit.js';

/**
 * A column's corner dragged to resize it (step 4, 4f, T7, C2 and C3; 2026-12-01), the corner
 * across it kept. Canvas units; a column square to the page. Per axis, the dragged corner goes:
 *
 * 1. onto a line it comes near (the room's faces, its walls' far faces, free walls' sides, other
 *    columns' sides, the jambs: `column-targets.js`), when the column runs beside that line;
 * 2. else onto the step of size (whole centimetres, or inches in imperial): the size is stepped,
 *    not the coordinate, so the width and depth the pills show are whole.
 *
 * The column never turns over: the dragged corner stays at least a step from the kept one, on its
 * side. The first place where the column fits wins (`column-fit.js`: inside its room and its own
 * walls, clear of other columns and openings); when none does, the corner stops where the column
 * would leave or overlap, sliding on from where it last fitted, as a dragged column does.
 * `free` (Alt, or snapping off): the step only. `held` (Shift, 4f-2): one axis's coordinate as it
 * is, neither pulled nor stepped, so that side keeps its size exactly.
 */

/** One centimetre in metres: the step of size when nothing pulls the corner. */
const STEP_M = 0.01;

const straight = (a, b, axis) => Math.abs(a[axis] - b[axis]) <= 1e-9;

/**
 * @param {{ x: number, y: number }} point where the pointer puts the dragged corner
 * @param {{
 *   kept: { x: number, y: number },
 *   away: { x: 1 | -1, y: 1 | -1 },
 *   from?: { x: number, y: number } | null,
 *   targets: import('./column-targets.js').ColumnTargets,
 *   gridSize: number,
 *   tolerance: (key: string) => number,
 *   free?: boolean,
 *   stepM?: number,
 *   held?: { x?: number, y?: number },
 * }} options `kept`: the corner that stays; `away`: which way the dragged corner lies from it on
 *   each axis; `from`: where the dragged corner last fitted; `held`: the coordinate one axis keeps
 * @returns {{ corner: { x: number, y: number }, fits: boolean, keys: string[] }}
 */
export function snapColumnCorner(
  point,
  { kept, away, from = null, targets, gridSize, tolerance, free = false, stepM = STEP_M, held = {} }
) {
  const step = stepM * gridSize;
  // On its side of the kept corner, a step from it at least.
  const bound = (axis, value) =>
    away[axis] > 0 ? Math.max(value, kept[axis] + step) : Math.min(value, kept[axis] - step);
  const fits = (corner) =>
    columnFits(
      { x: (kept.x + corner.x) / 2, y: (kept.y + corner.y) / 2 },
      { x: Math.abs(corner.x - kept.x) / 2, y: Math.abs(corner.y - kept.y) / 2 },
      targets,
      gridSize
    );
  // Where the corner may go on `axis` near `at`, best first: a line it is near, then the step.
  const options = (axis, at) => {
    if (held[axis] != null) return [{ rank: 0, value: held[axis], error: 0, key: null }];
    const other = axis === 'x' ? 'y' : 'x';
    const [low, high] = [Math.min(kept[other], at[other]), Math.max(kept[other], at[other])];
    const list = [];
    if (!free)
      targets.lines.forEach(([a, b], index) => {
        const key = `corner:${axis}:${index}`;
        if (!straight(a, b, axis)) return;
        const overlap =
          Math.min(Math.max(a[other], b[other]), high) -
          Math.max(Math.min(a[other], b[other]), low);
        const error = Math.abs(a[axis] - at[axis]);
        if (
          overlap >= -tolerance(key) &&
          error <= tolerance(key) &&
          bound(axis, a[axis]) === a[axis]
        )
          list.push({ rank: 1, value: a[axis], error, key });
      });
    const size = Math.abs(at[axis] - kept[axis]) / step;
    for (const count of new Set([Math.round(size), Math.floor(size), Math.ceil(size)])) {
      if (count < 1) continue;
      const value = kept[axis] + away[axis] * count * step;
      list.push({ rank: 2, value, error: Math.abs(value - at[axis]), key: null });
    }
    return list.sort((p, q) => p.rank - q.rank || p.error - q.error);
  };
  const pick = (at) => {
    const xs = options('x', at);
    const ys = options('y', at);
    const pairs = xs
      .flatMap((x) => ys.map((y) => ({ x, y, rank: x.rank + y.rank, error: x.error + y.error })))
      .sort((p, q) => p.rank - q.rank || p.error - q.error);
    for (const { x, y } of pairs) {
      const corner = { x: x.value, y: y.value };
      if (fits(corner)) return { corner, keys: [x.key, y.key].filter(Boolean) };
    }
    return null;
  };
  const keep = (corner) => ({ x: held.x ?? corner.x, y: held.y ?? corner.y });
  const target = keep({ x: bound('x', point.x), y: bound('y', point.y) });
  const found = pick(target);
  if (found) return { ...found, fits: true };
  const last = from && keep(from);
  const start = last && fits(last) ? slideColumn(last, target, fits) : null;
  if (!start) return { corner: from || target, fits: false, keys: [] };
  return { ...(pick(start) || { corner: start, keys: [] }), fits: true };
}
