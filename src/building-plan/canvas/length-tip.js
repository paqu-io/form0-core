import { canTypeLengths, lengthPixel, readOnlyPillAt } from './length-pills.js';
import { planText } from './plan-text.js';

/**
 * A read-only length's tooltip (4d-4, asked at its hand test, 2026-12-01): with the Select tool on
 * a canvas that types lengths, the pointer on the value of a length that can't be typed (drawn
 * without its pill) brings up the plan's tooltip saying so, as a pinned wall's badge does
 * (`canvas.tell('tooltip', { text, box })`, the value's box from the canvas's top left). One text
 * whatever the reason (a split point, pinned corners, a wall resting on walls at both ends, a bent
 * or split free wall, a wall beam's chain): a text per reason would need core to say why. The
 * canvas keeps `lengthTip`, the id of the length it shows the tip for.
 */

const tipId = (pill) => pill.dimension.id || `${pill.centre.x},${pill.centre.y}`;

/**
 * Shows the tooltip for the read-only value under `point` (canvas units), or hides it (none
 * there; `point` null: the pointer left, the tool changed). Raised only when that changes.
 * @param {object} canvas the plan canvas
 * @param {{ x: number, y: number } | null} point
 */
export function updateLengthTip(canvas, point) {
  const pill =
    point && canTypeLengths(canvas)
      ? readOnlyPillAt(canvas.lengthPills, point, lengthPixel(canvas))
      : null;
  const id = pill ? tipId(pill) : null;
  if (id === (canvas.lengthTip ?? null)) return;
  canvas.lengthTip = id;
  // A pinned wall's badge under the pointer has the tooltip now (`announcePinTip`).
  if (!pill && canvas.hoverState?.type === 'pin') return;
  announce(canvas, pill);
}

function announce(canvas, pill) {
  let detail = null;
  if (pill) {
    const at = canvas.worldToScreen(pill.centre);
    // The value's box on screen, turned with a vertical length.
    const cos = Math.abs(Math.cos(pill.angle || 0));
    const sin = Math.abs(Math.sin(pill.angle || 0));
    const width = Math.round(pill.width * cos + pill.height * sin);
    const height = Math.round(pill.width * sin + pill.height * cos);
    const left = at.x - width / 2;
    const top = at.y - height / 2;
    detail = {
      text: planText('plan.length.readOnly'),
      box: { left, top, right: left + width, bottom: top + height, width, height },
    };
  }
  canvas.tell('tooltip', detail);
}
