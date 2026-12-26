import { beamPreview } from './beam-placement.js';
import { lineTarget } from './draw-targets.js';
import { DIMENSION_OFFSET } from './draw/dimensions.js';
import { LineDrawEdit } from './line-draw-edit.js';
import { RoomDrawEdit } from './room-draw-edit.js';
import { LENGTH_PREVIEW_DELAY } from './length-typing.js';

/**
 * Drawing by typing (step 4, 4g, T14, TD1 to TD9). A drag draws as before; a click places the first
 * corner (a room, 4g-1) or end (a free wall or room beam, 4g-2) instead, the draft following the
 * pointer and the field open on its first length (`room-draw-edit.js`, `line-draw-edit.js`),
 * following the pointer until typed. A typed length is held, the pointer still giving the
 * direction; Tab goes to a room's depth; Enter, or a second click, draws what is shown and selects
 * it (a room with no depth to draw yet: Enter goes to the depth); Esc goes back to pointing (a
 * second Esc leaves the tool); a press outside the plan drops it. The field is the lengths'
 * (`field-typing.js`), told what to show as they tell it (`lengthEdit`). The canvas holds
 * `drawEdit`.
 */

/** @typedef {{ x: number, y: number }} Point */

const TYPING_HINT = {
  width: 'plan.status.roomTypingWidth',
  depth: 'plan.status.roomTypingDepth',
  length: 'plan.status.lineTyping',
};

/**
 * A click with the room tool: the first corner placed, the field open on the width.
 * @param {object} canvas
 * @param {Point} corner the first corner, snapped
 * @param {Point} pointer where the far corner would be, snapped
 */
export function startRoomDraw(canvas, corner, pointer) {
  begin(
    canvas,
    new RoomDrawEdit({
      controller: canvas.controller,
      presentation: canvas.presentation,
      gridSize: canvas.gridSize,
      corner,
      pointer,
    })
  );
}

/**
 * A click with the Wall or Beam tool: the first end placed, the field open on its length.
 * @param {object} canvas
 * @param {{ kind: 'wall' | 'beam', roomId: string, start: Point, pointer: Point,
 *   width?: number, height?: number }} options the ends snapped; a beam's width and depth, metres
 */
export function startLineDraw(canvas, { kind, roomId, start, pointer, width, height }) {
  begin(
    canvas,
    new LineDrawEdit({
      kind,
      roomId,
      target: lineTarget(canvas, { kind, roomId, width, height }),
      presentation: canvas.presentation,
      gridSize: canvas.gridSize,
      start,
      pointer,
    })
  );
}

/**
 * A release where its press was (within 3 px on screen): a click, which starts drawing by typing
 * (TD2), not a drag.
 * @param {object} canvas the plan canvas, its `pressPoint`
 * @param {Point} point the release
 */
export function releasedAsClick(canvas, point) {
  const press = canvas.pressPoint;
  return Boolean(press) && Math.hypot(point.x - press.x, point.y - press.y) <= canvas.px(3);
}

/** The pointer moved (snapped, `drawPointer`): the draft follows as far as typing lets it. */
export function pointDraw(canvas, pointer) {
  const edit = canvas.drawEdit;
  if (!edit) return;
  edit.point(pointer);
  refresh(canvas);
}

/** A second click (TD2): draws what is shown, the pointer where it was clicked. */
export function finishDraw(canvas, pointer) {
  const edit = canvas.drawEdit;
  if (!edit) return undefined;
  previewTyped(canvas, { draw: false });
  edit.point(pointer);
  return applyDraw(canvas);
}

/** What was typed: shown at once (the length no longer follows the pointer), read on a pause. */
export function typeDraw(canvas, text) {
  const edit = canvas.drawEdit;
  if (!edit) return;
  edit.edit(text);
  clearTimeout(canvas.drawPreviewTimer);
  canvas.drawPreviewTimer = setTimeout(() => previewTyped(canvas), LENGTH_PREVIEW_DELAY);
  report(canvas);
}

/** Tab or Shift+Tab: a room's other length (not while what is typed isn't a length). */
export function swapDraw(canvas) {
  const edit = canvas.drawEdit;
  if (!edit) return;
  previewTyped(canvas, { draw: false });
  edit.swap();
  refresh(canvas);
}

/**
 * Enter (TD5): draws what is shown, one undo step, and selects it; a room's length that has
 * nothing to draw yet takes the field instead; refused or not a length, it stays.
 */
export async function applyDraw(canvas) {
  const edit = canvas.drawEdit;
  if (!edit) return;
  previewTyped(canvas, { draw: false });
  if (edit.kind === 'room' && edit.status === 'ready' && edit.missing) {
    if (edit.missing !== edit.axis) edit.swap(edit.missing);
    return refresh(canvas);
  }
  const created = await edit.apply();
  if (canvas.drawEdit !== edit) return;
  if (!created) return refresh(canvas);
  select(canvas, edit.kind, created);
  endDraw(canvas);
  canvas.updateCursor?.();
  canvas.updateButtonStates?.();
}

/** Esc, a press outside the plan, another tool: back to pointing, nothing drawn. */
export function cancelDraw(canvas) {
  canvas.drawEdit?.cancel();
  endDraw(canvas);
}

/**
 * After the canvas drew the lengths: the field stands where the typed length's pill would (at
 * the corner or first end while that length is still nothing, as a pill of no length would).
 * @param {object} canvas
 * @param {Array<{ centre: Point }>} pills as `drawDimensions` placed them
 * @param {Array<{ key?: string | null }>} dimensions the lengths drawn
 */
export function afterDrawDrawn(canvas, pills, dimensions) {
  const edit = canvas.drawEdit;
  if (!edit) return;
  const index = dimensions.findIndex((dimension) => dimension.key === edit.key);
  const origin = edit.kind === 'room' ? edit.corner : edit.start;
  const reach = canvas.px(DIMENSION_OFFSET);
  canvas.drawAnchor =
    index >= 0
      ? pills[index].centre
      : edit.axis === 'depth'
        ? { x: origin.x - reach, y: origin.y }
        : { x: origin.x, y: origin.y - reach };
  report(canvas);
}

function begin(canvas, edit) {
  canvas.drawEdit?.cancel();
  clearTimeout(canvas.drawPreviewTimer);
  canvas.drawEdit = edit;
  refresh(canvas);
}

// The created element selected, as its drag selects it.
function select(canvas, kind, created) {
  if (!created?.id) return;
  if (kind === 'room') canvas.selectedRoomId = created.id;
  else if (kind === 'wall') canvas.selectedWallId = created.id;
  else {
    canvas.selectedBeamId = created.id;
    canvas.selectedColumnId = canvas.selectedDoorId = canvas.selectedWindowId = null;
    canvas.selectedWallId = null;
  }
}

function previewTyped(canvas, { draw = true } = {}) {
  const pending = canvas.drawPreviewTimer;
  clearTimeout(pending);
  canvas.drawPreviewTimer = null;
  const edit = canvas.drawEdit;
  if (!edit || pending == null || !edit.typing) return;
  edit.type(edit.text);
  if (draw) refresh(canvas);
}

// The draft the canvas draws (as its drag's), the status line and the plan, after a change.
function refresh(canvas) {
  const edit = canvas.drawEdit;
  if (edit) {
    if (edit.kind === 'room') canvas.roomDraft = { start: { ...edit.corner }, current: edit.far };
    else if (edit.kind === 'wall')
      canvas.wallDraft = { roomId: edit.roomId, start: { ...edit.start }, end: edit.end };
    else
      canvas.beamDraft = {
        roomId: edit.roomId,
        start: { ...edit.start },
        current: edit.end,
        preview: beamPreview(canvas, edit.roomId, edit.start, edit.end),
      };
    const invalid = edit.status === 'invalid';
    canvas.hintOverride = invalid
      ? 'plan.status.lengthInvalid'
      : TYPING_HINT[edit.axis ?? 'length'];
    canvas.hintParams = invalid ? { example: edit.example } : null;
  }
  canvas.updateStatusLine();
  canvas.render();
  report(canvas);
}

function endDraw(canvas) {
  clearTimeout(canvas.drawPreviewTimer);
  canvas.drawPreviewTimer = null;
  canvas.drawEdit = null;
  canvas.drawAnchor = null;
  canvas.roomDraft = canvas.wallDraft = canvas.beamDraft = null;
  const hint = String(canvas.hintOverride || '');
  if (Object.values(TYPING_HINT).includes(hint) || hint === 'plan.status.lengthInvalid') {
    canvas.hintOverride = null;
    canvas.hintParams = null;
  }
  canvas.updateStatusLine();
  canvas.render();
  report(canvas);
}

// Tells the field what to show and where, when that changed (as a typed length's); `live`: it
// follows the pointer, its text kept selected.
function report(canvas) {
  const edit = canvas.drawEdit;
  const at = edit && canvas.drawAnchor && canvas.worldToScreen(canvas.drawAnchor);
  const detail = at
    ? {
        key: edit.key,
        text: edit.text,
        status: edit.status,
        live: edit.live,
        imperial: canvas.presentation?.measurementSystem === 'imperial',
        x: Math.round(at.x * 10) / 10,
        y: Math.round(at.y * 10) / 10,
      }
    : null;
  const signature = JSON.stringify(detail);
  if (signature === canvas.lengthEditReported) return;
  canvas.lengthEditReported = signature;
  canvas.tell('lengthEdit', detail);
}
