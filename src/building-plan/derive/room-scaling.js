import { cleanPoint, polygonIssue } from '../geometry.js';
import { SAME } from './grid.js';
import { nameOf } from '../wall-children.js';
import { isHeldWhole, keepHeldWhole } from './wall-beam-ends.js';
import { openingPart, refusalError, said } from '../refusal-words.js';

const refuse = (code, message, details = {}) => {
  throw refusalError(code, message, details);
};
const near = (a, b) => Math.abs(a - b) <= SAME;
const edgeLength = (room, edge) => {
  const [p, q] = [edge.startId, edge.endId].map((id) => room.vertices.find((v) => v.id === id));
  return Math.hypot(q.x - p.x, q.y - p.y);
};

/**
 * Rule 4 (item 3, G16): an opening keeps its width and its distance from the end of its edge that
 * stays; when both ends move, its proportional place (its centre scaled).
 */
function openingStart(room, before, edge, opening, oldLength, length) {
  const stays = (id) => {
    const [a, b] = [before, room.vertices].map((list) => list.find((v) => v.id === id));
    return near(a.x, b.x) && near(a.y, b.y);
  };
  if (stays(edge.startId)) return opening.from;
  if (stays(edge.endId)) return length - (oldLength - opening.from);
  const k = length / oldLength;
  return (opening.from + opening.width / 2) * k - opening.width / 2;
}

/** A room sharing no wall scales to `rectangle`; rows keep their place in proportion. */
export function scaleRoom(primary, room, old, rectangle) {
  const scale = (p) =>
    cleanPoint({
      ...p,
      x: rectangle.x + ((p.x - old.x) * rectangle.width) / old.width,
      y: rectangle.y + ((p.y - old.y) * rectangle.height) / old.height,
    });
  const lengths = new Map(room.edges.map((edge) => [edge.id, edgeLength(room, edge)]));
  const before = room.vertices;
  room.vertices = room.vertices.map(scale);
  const problem = polygonIssue(room.vertices);
  if (problem) refuse('invalid_room_geometry', problem);
  for (const partition of primary.partitions)
    if (partition.roomId === room.id) partition.path = partition.path.map(scale);
  const ratio = new Map(
    room.edges.map((edge) => [edge.id, edgeLength(room, edge) / lengths.get(edge.id)])
  );
  for (const anchor of primary.anchors) {
    if (anchor.roomId !== room.id || anchor.to == null) continue;
    anchor.from *= ratio.get(anchor.edgeId);
    anchor.to *= ratio.get(anchor.edgeId);
  }
  const first = new Map();
  for (const anchor of primary.anchors)
    if (!first.has(anchor.faceId)) first.set(anchor.faceId, anchor);
  for (const subject of primary.subjects.values())
    for (const opening of subject.openings || []) {
      const anchor = first.get(opening.faceId);
      if (anchor?.roomId !== room.id) continue;
      const edge = room.edges.find((entry) => entry.id === anchor.edgeId);
      const length = lengths.get(edge.id) * ratio.get(edge.id);
      // A beam held over its whole row stays over it, however much shorter (G36).
      if (isHeldWhole(opening)) {
        keepHeldWhole(opening, anchor.from, anchor.to ?? length);
        continue;
      }
      const start = openingStart(room, before, edge, opening, lengths.get(edge.id), length);
      if (start < -SAME || start + opening.width > length + SAME)
        // Named, so the session offers its removal, as for a face drag (G6).
        refuse(
          'opening_crosses_edit_boundary',
          said('{opening} no longer fits its wall. Move it first.', {
            opening: openingPart(opening),
          }),
          { subject: { type: opening.type, id: opening.id }, openingIds: [opening.id] }
        );
      opening.from = start;
    }
}
