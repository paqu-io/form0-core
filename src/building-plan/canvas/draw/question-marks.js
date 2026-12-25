/**
 * What an open plan question names, drawn over the plan (G34, 2026-12-15): each element core
 * names (`controller.getSnapshot().question.marks`, in canvas units) by its outline, kept by the
 * edit in the accent over a light accent fill, removed in a dashed error outline over a light
 * error fill where it was; each with its name as the question writes it, in a pill of the same
 * colour standing off the outline's edge along `tag.normal`.
 */

const FONT_SIZE = 12;
const PILL_HEIGHT = 20;
const PILL_PADDING = 8;
// The pill's gap from the outline's edge, in screen pixels.
const PILL_GAP = 6;

const font = (pixel) => `600 ${FONT_SIZE * pixel}px Inter, system-ui, sans-serif`;

function outline(ctx, polygons) {
  ctx.beginPath();
  for (const polygon of polygons) {
    polygon.forEach((point, index) =>
      index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)
    );
    ctx.closePath();
  }
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

/**
 * A mark's pill: its box, centred off `tag.at` along `tag.normal` so it clears the edge.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ label: string, tag: { at: { x: number, y: number }, normal: { x: number, y: number } } }}
 *   mark
 * @param {number} pixel one screen pixel in canvas units
 */
export function questionPillBox(ctx, mark, pixel) {
  ctx.save();
  ctx.font = font(pixel);
  const width = ctx.measureText(mark.label).width + PILL_PADDING * 2 * pixel;
  ctx.restore();
  const height = PILL_HEIGHT * pixel;
  const { at, normal } = mark.tag;
  const reach =
    PILL_GAP * pixel + (Math.abs(normal.x) * width) / 2 + (Math.abs(normal.y) * height) / 2;
  const centre = { x: at.x + normal.x * reach, y: at.y + normal.y * reach };
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height, centre };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ state: 'kept' | 'removed', label: string, polygons: Array<Array<{ x: number,
 *   y: number }>>, tag: object }>} marks
 * @param {{ theme: Record<string, string>, pixel: number }} options
 */
export function drawQuestionMarks(ctx, marks, { theme, pixel }) {
  if (!marks?.length) return;
  for (const mark of marks) {
    const removed = mark.state === 'removed';
    ctx.save();
    outline(ctx, mark.polygons);
    ctx.fillStyle = removed ? theme.removedFill : theme.keptFill;
    ctx.fill();
    ctx.lineWidth = 2 * pixel;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = removed ? theme.error : theme.accent;
    ctx.setLineDash(removed ? [6 * pixel, 4 * pixel] : []);
    ctx.stroke();
    ctx.restore();
  }
  for (const mark of marks) {
    if (!mark.label) continue;
    const box = questionPillBox(ctx, mark, pixel);
    ctx.save();
    roundedRect(ctx, box.x, box.y, box.width, box.height, box.height / 2);
    ctx.fillStyle = mark.state === 'removed' ? theme.error : theme.accent;
    ctx.fill();
    ctx.font = font(pixel);
    ctx.fillStyle = theme.handle;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark.label, box.centre.x, box.centre.y + 0.5 * pixel);
    ctx.restore();
  }
}
