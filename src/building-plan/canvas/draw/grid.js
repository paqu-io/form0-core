/**
 * The plan's grid, magicplan style: a cross on every metre at every zoom, with finer dots when
 * they are far enough apart on screen. Crosses fade, then disappear, when zoomed far out. In
 * imperial (4c, C6) a cross on every foot once they are far enough apart, else every 5 feet; dots
 * every inch, 6 inches or foot. Both are dashed lines, one a row or a column: thousands of small
 * shapes were most of what a phone drew of a large floor (2026-12-27).
 */

const FOOT_M = 0.3048;
// Cross steps, finest first: the first far enough apart is used, else the last.
const CROSS_STEPS_M = { si: [1], imperial: [FOOT_M, 5 * FOOT_M] };
// Dot steps, finest first; only those finer than the crosses.
const DOT_STEPS_M = { si: [0.1, 0.5], imperial: [FOOT_M / 12, FOOT_M / 2, FOOT_M] };
// Dots appear only when they are this far apart on screen.
const MIN_DOT_GAP_PX = 14;
const HIDE_CROSSES_BELOW_PX = 6;
const FULL_CROSSES_FROM_PX = 18;
const CROSS_ARM_PX = 3;
const DOT_SIZE_PX = 1.25;

/**
 * What the grid shows at a scale.
 * @param {number} pxPerMetre screen pixels per metre
 * @param {'si' | 'imperial'} [measurementSystem]
 * @returns {{ crossStep: number, dotStep: number | null, crossAlpha: number }} cross and dot
 *   spacing in metres (dots null: none), cross opacity (0: hidden)
 */
export function gridLevels(pxPerMetre, measurementSystem = 'si') {
  const system = measurementSystem === 'imperial' ? 'imperial' : 'si';
  const crossSteps = CROSS_STEPS_M[system];
  const crossStep =
    crossSteps.find((step) => step * pxPerMetre >= FULL_CROSSES_FROM_PX) ?? crossSteps.at(-1);
  const dotStep =
    DOT_STEPS_M[system].find(
      (step) => step < crossStep - 1e-9 && step * pxPerMetre >= MIN_DOT_GAP_PX
    ) ?? null;
  const crossGap = crossStep * pxPerMetre;
  const crossAlpha =
    crossGap < HIDE_CROSSES_BELOW_PX
      ? 0
      : Math.min(
          1,
          (crossGap - HIDE_CROSSES_BELOW_PX) / (FULL_CROSSES_FROM_PX - HIDE_CROSSES_BELOW_PX)
        );
  return { crossStep, dotStep, crossAlpha };
}

const onStep = (value, step) => Math.abs(value / step - Math.round(value / step)) < 1e-6;
// The indices of `step` from `min` to `max`, by index so the positions don't drift.
const indices = (min, max, step) => {
  const list = [];
  for (let i = Math.floor(min / step + 1e-9); i * step <= max + step * 1e-6; i += 1) list.push(i);
  return list;
};

/**
 * Draws the grid in canvas units (the context already carries zoom and pan).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ bounds: { minX: number, minY: number, maxX: number, maxY: number },
 *   metre: number, zoom: number, pixelRatio?: number, theme: { cross: string, dot: string },
 *   measurementSystem?: 'si' | 'imperial' }} options `metre` is canvas units per metre (the grid
 *   size); crosses are one screen (device) pixel wide
 */
export function drawGrid(ctx, { bounds, metre, zoom, pixelRatio = 1, theme, measurementSystem }) {
  if (!(metre > 0) || !(zoom > 0)) return;
  const pixel = 1 / zoom;
  const devicePixel = pixel / (pixelRatio > 0 ? pixelRatio : 1);
  const levels = gridLevels(metre * zoom, measurementSystem);
  const cross = levels.crossStep * metre;

  ctx.save();
  if (levels.dotStep) {
    const step = levels.dotStep * metre;
    drawDots(ctx, { bounds, step, cross: levels.crossAlpha > 0 ? cross : null, pixel, theme });
  }
  if (levels.crossAlpha > 0) {
    const arm = CROSS_ARM_PX * pixel;
    ctx.globalAlpha = levels.crossAlpha;
    ctx.strokeStyle = theme.cross;
    ctx.lineWidth = devicePixel;
    ctx.setLineDash([2 * arm, cross - 2 * arm]);
    const [columns, rows] = [
      indices(bounds.minX, bounds.maxX + cross, cross),
      indices(bounds.minY, bounds.maxY + cross, cross),
    ];
    const ends = (list) => [list[0] * cross - arm, list.at(-1) * cross + arm];
    const [[left, right], [top, bottom]] = [ends(columns), ends(rows)];
    ctx.beginPath();
    for (const row of rows) line(ctx, left, row * cross, right, row * cross);
    for (const column of columns) line(ctx, column * cross, top, column * cross, bottom);
    ctx.stroke();
  }
  ctx.restore();
}

function line(ctx, x0, y0, x1, y1) {
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
}

// The dots, but where a cross stands (`cross` null: no crosses).
function drawDots(ctx, { bounds, step, cross, pixel, theme }) {
  const size = DOT_SIZE_PX * pixel;
  const [columns, rows] = [
    indices(bounds.minX, bounds.maxX, step),
    indices(bounds.minY, bounds.maxY, step),
  ];
  if (!columns.length) return;
  const right = columns.at(-1) * step + size / 2;
  const isCrossRow = (row) => cross != null && onStep(row * step, cross);
  ctx.strokeStyle = theme.dot;
  ctx.lineWidth = size;
  ctx.setLineDash([size, step - size]);
  ctx.beginPath();
  for (const row of rows)
    if (!isCrossRow(row)) line(ctx, columns[0] * step - size / 2, row * step, right, row * step);
  ctx.stroke();
  if (cross == null) return;
  // From one cross to the next: the dots between them, then a gap over the cross.
  const between = Math.round(cross / step) - 1;
  const dash = Array.from({ length: between }, (_, index) => [
    size,
    (index === between - 1 ? 2 : 1) * step - size,
  ]);
  const left = Math.floor(bounds.minX / cross) * cross + step - size / 2;
  ctx.setLineDash(dash.flat());
  ctx.beginPath();
  for (const row of rows) if (isCrossRow(row)) line(ctx, left, row * step, right, row * step);
  ctx.stroke();
}
