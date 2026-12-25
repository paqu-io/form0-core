import { SAME } from './grid.js';

const onLine = (entry, line) => entry.roomId === line.roomId && entry.index === line.index;

/**
 * How thick a stretch of a room's line stands when it is judged a cap. Beside a shared wall, with no
 * wall of its own (none yet, or that wall's own row), it is what goes on from it: no thicker than
 * that wall, however thick the floor's outside walls are (the wider check, 2026-12-24). Strips in a
 * row go on from it together.
 *
 * @param {Object} piece the stretch, on one room's line
 * @param {Array<Object>} pieces every piece of the floor
 * @returns {number} metres
 */
export function stripWidth(piece, pieces) {
  const onIts = pieces
    .filter((other) => !other.partition)
    .flatMap((other) => other.lines.map((entry) => ({ other, entry })))
    .filter(({ entry }) => onLine(entry, piece.line));
  let { width } = piece;
  for (const [near, far] of [
    ['from', 'to'],
    ['to', 'from'],
  ]) {
    // The strips passed on the way, this one first: each without a wall or with the shared one's.
    const passed = [piece.subjectId];
    let at = piece.line[far];
    for (let i = 0; i < onIts.length; i++) {
      const next = onIts.find(({ entry }) => Math.abs(entry[near] - at) <= SAME);
      if (!next) break;
      const { subjectId, exposure, width: shared } = next.other;
      if (exposure === 'interior') {
        if (shared > 0 && passed.every((id) => id == null || id === subjectId))
          width = Math.min(width, shared);
        break;
      }
      passed.push(subjectId);
      at = next.entry[far];
    }
  }
  return width;
}
