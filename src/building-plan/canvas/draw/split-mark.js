/**
 * Where a wall is about to be split (2026-12-27): a cut right across the wall, its handle on the
 * room's face, and the two pieces told apart: the one whose length is typed in the accent, the
 * other faint, a 0 in the room at the end it is measured from. A small ring on the face alone didn't
 * say where the wall would be cut.
 */
import { bandAlong, tracePolygon } from './selection-band.js';

// How far the cut runs past the wall's faces, its width and the clear edge around it, in screen
// pixels.
const PAST_FACE = 9;
const CUT_WIDTH = 2.5;
const CUT_EDGE = 2;
const HANDLE_RADIUS = 6;
const FAINT = 0.28;
// The 0 stands this far from the wall's end, along it and off its face.
const ZERO = { along: 8, off: 11, size: 11 };

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ start: { x: number, y: number }, end: { x: number, y: number },
 *   point: { x: number, y: number } }} mark the wall's ends and where it is cut, on the room's face
 * @param {object} options
 * @param {'start' | 'end'} options.from the end the length is measured from
 * @param {number} options.thickness the wall's, canvas units
 * @param {boolean} [options.centred] the wall's ends are on its middle line, as a free wall's
 * @param {number} options.band how wide the pieces are marked, canvas units
 * @param {(point: { x: number, y: number }) => boolean} options.isInside whether a point is in the
 *   room
 * @param {{ theme: Readonly<Record<string, string>>, pixel: number }} options.style
 */
export function drawSplitMark(
  ctx,
  mark,
  { from, thickness, centred = false, band, isInside, style }
) {
  const { start, end, point } = mark;
  const { theme, pixel } = style;
  const [measured, other] = from === 'end' ? [end, start] : [start, end];
  // Out of the room, through the wall.
  const [strip] = bandAlong([start, end], 1, isInside);
  if (!strip) return;
  const out = { x: strip[3].x - strip[0].x, y: strip[3].y - strip[0].y };
  const across = (p, far) => ({ x: p.x + out.x * far, y: p.y + out.y * far });
  const [face, near] = centred ? [-thickness / 2, -band / 2] : [0, 0];
  ctx.save();
  ctx.fillStyle = theme.accent;
  for (const [piece, alpha] of [
    [measured, 1],
    [other, FAINT],
  ]) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    tracePolygon(ctx, [
      ...[across(piece, near), across(point, near)],
      ...[across(point, near + band), across(piece, near + band)],
    ]);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const past = PAST_FACE * pixel;
  const [inner, outer] = [across(point, face - past), across(point, face + thickness + past)];
  ctx.lineCap = 'round';
  for (const [width, color] of [
    [CUT_WIDTH + 2 * CUT_EDGE, theme.handle],
    [CUT_WIDTH, theme.accent],
  ]) {
    ctx.lineWidth = width * pixel;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(inner.x, inner.y);
    ctx.lineTo(outer.x, outer.y);
    ctx.stroke();
  }
  const to = { x: other.x - measured.x, y: other.y - measured.y };
  const pixels = (value, length) => (length ? (value * pixel) / length : 0);
  const by = pixels(ZERO.along, Math.hypot(to.x, to.y));
  const zero = across(measured, face - ZERO.off * pixel);
  ctx.fillStyle = theme.accent;
  ctx.font = `600 ${ZERO.size * pixel}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('0', zero.x + to.x * by, zero.y + to.y * by);
  ctx.beginPath();
  ctx.arc(point.x, point.y, HANDLE_RADIUS * pixel, 0, Math.PI * 2);
  ctx.fillStyle = theme.handle;
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2 * pixel;
  ctx.stroke();
  ctx.restore();
}
