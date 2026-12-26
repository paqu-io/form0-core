/**
 * Door swing, control (a) (chosen 2026-12-17): two buttons on one selected door, ⇄ flipping its
 * hinge side and ⇅ the side it opens to (Alt+Shift+H, Alt+Shift+F). ⇄ stands at the door's middle
 * on the side without the leaf, ⇅ just past the drawn door's end on the wall line, as in the
 * mockup; both a fixed size at any zoom. Windows (2026-12-17): the same on one selected window,
 * while windows' swings show (`canvas.windowSwing`, off by default); a double casement hinges at
 * both jambs, so its ⇄ shows disabled (`hingeDisabled`). The canvas tells the frontend where
 * (`canvas.tell('openingFlips', …)`, null when they go), when that changed; core flips (`flipDoor`,
 * `flipWindow`: stored terms, the same from either room).
 */

/** Screen pixels from the wall's face (⇄) or the opening's end (⇅) to a button's centre. */
const GAP = 26;

const round = (value) => Math.round(value * 10) / 10 || 0;

/**
 * Whether this canvas flips doors and windows now: it edits them (a room's canvas, not view-only
 * or read only), the Select tool is on and nothing is being dragged.
 * @param {object} canvas the plan canvas
 */
export function canFlipOpenings(canvas) {
  const controller = canvas?.controller;
  return Boolean(
    typeof controller?.flipDoor === 'function' &&
      controller.canEdit?.() &&
      controller.toolbarState?.canMove &&
      !canvas.readOnly &&
      canvas.mode === 'select' &&
      !canvas.openingDragState?.moved
  );
}

/** The selected door or window, with its kind, when its buttons show. */
function flippable(canvas) {
  if (!canFlipOpenings(canvas)) return null;
  const [kind, list, id] = canvas.selectedDoorId
    ? ['door', canvas.doors, canvas.selectedDoorId]
    : ['window', canvas.windows, canvas.selectedWindowId];
  if (!id) return null;
  // A window's only while windows' swings show (`FormRenderer`'s `buildingPlanWindowSwing`).
  if (kind === 'window' && (canvas.windowSwing !== true || !canvas.controller.flipWindow))
    return null;
  const opening = (list || []).find((entry) => entry.id === id);
  return opening?.swing && !opening.isDimmed ? { kind, opening } : null;
}

/**
 * Where the selected opening's buttons stand, in screen pixels from the canvas's top left, and
 * the wall's angle on screen (degrees, never upside down); null when they don't show.
 * `hingeDisabled`: a double casement, whose ⇄ shows but does nothing.
 * @param {object} canvas the plan canvas
 * @returns {{ id: string, kind: 'door' | 'window', hingeDisabled: boolean,
 *   hinge: {x:number,y:number}, swing: {x:number,y:number}, angle: number } | null}
 */
export function openingFlipPlaces(canvas) {
  const found = flippable(canvas);
  const geometry = found && canvas.getOpeningGeometry(found.opening);
  if (!geometry?.segmentLength) return null;
  const { opening, kind } = found;
  const { centerPoint, endPoint, unit, perpendicular } = geometry;
  const out = GAP / (canvas.zoomLevel || 1);
  // As the opening is drawn: its wall's band, half each side of the axis.
  const half =
    opening.physical?.thickness > 0 ? (opening.physical.thickness * canvas.gridSize) / 2 : 0;
  const away = -opening.swing.side * (half + out);
  const screen = (point) => {
    const at = canvas.worldToScreen(point);
    return { x: round(at.x), y: round(at.y) };
  };
  let angle = (Math.atan2(unit.y, unit.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  return {
    id: opening.id,
    kind,
    hingeDisabled: !opening.swing.hinge,
    hinge: screen({
      x: centerPoint.x + perpendicular.x * away,
      y: centerPoint.y + perpendicular.y * away,
    }),
    swing: screen({ x: endPoint.x + unit.x * out, y: endPoint.y + unit.y * out }),
    angle: round(angle),
  };
}

/**
 * Tells the frontend where the buttons stand (or that they went), when that changed; the canvas
 * calls it after each drawing.
 * @param {object} canvas the plan canvas
 */
export function reportOpeningFlips(canvas) {
  const detail = openingFlipPlaces(canvas);
  const signature = JSON.stringify(detail);
  if (signature === canvas.openingFlipsReported) return;
  canvas.openingFlipsReported = signature;
  canvas.tell('openingFlips', detail);
}

/**
 * Flips the selected door's or window's hinge side (`hinge`) or the side it opens to (`swing`),
 * where its buttons show; null elsewhere, and for a double casement's hinge.
 * @param {object} canvas the plan canvas
 * @param {'hinge' | 'swing'} which
 */
export async function flipSelectedOpening(canvas, which) {
  const found = flippable(canvas);
  if (!found) return null;
  if (which === 'hinge' && !found.opening.swing.hinge) return null;
  const flip = found.kind === 'door' ? 'flipDoor' : 'flipWindow';
  return canvas.controller[flip](found.opening.id, which);
}
