/**
 * The names over the 3D view, on the plan's own canvas: the rooms', in the middle of their floors,
 * the walls and columns of unknown height, and the entry's own element in the accent. Of two rooms'
 * names one over the other, the nearer room's is drawn.
 */
import { buildingPlan3dCamera } from '../../view-3d/camera.js';
import { roundedRect } from '../draw/rounded-rect.js';
import { drawPlanLabel } from '../draw/symbols.js';
import { planText } from '../plan-text.js';

const FONT = '600 13px Inter, system-ui, sans-serif';
const HALO = 4;
const NAME_HEIGHT = 14;
const TAG = { height: 21, side: 7, radius: 6, above: 17 };

function drawTag(ctx, text, { x, y }, { theme, own }) {
  const { height, side, radius } = TAG;
  ctx.save();
  ctx.font = FONT;
  const width = ctx.measureText(text).width + side * 2;
  const [left, top] = [x - width / 2, y - height / 2];
  roundedRect(ctx, left, top, width, height, radius);
  ctx.fillStyle = theme.room;
  ctx.fill();
  ctx.strokeStyle = own ? theme.accent : theme.cross;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = own ? theme.accent : theme.symbol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** The rooms' names that don't lie over a nearer room's. */
function roomNames(ctx, spots) {
  ctx.save();
  ctx.font = FONT;
  const taken = [];
  const free = [...spots]
    .sort((a, b) => a.away - b.away)
    .filter(({ label, at }) => {
      const half = ctx.measureText(label.text).width / 2;
      const clear = taken.every(
        (other) =>
          Math.abs(other.at.x - at.x) >= other.half + half ||
          Math.abs(other.at.y - at.y) >= NAME_HEIGHT
      );
      if (clear) taken.push({ at, half });
      return clear;
    });
  ctx.restore();
  return free;
}

/**
 * @param {CanvasRenderingContext2D} ctx in screen pixels
 * @param {Array<{ kind: string, text: string, at: number[] }>} labels core's
 * @param {{ camera: object, box: { width: number, top: number, height: number } }} place
 * @param {object} theme the plan's
 */
export function draw3dNames(ctx, labels, { camera, box }, theme) {
  const eye = buildingPlan3dCamera.eye(camera);
  const spots = labels.flatMap((label) => {
    const spot = buildingPlan3dCamera.projected(camera, label.at, box.width, box.height);
    if (!spot) return [];
    const away = Math.hypot(...label.at.map((value, axis) => value - eye[axis]));
    return [{ label, away, at: { x: spot.x, y: spot.y + box.top } }];
  });
  const isRoom = ({ label }) => label.kind === 'room';
  const style = { font: FONT, color: theme.labelMuted, halo: theme.room, haloWidth: HALO };
  for (const { label, at } of roomNames(ctx, spots.filter(isRoom)))
    drawPlanLabel(ctx, label.text, at, style);
  // The tags over the rooms' names.
  for (const { label, at } of spots.filter((spot) => !isRoom(spot))) {
    const own = label.kind === 'subject';
    const text = own ? label.text : planText('plan.view3d.heightUnknown', { name: label.text });
    drawTag(ctx, text, { x: at.x, y: at.y - TAG.above }, { theme, own });
  }
}
