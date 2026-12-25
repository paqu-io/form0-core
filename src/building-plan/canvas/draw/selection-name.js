/**
 * Where the name of a selected wall or opening goes (after the V1 hand test, 2026-11-19): beside
 * the middle of its line, on the room's side, clear of the line and of a wall's thickness. Names
 * of walls and openings are otherwise not shown; a selected one is named so it can be told apart.
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} end
 * @param {{
 *   size: { width: number, height: number },
 *   clearance: number,
 *   isInside: (point: { x: number, y: number }) => boolean,
 * }} options `size`: the name's box; `clearance`: from the line to the name's box (canvas units,
 *   half a wall's thickness and a gap for an opening on the wall's axis); `isInside`: whether a
 *   point is in the room
 * @returns {{ x: number, y: number }} the name's centre
 */
export function nameBeside(start, end, { size, clearance, isInside }) {
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (!(length > 0)) return { x: middle.x, y: middle.y - clearance - size.height / 2 };
  let normal = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length };
  const probe = (direction) => ({
    x: middle.x + direction.x * (clearance + 1),
    y: middle.y + direction.y * (clearance + 1),
  });
  if (!isInside(probe(normal)) && isInside(probe({ x: -normal.x, y: -normal.y })))
    normal = { x: -normal.x, y: -normal.y };
  // Clear of the line along the normal, whatever the name's box is turned to.
  const reach =
    clearance + (Math.abs(normal.x) * size.width) / 2 + (Math.abs(normal.y) * size.height) / 2;
  return { x: middle.x + normal.x * reach, y: middle.y + normal.y * reach };
}

/**
 * A beam's name (3a, asked at the 3a-1 hand test: it stood its depth above the beam's centre,
 * whatever its direction): beside the beam as `nameBeside` places a selected wall's, on the side
 * its length shows while it is drawn (above a level or slanted beam, left of a plumb one), the
 * other side when that is outside its room.
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} end
 * @param {Parameters<typeof nameBeside>[2]} options
 * @returns {{ x: number, y: number }} the name's centre
 */
export function nameAboveLine(start, end, options) {
  // `nameBeside` tries the left of start→end first: up for a line running right to left.
  const up = end.x < start.x || (end.x === start.x && end.y > start.y);
  return up ? nameBeside(start, end, options) : nameBeside(end, start, options);
}

/**
 * A selected free wall's or beam's name on the side its own lengths stand (4d-3, F4: away from the
 * nearer face across, with its clearance alone on the other), past them by `clearance`; the other
 * side when that one is outside its room.
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} end
 * @param {{ x: number, y: number }} side the lengths' normal
 * @param {Parameters<typeof nameBeside>[2]} options
 * @returns {{ x: number, y: number }} the name's centre
 */
export function nameToward(start, end, side, options) {
  // `nameBeside` tries the left of start→end first.
  const first = -(end.y - start.y) * side.x + (end.x - start.x) * side.y;
  return first >= 0 ? nameBeside(start, end, options) : nameBeside(end, start, options);
}
