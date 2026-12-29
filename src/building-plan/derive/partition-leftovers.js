import { SAME } from './grid.js';

const gap = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

/**
 * A part of a split free wall was removed: the parts left keep a split point only where two of them
 * still meet, so one that stands alone is a wall like any other (it can be lengthened, turned and
 * given a length). A step that lost the part on one side is a part of its own, still joined to the
 * other; with the step itself gone, the parts it joined stand apart.
 * @param {Object} primary its partitions, the removed one no longer among them; edited in place
 * @param {Object} removed
 */
export function leaveSplitPoints(primary, removed) {
  const origin = removed.lineage?.editingOriginFaceId;
  if (!origin) return;
  const parts = primary.partitions.filter(
    (entry) => entry.roomId === removed.roomId && entry.lineage?.editingOriginFaceId === origin
  );
  const ends = parts.flatMap((part) => part.path.map((point) => ({ part, point })));
  // Read before any changes: two ends that meet are each other's reason to stay.
  const alone = ends.filter(
    ({ part, point }) =>
      point.editingCutId &&
      !ends.some(
        (other) =>
          other.part !== part &&
          other.point.editingCutId === point.editingCutId &&
          gap(other.point, point) <= SAME
      )
  );
  for (const { part, point } of alone) {
    const { editingCutId: _, ...free } = point;
    part.path = part.path.map((entry) => (entry === point ? free : entry));
    const { editingReturn: __, ...lineage } = part.lineage;
    part.lineage = lineage;
  }
  for (const part of parts)
    if (!part.path.some((point) => point.editingCutId)) {
      const { editingOriginFaceId: _, ...lineage } = part.lineage;
      part.lineage = lineage;
    }
}
