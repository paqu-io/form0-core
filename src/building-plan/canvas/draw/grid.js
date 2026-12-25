/**
 * The plan's grid, magicplan style: a cross on every metre at every zoom, with finer dots when
 * they are far enough apart on screen. Crosses fade, then disappear, when zoomed far out. In
 * imperial (4c, C6) a cross on every foot once they are far enough apart, else every 5 feet; dots
 * every inch, 6 inches or foot.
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
    const size = DOT_SIZE_PX * pixel;
    ctx.fillStyle = theme.dot;
    const rows = indices(bounds.minY, bounds.maxY, step);
    for (const i of indices(bounds.minX, bounds.maxX, step)) {
      const x = i * step;
      const onCrossColumn = levels.crossAlpha > 0 && onStep(x, cross);
      for (const j of rows) {
        const y = j * step;
        if (onCrossColumn && onStep(y, cross)) continue;
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }
  }
  if (levels.crossAlpha > 0) {
    const arm = CROSS_ARM_PX * pixel;
    ctx.globalAlpha = levels.crossAlpha;
    ctx.strokeStyle = theme.cross;
    ctx.lineWidth = devicePixel;
    ctx.beginPath();
    const rows = indices(bounds.minY, bounds.maxY + cross, cross);
    for (const i of indices(bounds.minX, bounds.maxX + cross, cross)) {
      const x = i * cross;
      for (const j of rows) {
        const y = j * cross;
        ctx.moveTo(x - arm, y);
        ctx.lineTo(x + arm, y);
        ctx.moveTo(x, y - arm);
        ctx.lineTo(x, y + arm);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}
