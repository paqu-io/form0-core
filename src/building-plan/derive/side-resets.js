/**
 * A wall side's own answers follow its room, not the wall piece (the user, 2026-12-14; the
 * survey's W7.1: the Living room widened over the Kitchen's wall with the Bathroom, and the new
 * piece's side towards the Living room carried the Kitchen's Paint).
 *
 * - A side that faced the outside keeps its answers, whatever it faces now (rule 2).
 * - A side that faced a room keeps them while that room still faces its piece. A room cannot
 *   come to face the other side of the same wall, so the room's presence is enough.
 * - Otherwise (another room, rule 1, or the outside, rule 3) the side starts from its defaults:
 *   its answers, the author's and the plan's, and its custom rows are cleared, silently, as a new
 *   side starts. The whole wall's answers stay.
 *
 * Runs after divisions (a copy's side is judged by its source's side of the same sign) and
 * before joins, so a cleared side never conflicts when its piece joins another wall. A stretch
 * that becomes a cap is judged the same way (`sameCapAnswers`): such a side never keeps it a wall.
 */

/** The room a side faced before the edit: a room ID, null for the outside, undefined unknown. */
export function previousSideRoom(context, subject, side) {
  const rooms = context.primary.previousSideRooms;
  if (!rooms) return undefined;
  if (rooms.has(side.id)) return rooms.get(side.id);
  const source = context.original.get(context.children.get(subject.id));
  const twin = source?.sides?.find((entry) => entry.sign === side.sign);
  return twin && rooms.has(twin.id) ? rooms.get(twin.id) : undefined;
}

/** The source side a division copy's side was copied from (same sign), or null. */
function sourceSide(context, subject, side) {
  const source = context.original.get(context.children.get(subject.id));
  return source?.sides?.find((entry) => entry.sign === side.sign) ?? null;
}

/** A side, or a wall, starts from its defaults: its answers and custom rows go. */
export function clearAnswers(side) {
  side.overrides = {};
  side.values = {};
  side.repeatable = {};
  if (side.providerOverrides) side.providerOverrides = {};
  // Resolved again on write-back, from the defaults now.
  side.properties = {};
  side.provenance = {};
}

/**
 * Clears the sides that moved to another room or to the outside. Records, per division copy, the
 * source sides it did not keep (`context.clearedSourceSides`), so the split question asks only
 * about answers a copy keeps.
 */
export function resetMovedSides(context) {
  context.clearedSourceSides = new Map();
  for (const piece of context.pieces) {
    const seen = new Set();
    for (const { subjectId } of piece.anchored || []) {
      const subject = context.subjects.get(context.resolve(subjectId));
      if (!subject || seen.has(subject.id)) continue;
      seen.add(subject.id);
      for (const side of subject.sides || []) {
        const before = previousSideRoom(context, subject, side);
        if (before === undefined || before === null || piece.roomIds.includes(before)) continue;
        clearAnswers(side);
        const source = sourceSide(context, subject, side);
        if (!source) continue;
        if (!context.clearedSourceSides.has(subject.id))
          context.clearedSourceSides.set(subject.id, new Set());
        context.clearedSourceSides.get(subject.id).add(source.id);
      }
    }
  }
}

/** The source sides at least one of a division's copies kept (see `resetMovedSides`). */
export function copiedSideIds(context, source, subjectIds) {
  const copies = subjectIds.filter((id) => id !== source.id);
  return (source.sides || [])
    .filter((side) => copies.some((id) => !context.clearedSourceSides?.get(id)?.has(side.id)))
    .map((side) => side.id);
}
