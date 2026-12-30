import { SIDE_OFFSET } from './room-lengths.js';
import { SplitEdit } from './split-edit.js';
import { LENGTH_PREVIEW_DELAY } from './length-typing.js';
import { selectedId, shownEntry } from './selected.js';
import { toolDone } from './tool-done.js';

/**
 * Split, place then type (step 4, 4e, T8, SP1 to SP7). Pointing, the mark follows the pointer
 * (core's placement, on the step when nothing pulls it) with its two distances to the row's ends; a
 * click places it and opens the field on the distance from the row's 0 end (`split-edit.js`);
 * typing moves it, previewed when typing pauses; Tab measures from the other end; Enter splits; Esc
 * goes back to pointing; a click elsewhere places it there; a double-click splits at once. The
 * field is the lengths' (`field-typing.js`), told what to show as they tell it (`lengthEdit`).
 * Chosen with a wall selected, Split starts on that wall: its mark in the middle, the field open
 * (a phone's since 2026-12-26; the web's too, 2026-12-29).
 */

/** @typedef {{ x: number, y: number }} Point */

/**
 * Core's placement, its distance from the 0 end on the plan's step (the centimetre or the inch)
 * when nothing pulled it.
 * @param {object | null} placement `buildingPlanCutPlacement`'s
 * @param {{ lengthStep?: number }} canvas `lengthStep`: the snapshot's (metres)
 */
export function steppedPlacement(placement, { lengthStep }) {
  if (!placement || placement.snapped || !lengthStep) return placement;
  const steps = Math.round(placement.offset / lengthStep);
  const offset = Math.min(placement.length, Math.max(0, steps * lengthStep));
  const ratio = placement.length ? offset / placement.length : 0;
  const { start, end } = placement;
  const point = {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
  };
  return { ...placement, offset, point, guide: null };
}

/**
 * The mark's two distances to its row's ends (SP1), as a gesture's lengths, standing into the
 * room; the one being typed is the field's (no pill).
 * @param {object} canvas
 * @param {{ isInside: (point: Point) => boolean }} options whether a point is in the row's room
 * @returns {Array<object>} dimensions for `draw/dimensions.js`
 */
export function splitLengths(canvas, { isInside }) {
  const edit = canvas.splitEdit;
  const mark = edit ? { ...edit.target, point: edit.point } : canvas.cutDraft;
  if (canvas.mode !== 'split' || !mark?.start || !mark.point) return [];
  const { start, end, point, wallId } = mark;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (!length) return [];
  let normal = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length };
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const probe = (n) => ({ x: middle.x + n.x * canvas.px(4), y: middle.y + n.y * canvas.px(4) });
  if (!isInside(probe(normal)) && isInside(probe({ x: -normal.x, y: -normal.y })))
    normal = { x: -normal.x, y: -normal.y };
  normal = { x: normal.x + 0, y: normal.y + 0 };
  const key = (from) => `split:${wallId}:${from}`;
  return [
    { from: start, to: point, key: key('start') },
    { from: point, to: end, key: key('end') },
  ]
    .filter((d) => Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y) > 0)
    .map((d) => ({ ...d, normal, changing: true, offset: SIDE_OFFSET, ends: null }));
}

/**
 * A click on a wall (SP2, SP4): the mark placed there, the field open on its distance from the
 * 0 end, core's verdict at once (inside a door: red). A click on nothing goes back to pointing.
 * @param {object} canvas
 * @param {object | null} placement
 */
export function placeSplit(canvas, placement) {
  if (!placement) return cancelSplit(canvas);
  canvas.splitEdit?.cancel();
  clearTimeout(canvas.splitPreviewTimer);
  // Its name before it is split: the plan previewed calls the pieces W2.1 and W2.2.
  const wall = shownEntry(canvas, { collection: 'walls', id: placement.wallId });
  canvas.splitEdit = new SplitEdit({
    controller: canvas.controller,
    presentation: canvas.presentation,
    target: { ...placement, label: wall?.displayLabel || '' },
  }).preview();
  refresh(canvas);
}

/**
 * Where Split's mark starts on a wall, as a share of it: in the middle, or at the nearest side of
 * the doors and windows there, which a cut can't cross.
 */
function firstCut(view, { id, points: [start, end] }) {
  const along = { x: end.x - start.x, y: end.y - start.y };
  const squared = along.x ** 2 + along.y ** 2 || 1;
  const shareOf = ({ x, y }) => ((x - start.x) * along.x + (y - start.y) * along.y) / squared;
  const openings = [...view.doors, ...view.windows]
    .filter(({ wallId }) => wallId === id)
    .map((opening) => {
      const { startPoint, endPoint } = view.getOpeningGeometry(opening);
      return [shareOf(startPoint), shareOf(endPoint)].sort((a, b) => a - b);
    });
  const free = (share) => !openings.some(([from, to]) => share > from + 1e-9 && share < to - 1e-9);
  const places = openings.flat().filter((share) => share > 0 && share < 1 && free(share));
  places.sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5));
  return free(0.5) ? 0.5 : (places[0] ?? 0.5);
}

/** The wall Split starts on: the one selected, when it is straight and the canvas splits; or null. */
export function wallToSplit(canvas) {
  if (!canvas.cutAllowed()) return null;
  const wall = selectedId(canvas, 'walls') && shownEntry(canvas, canvas.selection);
  return wall && wall.points.length === 2 ? wall : null;
}

/** Split on a wall: its mark placed, the distance ready to type. */
export function startSplit(canvas, wall) {
  const [start, end] = wall.points;
  const length = Math.hypot(end.x - start.x, end.y - start.y) / canvas.gridSize;
  placeSplit(canvas, {
    wallId: wall.id,
    roomId: wall.roomId,
    start: { ...start },
    end: { ...end },
    offset: length * firstCut(canvas, wall),
    length,
  });
}

/** What was typed: shown at once, the mark moved when typing pauses. */
export function typeSplit(canvas, text) {
  const edit = canvas.splitEdit;
  if (!edit) return;
  edit.text = String(text ?? '');
  clearTimeout(canvas.splitPreviewTimer);
  canvas.splitPreviewTimer = setTimeout(() => previewTyped(canvas), LENGTH_PREVIEW_DELAY);
  report(canvas);
}

/** Tab (SP3): the distance measured from the other end, the mark where it is. */
export function swapSplit(canvas) {
  const edit = canvas.splitEdit;
  if (!edit) return;
  previewTyped(canvas, { draw: false });
  edit.swap();
  refresh(canvas);
}

/** Enter (SP4): splits at the mark; refused or not a length, the field stays. */
export async function applySplit(canvas) {
  const edit = canvas.splitEdit;
  if (!edit) return;
  previewTyped(canvas, { draw: false });
  const done = await edit.apply();
  if (canvas.splitEdit !== edit) return;
  if (!done) return refresh(canvas);
  endSplit(canvas);
  toolDone(canvas);
}

/** A double-click (SP5): splits at once where its clicks placed the mark. */
export function splitAtOnce(canvas) {
  return applySplit(canvas);
}

/** Esc, a press outside the plan, another tool: back to pointing, nothing split. */
export function cancelSplit(canvas) {
  const edit = canvas.splitEdit;
  clearTimeout(canvas.splitPreviewTimer);
  canvas.splitPreviewTimer = null;
  edit?.cancel();
  endSplit(canvas);
}

/**
 * After the canvas drew the lengths: the field stands where the typed distance's pill would.
 * @param {object} canvas
 * @param {Array<{ centre: Point }>} pills as `drawDimensions` placed them
 * @param {Array<{ key?: string | null }>} dimensions the lengths drawn
 */
export function afterSplitDrawn(canvas, pills, dimensions) {
  const edit = canvas.splitEdit;
  if (!edit) return;
  const index = dimensions.findIndex((dimension) => dimension.key === edit.key);
  if (index >= 0) canvas.splitAnchor = pills[index].centre;
  report(canvas);
}

function previewTyped(canvas, { draw = true } = {}) {
  const pending = canvas.splitPreviewTimer;
  clearTimeout(pending);
  canvas.splitPreviewTimer = null;
  const edit = canvas.splitEdit;
  if (!edit || (pending == null && !draw)) return;
  edit.type(edit.text);
  if (draw) refresh(canvas);
}

// The mark the canvas draws, the status line and the plan, after a change.
function refresh(canvas) {
  const edit = canvas.splitEdit;
  if (edit) {
    canvas.cutTarget = edit.target;
    canvas.cutDraft = { ...edit.target, point: edit.point, guide: null };
    canvas.hintOverride =
      edit.status === 'invalid' ? 'plan.status.lengthInvalid' : 'plan.status.splitTyping';
    canvas.hintParams = edit.status === 'invalid' ? { example: edit.example } : null;
  }
  canvas.updateStatusLine();
  canvas.render();
  report(canvas);
}

function endSplit(canvas) {
  canvas.splitEdit = null;
  canvas.splitAnchor = null;
  canvas.cutDraft = canvas.cutTarget = null;
  if (String(canvas.hintOverride || '').startsWith('plan.status.split')) {
    canvas.hintOverride = null;
    canvas.hintParams = null;
  }
  if (canvas.hintOverride === 'plan.status.lengthInvalid' && !canvas.lengthEdit) {
    canvas.hintOverride = null;
    canvas.hintParams = null;
  }
  canvas.updateStatusLine();
  canvas.render();
  report(canvas);
}

// Tells the field what to show and where, when that changed (as a typed length's).
function report(canvas) {
  const edit = canvas.splitEdit;
  const at = edit && canvas.splitAnchor && canvas.worldToScreen(canvas.splitAnchor);
  const detail = at
    ? {
        key: edit.key,
        text: edit.text,
        status: edit.status,
        imperial: canvas.presentation?.measurementSystem === 'imperial',
        x: Math.round(at.x * 10) / 10,
        y: Math.round(at.y * 10) / 10,
      }
    : null;
  const signature = JSON.stringify(detail);
  if (signature === canvas.lengthEditReported) return;
  canvas.lengthEditReported = signature;
  canvas.tell('lengthField', detail);
}
