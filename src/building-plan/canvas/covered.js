/**
 * The bottom of the plan canvas covered for a while by something of the frontend's: a sheet pulled
 * up over the plan, a phone's keyboard. The view glides so that what the user is busy with stays in
 * sight above it, and back once it is gone, unless they moved the view themselves in between.
 */
import { boundsOf, focusView, frameView, inSight } from './frame-view.js';
import { selectedId, shownEntry } from './selected.js';
import { moveView, restingView } from './view-motion.js';

// Room around it for its handles, its name and its lengths, in screen pixels.
const AROUND = 28;
// What is typed stays where it is while it has this much around it.
const TYPED_AROUND = 24;

/** The points of an element as the canvas shows it. */
function elementPoints(canvas, target) {
  const entry = shownEntry(canvas, target);
  if (!entry) return [];
  const { x, y, width, height } = entry._renderRect || {};
  const ofOpening = () => {
    const { startPoint, endPoint } = canvas.getOpeningGeometry(entry) || {};
    return [startPoint, endPoint];
  };
  const points = {
    rooms: () => entry.vertices,
    walls: () => canvas.getRenderedWallPoints(entry),
    doors: ofOpening,
    windows: ofOpening,
    columns: () =>
      width
        ? [
            { x, y },
            { x: x + width, y: y + height },
          ]
        : [],
    beams: () => [entry._renderStart, entry._renderEnd],
    wallBeams: () => entry.axisPoints || [],
    cuts: () => [entry.point],
  }[target.collection];
  return (points?.() || []).filter(Boolean);
}

/** The ends of what is being typed: a length's, a split wall's, or what is drawn so far. */
function typedPoints(canvas) {
  const { lengthEdit, splitEdit, drawEdit } = canvas;
  if (splitEdit) return [splitEdit.target.start, splitEdit.target.end];
  if (drawEdit?.corner) return [drawEdit.corner, drawEdit.far];
  if (drawEdit) return [drawEdit.start, drawEdit.held == null ? drawEdit.toward : drawEdit.end];
  if (!lengthEdit) return [];
  const pills = canvas.lengthPills || [];
  const { dimension } = pills.find((pill) => pill.dimension.key === lengthEdit.key) || {};
  return [dimension?.from || canvas.lengthEditAnchor, dimension?.to].filter(Boolean);
}

/** Which one it is: the same while its value or its end changes. */
const typedKey = ({ lengthEdit, splitEdit, drawEdit }) =>
  lengthEdit?.key || (splitEdit && `split ${splitEdit.target.wallId}`) || drawEdit?.kind || null;

/** What the user is busy with: the element selected, else what is open. */
function busyPoints(canvas) {
  const element = selectedId(canvas, 'rooms') ? [] : elementPoints(canvas, canvas.selection);
  if (element.length) return element;
  const rooms = (canvas.rooms || []).filter((room) => !room.isDimmed);
  return rooms.flatMap((room) => room.vertices || []);
}

const sameView = (a, b) =>
  Math.abs(a.zoom - b.zoom) < 1e-6 &&
  Math.abs(a.pan.x - b.pan.x) < 0.5 &&
  Math.abs(a.pan.y - b.pan.y) < 0.5;

/**
 * Covers the lowest `bottom` screen pixels of the canvas; 0, none of it.
 * @param {object} canvas the plan canvas; `covered` how much is, `uncovered` the view to go back to
 *   (null: the whole plan fitted) and the one shown instead
 * @param {number} bottom
 */
export function coverView(canvas, bottom) {
  if (bottom === (canvas.covered || 0)) return;
  canvas.covered = bottom;
  // A question has the view: `closeQuestion` sees to it.
  if (canvas.questionView) return;
  // Nothing shown yet: it is fitted to what is left once there is something to show.
  if (canvas.fitPending) return;
  const resting = restingView(canvas);
  const { back = null, shown = null } = canvas.uncovered || {};
  const moved = Boolean(shown) && !sameView(resting, shown);
  // Fitted while covered: fitted again to what is in sight now.
  const refitted = shown && !back && !moved ? canvas.fittedView() : null;
  const from = refitted || (back && !moved ? back : resting);
  if (!bottom || refitted) {
    if (!moved) moveView(canvas, from);
    canvas.uncovered = bottom ? { back: null, shown: from } : null;
    return;
  }
  const typed = typedPoints(canvas);
  if (typed.length) {
    // The keyboard put away or back over what is being typed: the plan stays still if it can.
    const same = Boolean(shown) && canvas.typedShown === typedKey(canvas);
    if (same && !moved && inSight(canvas, typed, resting, TYPED_AROUND)) return;
    // They look at it closely: left where they have it.
    if (!moved) focusView(canvas, typed, from);
    canvas.typedShown = typedKey(canvas);
    canvas.uncovered = { back: moved ? null : from, shown: restingView(canvas) };
    return;
  }
  const points = busyPoints(canvas);
  const boundsAt = (zoom) => {
    const box = boundsOf(points.map((point) => ({ x: point.x * zoom, y: point.y * zoom })));
    return (
      box && {
        left: box.left - AROUND,
        top: box.top - AROUND,
        right: box.right + AROUND,
        bottom: box.bottom + AROUND,
      }
    );
  };
  frameView(canvas, boundsAt, bottom, from);
  canvas.uncovered = { back: from, shown: restingView(canvas) };
}

/** The view goes to the element selected, in the middle and large enough to work on. */
export function lookAtSelected(canvas) {
  focusView(canvas, elementPoints(canvas, canvas.selection), restingView(canvas));
}

/**
 * After the plan is drawn, while a length is typed over it: another one opened (Next), or its end
 * moved out of sight by what was typed, and the view goes to it; not once the user moved the view,
 * until the next one opens.
 */
export function followTyped(canvas) {
  if (!canvas.covered || !canvas.uncovered || canvas.questionView || canvas.touch) return;
  const key = typedKey(canvas);
  if (!key) return;
  const points = typedPoints(canvas);
  const resting = restingView(canvas);
  const another = canvas.typedShown !== key;
  canvas.typedShown = key;
  const left = sameView(resting, canvas.uncovered.shown);
  if (!points.length || !(another || (left && !inSight(canvas, points, resting)))) return;
  // Told first: with less motion the view is drawn again at once.
  canvas.uncovered.shown = focusView(canvas, points, resting);
}
