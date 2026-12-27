import { formatLength } from './draw/dimensions.js';
import { drawLengthEnds, onLengthArrow, onLengthSquare } from './draw/length-ends.js';
import { LengthEdit } from './length-edit.js';
import {
  canTypeLengths,
  lengthBaseline,
  lengthLineEnds,
  lengthPixel,
  nextTypeablePill,
  slopeSiblingAt,
  typeablePillAt,
} from './length-pills.js';
import { formatAngle } from './slope-lengths.js';

/**
 * Typing a length on the plan canvas (step 4, 4a): a click on a pill you can type opens its edit
 * (`length-edit.js`), the field over the pill types into it (the frontend's, told through
 * `canvas.tell('lengthField', …)`: null once it ends), the canvas draws its ends and keeps the
 * status line. Enter applies, Esc cancels, Tab applies and opens the next length (T12); a press
 * elsewhere applies too (4a hand test: a refused value is dropped); the moving end's arrow swaps
 * the ends. Typing previews when it pauses. A diagonal's run, rise and angle (D11,
 * `slope-lengths.js`) are pills like the rest: the field is tagged with which. The canvas holds
 * `lengthPills` (what it drew, `drawLengths`) and `lengthEdit`.
 */

/**
 * How long typing pauses before the plan previews it (4a hand test, 2026-11-30): "0.85" typed
 * at speed doesn't move the door to 0 and 0.8 on the way. Enter, Tab or a click don't wait.
 */
export const LENGTH_PREVIEW_DELAY = 250;

const gap = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);

/**
 * What a pill shows, and how: a length's (or a diagonal's run's or rise's, D11) in metres from its
 * line or value, an angle's in degrees.
 * @returns {{ value: number, text: string }}
 */
export function pillValue(dimension, { gridSize, presentation }) {
  const value = dimension.value ?? gap(dimension.from, dimension.to) / gridSize;
  const text =
    dimension.measure === 'angle'
      ? formatAngle(value, presentation)
      : formatLength(value, presentation);
  return { value, text };
}

/**
 * What the pointer is over, for `hoverAt`: while a length is typed, its moving end's arrow when
 * it can be swapped (a pointer cursor); else a pill you can type (a text cursor); or null.
 */
export function lengthHover(canvas, point) {
  if (canvas.lengthEdit) {
    const marks = lengthEditMarks(canvas);
    if (marks?.swappable && onLengthArrow(marks, point, lengthPixel(canvas)))
      return { type: 'length-end', key: 'length-end' };
    const sibling = slopeSiblingAt(
      canvas.lengthPills,
      point,
      lengthPixel(canvas),
      canvas.lengthEdit.key
    );
    return sibling ? { type: 'length', key: `length:${sibling.dimension.key}` } : null;
  }
  if (!canTypeLengths(canvas)) return null;
  const pill = typeablePillAt(canvas.lengthPills, point, lengthPixel(canvas));
  return pill ? { type: 'length', key: `length:${pill.dimension.key}` } : null;
}

/**
 * A press on the canvas: on the moving end's arrow, swaps the ends; on the field's pill or the
 * kept end's square, nothing; elsewhere while a length is typed, applies it (and nothing else
 * happens; on another length's pill, that one opens); on a pill you can type, opens it. True when
 * the press is taken.
 */
export function lengthPress(canvas, point) {
  const edit = canvas.lengthEdit;
  if (edit) {
    const marks = lengthEditMarks(canvas);
    if (marks?.swappable && onLengthArrow(marks, point, lengthPixel(canvas))) {
      swapLengthEnd(canvas);
      return true;
    }
    // Its own pill and its kept end's square are the edit's: nothing changes.
    if (marks && onLengthSquare(marks, point, lengthPixel(canvas))) return true;
    const pill = typeablePillAt(canvas.lengthPills, point, lengthPixel(canvas));
    if (pill?.dimension.key === edit.key) return true;
    // Anywhere else applies what was typed (another length's pill opens next).
    commitLengthEdit(canvas, pill?.dimension.key ?? null);
    return true;
  }
  if (!canTypeLengths(canvas)) return false;
  const pill = typeablePillAt(canvas.lengthPills, point, lengthPixel(canvas));
  if (!pill) return false;
  startLengthEdit(canvas, pill);
  return true;
}

/** Opens the edit of a pill's length, its text selected in the field. */
export function startLengthEdit(canvas, pill) {
  const { dimension } = pill;
  const { value, text } = pillValue(dimension, canvas);
  canvas.lengthEdit = new LengthEdit({
    controller: canvas.controller,
    presentation: canvas.presentation,
    roomId: canvas.lengthPillsRoomId,
    dimension,
    text,
    metres: value,
  });
  canvas.lengthEditAnchor = pill.centre;
  // What the lengths show now: those a typed value changes are marked (4e-0).
  canvas.lengthBaseline = lengthBaseline(canvas.lengthPills, canvas.gridSize);
  canvas.clickFocus = null;
  canvas.setHoverState(null);
  showLengthHint(canvas);
  canvas.render();
  reportLengthEdit(canvas);
}

/** What was typed in the field: shown at once, previewed when typing pauses. */
export function typeLength(canvas, text) {
  const edit = canvas.lengthEdit;
  if (!edit) return;
  edit.text = String(text ?? '');
  clearTimeout(canvas.lengthPreviewTimer);
  canvas.lengthPreviewTimer = setTimeout(() => previewTyped(canvas), LENGTH_PREVIEW_DELAY);
  reportLengthEdit(canvas);
}

// The plan follows what was typed (T9); also before what was typed is applied.
function previewTyped(canvas) {
  clearTimeout(canvas.lengthPreviewTimer);
  canvas.lengthPreviewTimer = null;
  const edit = canvas.lengthEdit;
  if (!edit) return;
  edit.type(edit.text);
  showLengthHint(canvas);
  canvas.render();
  reportLengthEdit(canvas);
}

/**
 * Enter (step 0) or Tab (1, or -1 with Shift): applies what was typed; the edit ends, and with
 * Tab the next length opens once the plan shows the change. Refused or not a length: it stays.
 */
export async function applyLengthEdit(canvas, step = 0) {
  const edit = canvas.lengthEdit;
  if (!edit) return;
  previewTyped(canvas);
  const done = await edit.apply();
  if (canvas.lengthEdit !== edit) return;
  if (!done) {
    showLengthHint(canvas);
    reportLengthEdit(canvas);
    return;
  }
  endLengthEdit(canvas);
  if (step) openAfter(canvas, edit, { step });
}

/**
 * A press elsewhere (on the canvas, or outside the plan): applies what was typed, as the form's
 * fields keep a value when you leave them; a value that is refused or isn't a length is dropped.
 * `nextKey`: a length's pill that was pressed, opened once the plan shows the change.
 */
export async function commitLengthEdit(canvas, nextKey = null) {
  const edit = canvas.lengthEdit;
  if (!edit) return;
  previewTyped(canvas);
  const done = edit.status === 'ready' && (await edit.apply());
  if (canvas.lengthEdit !== edit) return;
  if (done) endLengthEdit(canvas);
  else cancelLengthEdit(canvas);
  if (nextKey) openAfter(canvas, done ? edit : null, { target: nextKey });
}

export function cancelLengthEdit(canvas) {
  const edit = canvas.lengthEdit;
  if (!edit) return;
  clearTimeout(canvas.lengthPreviewTimer);
  canvas.lengthPreviewTimer = null;
  edit.cancel();
  endLengthEdit(canvas);
}

// The next length to open (Tab's `step` from the applied one, or a pressed pill's key), once the
// pills show the applied value (`afterLengthsDrawn`).
function openAfter(canvas, applied, { step = 0, target = null }) {
  canvas.pendingLengthStep = {
    key: applied?.key ?? null,
    metres: applied?.value ?? null,
    step,
    target,
    renders: 0,
  };
  canvas.render();
}

/** The moving end's arrow clicked: the other end moves instead, when it can. */
export function swapLengthEnd(canvas) {
  if (!canvas.lengthEdit?.swap()) return;
  showLengthHint(canvas);
  canvas.render();
  reportLengthEdit(canvas);
}

/**
 * After the lengths are drawn: the edited length's ends, the field kept over its pill (it follows
 * zoom and pan), and the length Tab asked for opened once the pills show the applied value.
 */
export function afterLengthsDrawn(canvas) {
  const marks = lengthEditMarks(canvas);
  if (marks)
    drawLengthEnds(canvas.ctx, marks, { theme: canvas.planTheme, pixel: lengthPixel(canvas) });
  if (canvas.lengthEdit) reportLengthEdit(canvas);
  const pending = canvas.pendingLengthStep;
  if (!pending || canvas.lengthEdit) return;
  const applied = (canvas.lengthPills || []).find((pill) => pill.dimension.key === pending.key);
  const shown = applied && pillValue(applied.dimension, canvas).value;
  // The plan may draw once more before it shows the change; a few renders at most.
  if (applied && pending.metres != null && Math.abs(shown - pending.metres) > 1e-6) {
    pending.renders += 1;
    if (pending.renders < 4) return;
  }
  canvas.pendingLengthStep = null;
  const next = pending.target
    ? (canvas.lengthPills || []).find((pill) => pill.dimension.key === pending.target)
    : nextTypeablePill(canvas.lengthPills, pending.key, pending.step);
  if (next?.dimension.ends) startLengthEdit(canvas, next);
}

/** Where the edited length's ends are drawn, or null (no edit, or its length not drawn). */
export function lengthEditMarks(canvas) {
  const edit = canvas.lengthEdit;
  if (!edit) return null;
  const pill = (canvas.lengthPills || []).find((entry) => entry.dimension.key === edit.key);
  if (!pill) return null;
  const ends = lengthLineEnds(pill.dimension, lengthPixel(canvas));
  const keptFrom = edit.keep === 'from';
  return {
    kept: keptFrom ? ends.from : ends.to,
    moving: keptFrom ? ends.to : ends.from,
    swappable: edit.canSwap,
    hot: canvas.hoverState?.type === 'length-end',
  };
}

function endLengthEdit(canvas) {
  canvas.lengthEdit = null;
  canvas.lengthEditAnchor = null;
  canvas.lengthBaseline = null;
  if (String(canvas.hintOverride || '').startsWith('plan.status.length')) {
    canvas.hintOverride = null;
    canvas.hintParams = null;
  }
  canvas.updateStatusLine();
  canvas.render();
  reportLengthEdit(canvas);
}

// The status line while a length is typed: how, or what a length looks like.
function showLengthHint(canvas) {
  const edit = canvas.lengthEdit;
  if (!edit) return;
  const invalid = edit.status === 'invalid';
  canvas.hintOverride = invalid
    ? edit.measure === 'angle'
      ? 'plan.status.angleInvalid'
      : 'plan.status.lengthInvalid'
    : edit.canSwap
      ? 'plan.status.lengthTypingSwap'
      : 'plan.status.lengthTyping';
  canvas.hintParams = invalid ? { example: edit.example } : null;
  canvas.updateStatusLine();
}

// Tells the field what to show and where (screen pixels from the canvas's top left), when that
// changed.
function reportLengthEdit(canvas) {
  const edit = canvas.lengthEdit;
  const at = edit && canvas.lengthEditAnchor && canvas.worldToScreen(canvas.lengthEditAnchor);
  const detail = edit
    ? {
        key: edit.key,
        text: edit.text,
        status: edit.status,
        // Feet and inches need ' and ": a phone's full keyboard, not its number pad.
        imperial: canvas.presentation?.measurementSystem === 'imperial' && edit.measure !== 'angle',
        // A diagonal's length, run, rise or angle (D11): the field is tagged with which.
        ...(edit.measure !== 'length' ||
        (canvas.lengthPills || []).some((pill) => pill.dimension?.group === edit.key)
          ? { measure: edit.measure }
          : {}),
        x: Math.round(at.x * 10) / 10,
        y: Math.round(at.y * 10) / 10,
      }
    : null;
  const signature = JSON.stringify(detail);
  if (signature === canvas.lengthEditReported) return;
  canvas.lengthEditReported = signature;
  canvas.tell('lengthField', detail);
}
