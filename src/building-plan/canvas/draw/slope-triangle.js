import { PILL_HEIGHT } from './dimension-layout.js';
import { drawPill, formatLength, pillWidth, typedOnPill } from './dimensions.js';
import { arcRadius, formatAngle, slopePillSpots } from '../slope-lengths.js';

/**
 * A diagonal's run, rise and angle on the plan canvas while its length or one of them is open
 * (D11, mockup A1; decided 2026-12-21 after the hand test): the dashed right triangle under it,
 * the square of its right angle, the angle's arc, and a pill on each value, upright, its border
 * dashed (a length's is solid). The value being typed: its leg (or arc) solid and in the accent,
 * no pill (its field stands there). Sizes are screen pixels (`pixel` is one in canvas units), as
 * `dimensions.js` draws lengths.
 */

const LEG_DASH = [5, 4];
const LEG = 1;
const LEG_TYPED = 2;
const SQUARE = 8;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {NonNullable<ReturnType<typeof import('../slope-lengths.js').slopeLengths>>} slope
 * @param {{ theme: Readonly<Record<string, string>>, pixel: number, presentation: object,
 *   hot: string | null, editing: string | null, typed?: string | null, changing: (dimension: object) => boolean,
 *   avoid?: Array<object> }} style `hot`: the key under the pointer (`length:<key>`);
 *   `editing`: the key being typed; `typed`: what is typed for it, where its field stands elsewhere
 *   (as in `drawDimensions`); `avoid`: the pills drawn already, its own kept clear
 *   of them
 * @returns {Array<{ centre: object, angle: number, width: number, height: number,
 *   dimension: object }>} the pills, for `lengthPills`
 */
export function drawSlopeTriangle(ctx, slope, style) {
  const { theme, pixel, presentation, hot, editing, changing, avoid = [] } = style;
  const texts = Object.fromEntries(
    slope.dimensions.map((dimension) => [
      dimension.measure,
      dimension.measure === 'angle'
        ? formatAngle(dimension.value, presentation)
        : formatLength(dimension.value, presentation),
    ])
  );
  const typed = slope.dimensions.find(
    (dimension) => dimension.key && dimension.key === editing
  )?.measure;
  const written = typed && typeof style.typed === 'string' ? style.typed : null;
  if (written !== null) texts[typed] = typedOnPill(written);
  const widths = Object.fromEntries(
    Object.entries(texts).map(([measure, text]) => [measure, pillWidth(ctx, text)])
  );
  const accent = (measure) =>
    typed === measure ||
    changing(slope.dimensions.find((dimension) => dimension.measure === measure));

  ctx.save();
  ctx.lineCap = 'round';
  const stroke = (measure, path) => {
    ctx.beginPath();
    path();
    ctx.strokeStyle = accent(measure) ? theme.accent : theme.labelMuted;
    ctx.lineWidth = (typed === measure ? LEG_TYPED : LEG) * pixel;
    ctx.setLineDash(typed === measure ? [] : LEG_DASH.map((step) => step * pixel));
    ctx.stroke();
  };
  const segment =
    ([p, q]) =>
    () => {
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    };
  stroke('run', segment(slope.run));
  stroke('rise', segment(slope.rise));
  // The angle's arc, from the run leg to the line, about the run leg's end on the line.
  const centre = slope.arc;
  const radius = arcRadius(slope, pixel);
  const way = (to) => Math.atan2(to.y - centre.y, to.x - centre.x);
  const [legAngle, lineAngle] = [way(slope.corner), way(slope.rise[1])];
  const turn = Math.atan2(Math.sin(lineAngle - legAngle), Math.cos(lineAngle - legAngle));
  stroke('angle', () => ctx.arc(centre.x, centre.y, radius, legAngle, lineAngle, turn < 0));
  // The right angle's square.
  const toward = ([p, q], from) => {
    const size = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const sign = from === p ? 1 : -1;
    return {
      x: (sign * (q.x - p.x) * SQUARE * pixel) / size,
      y: (sign * (q.y - p.y) * SQUARE * pixel) / size,
    };
  };
  const [back, up] = [toward(slope.run, slope.corner), toward(slope.rise, slope.corner)];
  const c = slope.corner;
  ctx.beginPath();
  ctx.moveTo(c.x + back.x, c.y + back.y);
  ctx.lineTo(c.x + back.x + up.x, c.y + back.y + up.y);
  ctx.lineTo(c.x + up.x, c.y + up.y);
  ctx.setLineDash([]);
  ctx.lineWidth = LEG * pixel;
  ctx.strokeStyle = theme.labelMuted;
  ctx.stroke();
  ctx.restore();

  const spots = slopePillSpots(slope, { pixel, widths, avoid });
  return slope.dimensions.map((dimension) => {
    const { measure } = dimension;
    const line = {
      text: texts[measure],
      angle: 0,
      width: widths[measure],
      changing: accent(measure) && typed !== measure,
      hot: Boolean(dimension.key) && hot === `length:${dimension.key}`,
      editing: typed === measure,
      typed: typed === measure ? written : null,
      dashed: true,
    };
    drawPill(ctx, line, spots[measure], { theme, pixel });
    return {
      centre: spots[measure],
      angle: 0,
      width: widths[measure],
      height: PILL_HEIGHT,
      dimension,
    };
  });
}
