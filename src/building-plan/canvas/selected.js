/**
 * What is selected on a plan canvas: one element at a time, `canvas.selection`, as
 * `{ collection, id }` ('rooms', 'walls', 'doors', 'windows', 'columns', 'beams', 'wallBeams' or
 * 'cuts', the canvas's own lists) or null. What goes with it is worked out here and never kept: its room,
 * and the wall a door or window stands in.
 */

/** @typedef {{ collection: string, id: string }} Selection */

/** The canvas's lists an element can be selected in. */
export const SELECTABLE = Object.freeze([
  'rooms',
  'walls',
  'doors',
  'windows',
  'columns',
  'beams',
  // A wall beam or band (D1c): from its entry, a problem or the front view, never a plan press.
  'wallBeams',
  // A split point of a wall: by a finger, which has no Rejoin tool to point with.
  'cuts',
]);

const OPENINGS = ['doors', 'windows'];

/** The entry of an element (`{ collection, id }`) as the canvas shows it, or null. */
export const shownEntry = (canvas, target) =>
  (target &&
    SELECTABLE.includes(target.collection) &&
    listOf(canvas, target.collection).find((entry) => entry.id === target.id)) ||
  null;

/** One of its lists; the split points of the room open only, two rooms sharing a wall's. */
function listOf(canvas, collection) {
  if (collection !== 'cuts') return canvas[collection] || [];
  const roomId = canvas.controller?.scope?.roomId;
  return (canvas.editingCuts || []).filter((cut) => cut.roomId === roomId);
}

/** The selected element's id when it is one of `collection`, else null. */
export const selectedId = (canvas, collection) =>
  canvas.selection?.collection === collection ? canvas.selection.id : null;

/** The room selected, or the selected element's; as a selection, or null. */
export function selectedRoom(canvas) {
  if (selectedId(canvas, 'rooms')) return canvas.selection;
  const roomId = shownEntry(canvas, canvas.selection)?.roomId;
  return roomId ? { collection: 'rooms', id: roomId } : null;
}

/** That room's id, or null. */
export const selectedRoomId = (canvas) => selectedRoom(canvas)?.id ?? null;

/**
 * The wall lit: the one selected, or the one the selected door or window stands in. A door or
 * window marked from outside (its own entry, a hovered list row, a locked canvas's pick) lights no
 * wall: the mark stands out alone.
 */
export function litWallId(canvas) {
  const { selection } = canvas;
  if (!OPENINGS.includes(selection?.collection)) return selectedId(canvas, 'walls');
  const marked = [canvas.pick, canvas.highlight].some(
    (mark) => mark?.collection === selection.collection && mark.id === selection.id
  );
  return marked ? null : shownEntry(canvas, selection)?.wallId || null;
}

/**
 * The selection and what holds it, nearest first: a door, its wall, its room. Taken before the
 * canvas's lists change, it says what is selected once an element is gone (`firstShown`).
 * @returns {Selection[]}
 */
export function selectionTrail(canvas) {
  if (!canvas.selection) return [];
  const wallId = litWallId(canvas);
  return [
    canvas.selection,
    ...(wallId ? [{ collection: 'walls', id: wallId }] : []),
    selectedRoom(canvas),
  ].filter(Boolean);
}

/** The first of a trail the canvas still shows, or null. */
export const firstShown = (canvas, trail) =>
  trail.find((target) => shownEntry(canvas, target)) || null;

/** The room selected when nothing else is: the first not dimmed, else the first; or null. */
export function primaryRoom(canvas) {
  const rooms = canvas.rooms || [];
  const room = rooms.find((entry) => entry && !entry.isDimmed) || rooms[0];
  return room ? { collection: 'rooms', id: room.id } : null;
}
