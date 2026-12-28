/**
 * The small map in Front drawn on a 2D context (`front-map.js` lays it out): the room in plan, the
 * wall shown in the accent colour and where it is seen from; and which wall a press on it means.
 */
import { pointToSegmentDistance } from '../view/shapes.js';
import { tracePath } from './front-draw.js';
import { FRONT_MAP, frontMapLayout } from './front-map.js';

const RADIUS = 8;
const EYE = 3.5;
const RING = 3.2;
// How far from a wall of the map a press may be, in px: the map is small.
const REACH = 24;

function card(ctx, { width, height }) {
  ctx.beginPath();
  ctx.moveTo(RADIUS, 0);
  ctx.arcTo(width, 0, width, height, RADIUS);
  ctx.arcTo(width, height, 0, height, RADIUS);
  ctx.arcTo(0, height, 0, 0, RADIUS);
  ctx.arcTo(0, 0, width, 0, RADIUS);
  ctx.closePath();
}

function drawSegments(ctx, segments, color, width) {
  if (!segments.length) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const { x1, y1, x2, y2 } of segments) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

function disc(ctx, { x, y }, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

/**
 * @param {CanvasRenderingContext2D} ctx in px, its origin the card's top left
 * @param {object} map the front view's (`view.map`)
 * @param {Readonly<Record<string, string>>} theme
 */
export function drawFrontMap(ctx, map, theme) {
  const m = frontMapLayout(map);
  const fillPath = (d, color, alpha = 1) => {
    if (!d) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    tracePath(ctx, d);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  card(ctx, FRONT_MAP);
  ctx.fillStyle = theme.room;
  ctx.fill();
  ctx.strokeStyle = theme.cross;
  ctx.lineWidth = 1;
  ctx.stroke();
  fillPath(m.sideCone, theme.accent, 0.07);
  if (m.cone) {
    fillPath(m.cone, theme.accent, 0.16);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = theme.accent;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  fillPath(m.walls, theme.wallFaint);
  drawSegments(ctx, m.lines, theme.wallHalf, 1.5);
  ctx.lineCap = 'round';
  drawSegments(ctx, m.others, theme.labelMuted, 2);
  drawSegments(ctx, m.shown, theme.accent, 3.5);
  disc(ctx, m.eye, EYE);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  disc(ctx, m.zero, RING);
  ctx.fillStyle = theme.room;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.accent;
  ctx.stroke();
  ctx.restore();
}

/**
 * The wall row a press on the map means: the nearest.
 * @param {object} map the front view's
 * @param {{ x: number, y: number }} point in px from the card's top left
 * @returns {{ faceId: string | null } | null} null off the card; its `faceId` null off its walls
 */
export function frontMapAt(map, point) {
  const { width, height } = FRONT_MAP;
  if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return null;
  const [nearest] = frontMapLayout(map)
    .rows.map(({ faceId, segments }) => ({
      faceId,
      gap: Math.min(
        ...segments.map(({ x1, y1, x2, y2 }) =>
          pointToSegmentDistance(point, { x: x1, y: y1 }, { x: x2, y: y2 })
        )
      ),
    }))
    .filter(({ gap }) => gap <= REACH)
    .sort((a, b) => a.gap - b.gap);
  return { faceId: nearest?.faceId || null };
}
