/**
 * The plan canvas while a plan question is open on it (G34, 2026-12-15): the question docks at the
 * bottom of the canvas (the frontend's card), the canvas draws what it names
 * (`draw/question-marks.js`), sets the selection aside, and only pans (a drag) and zooms (the
 * wheel); it pans so what the question names sits above the card, and goes back to where it was
 * once the question is answered; both moves ease (`view-motion.js`).
 */
import { drawQuestionMarks, questionPillBox } from './draw/question-marks.js';
import { coverView } from './covered.js';
import { boundsOf, frameView } from './frame-view.js';
import { firstShown, selectionTrail } from './selected.js';
import { moveView, restingView, stopViewMotion } from './view-motion.js';

/** Opens question mode: the view and the selection kept to go back to. */
export function openQuestion(canvas) {
  if (canvas.questionView) return;
  // Still going back after a question: the view to keep is where that move ends.
  const resting = restingView(canvas);
  stopViewMotion(canvas);
  canvas.questionView = {
    zoom: resting.zoom,
    pan: { ...resting.pan },
    trail: selectionTrail(canvas),
    covered: canvas.covered || 0,
  };
  canvas.selection = null;
  canvas.insertionMark = null;
  canvas.hoverState = null;
  canvas.setCursor('grab');
  canvas.render();
}

/** Closes question mode: the view as it was, the selection back, or what held it if it is gone. */
export function closeQuestion(canvas) {
  const kept = canvas.questionView;
  if (!kept) return;
  canvas.questionView = null;
  canvas.questionPan = null;
  if (!canvas.selection) canvas.selection = firstShown(canvas, kept.trail);
  canvas.notifyZoomChange();
  canvas.updateCursor();
  canvas.render();
  moveView(canvas, { zoom: kept.zoom, pan: kept.pan });
  // Covered since, by a sheet that is back up: what matters in sight above it.
  const covered = canvas.covered || 0;
  canvas.covered = kept.covered;
  coverView(canvas, covered);
}

/** The marks' extent on screen at `zoom`, their names included, or null. */
function marksBounds(canvas, zoom) {
  const marks = canvas.question?.marks || [];
  if (!marks.length || !canvas.ctx) return null;
  const pixel = 1 / zoom;
  const points = marks.flatMap((mark) => {
    const box = mark.label ? questionPillBox(canvas.ctx, mark, pixel) : null;
    return [
      ...mark.polygons.flat(),
      ...(box
        ? [
            { x: box.x, y: box.y },
            { x: box.x + box.width, y: box.y + box.height },
          ]
        : []),
    ];
  });
  return boundsOf(points.map((point) => ({ x: point.x * zoom, y: point.y * zoom })));
}

/**
 * Pans so what the question names sits above the card (`inset`: the card's height and its gap,
 * in screen pixels), the least it can; zooms out only when it doesn't fit there.
 */
export function frameQuestion(canvas, inset) {
  // From where a move already under way ends (framing again as the card settles).
  if (canvas.questionView) frameView(canvas, (zoom) => marksBounds(canvas, zoom), inset);
}

/**
 * The pointer while a question is open: a drag pans, nothing else. Returns true when it took it.
 * @param {object} canvas
 * @param {'down' | 'move' | 'up'} phase
 * @param {{ pointerId: number, button: number, x: number, y: number }} pointer `x` and `y` in
 *   screen pixels, from the same corner throughout a drag; `button` for a press, as a mouse's
 */
export function questionPointer(canvas, phase, pointer) {
  if (phase === 'down') {
    if (!canvas.questionView || canvas.questionPan) return Boolean(canvas.questionView);
    if (pointer.button !== 0 && pointer.button !== 1) return true;
    canvas.questionPan = {
      pointerId: pointer.pointerId,
      start: { x: pointer.x, y: pointer.y },
      offset: { ...canvas.panOffset },
    };
    canvas.holdPointer(pointer.pointerId);
    canvas.setCursor('grabbing');
    return true;
  }
  const pan = canvas.questionPan;
  if (phase === 'move') {
    if (!pan) return Boolean(canvas.questionView);
    if (pointer.pointerId !== pan.pointerId) return true;
    canvas.panOffset = {
      x: pan.offset.x + pointer.x - pan.start.x,
      y: pan.offset.y + pointer.y - pan.start.y,
    };
    canvas.render();
    return true;
  }
  if (!pan) return Boolean(canvas.questionView);
  if (pointer.pointerId !== pan.pointerId) return true;
  canvas.questionPan = null;
  canvas.releasePointer(pointer.pointerId);
  if (canvas.questionView) canvas.setCursor('grab');
  else canvas.updateCursor();
  return true;
}

/** Draws the open question's marks, over the plan. */
export function drawQuestion(canvas) {
  drawQuestionMarks(canvas.ctx, canvas.question?.marks, {
    theme: canvas.planTheme,
    pixel: canvas.px(1),
  });
}
