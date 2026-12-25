/**
 * The ends of the length being typed (step 4, T1; bolder after the 4a hand test, 2026-11-30):
 * the end that stays a filled square; the end that moves a solid arrowhead pointing away from the
 * kept end, nothing like the plan's white handles. Clicking the arrow keeps that end instead, when
 * the other end can move: the pointer on it shows a halo. Both outlined in the room's colour so
 * they read over lines. Sizes in screen pixels (`pixel` is one screen pixel in canvas units).
 */

const SQUARE = 5;
const ARROW_LENGTH = 14;
const ARROW_HALF_WIDTH = 7;
const OUTLINE = 1.5;
const HALO = 14;
// The arrow takes a press this far round its middle.
const ARROW_HIT = 12;

/** @typedef {{ x: number, y: number }} Point */
/**
 * @typedef {{ kept: Point, moving: Point, swappable: boolean, hot?: boolean }} Ends
 *   `swappable`: the arrow can be clicked (the kept end could move); `hot`: the pointer is on it
 */

// The arrow's tip, base and middle: from the moving end outwards, along the length.
function arrow({ kept, moving }, pixel) {
  const length = Math.hypot(moving.x - kept.x, moving.y - kept.y) || 1;
  const u = { x: (moving.x - kept.x) / length, y: (moving.y - kept.y) / length };
  const along = (by) => ({ x: moving.x + u.x * by * pixel, y: moving.y + u.y * by * pixel });
  const side = { x: -u.y * ARROW_HALF_WIDTH * pixel, y: u.x * ARROW_HALF_WIDTH * pixel };
  return { u, tip: along(ARROW_LENGTH), base: moving, middle: along(ARROW_LENGTH / 2), side };
}

/**
 * Whether a point is on the kept end's square (a press there keeps the edit as it is).
 * @param {Ends} ends
 * @param {Point} point canvas units
 * @param {number} pixel
 */
export function onLengthSquare({ kept }, point, pixel) {
  return Math.hypot(point.x - kept.x, point.y - kept.y) <= ARROW_HIT * pixel;
}

/**
 * Whether a point is on the moving end's arrow.
 * @param {Ends} ends
 * @param {Point} point canvas units
 * @param {number} pixel
 */
export function onLengthArrow(ends, point, pixel) {
  const { middle } = arrow(ends, pixel);
  return Math.hypot(point.x - middle.x, point.y - middle.y) <= ARROW_HIT * pixel;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Ends} ends
 * @param {{ theme: Readonly<Record<string, string>>, pixel: number }} style
 */
export function drawLengthEnds(ctx, ends, { theme, pixel }) {
  const { kept, swappable, hot = false } = ends;
  const { tip, base, middle, side } = arrow(ends, pixel);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = OUTLINE * pixel;
  ctx.strokeStyle = theme.room;
  ctx.fillStyle = theme.accent;
  // The kept end: a square (the same whether or not it could move; the hint says when it can).
  ctx.beginPath();
  ctx.rect(
    kept.x - SQUARE * pixel,
    kept.y - SQUARE * pixel,
    2 * SQUARE * pixel,
    2 * SQUARE * pixel
  );
  ctx.fill();
  ctx.stroke();
  // The moving end: a halo under the pointer, then the arrow.
  if (hot && swappable) {
    ctx.beginPath();
    ctx.arc(middle.x, middle.y, HALO * pixel, 0, Math.PI * 2);
    ctx.globalAlpha = 0.22;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.beginPath();
  ctx.moveTo(base.x + side.x, base.y + side.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(base.x - side.x, base.y - side.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
