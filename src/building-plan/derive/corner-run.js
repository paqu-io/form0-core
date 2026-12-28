import { SAME, along, lineFrame, offset } from './grid.js';
import { roomLines } from './room-lines.js';

const isStation = (vertex) => Boolean(vertex?.physicalBoundaryId && !vertex.editingCutId);

/** A drag of the point where a shared wall ends: it may turn that whole wall (`goesPast`). */
export const dragsWallEnd = (plan, { type, floorId, roomId, vertexId }) =>
  type === 'move_corner' &&
  isStation(
    plan.floors
      .find(({ id }) => id === floorId)
      ?.rooms.find(({ id }) => id === roomId)
      ?.vertices.find(({ id }) => id === vertexId)
  );

/** The wall a room's edge lies on, how wide it is, and whether the edge is that wall's own end. */
function wallOn(derived, room, p, q) {
  const edge = room.edges.find(
    ({ startId, endId }) =>
      (startId === p.id && endId === q.id) || (startId === q.id && endId === p.id)
  );
  for (const line of derived.lines) {
    const located = line.roomId === room.id && line.edges.find(({ id }) => id === edge?.id);
    if (!located) continue;
    const middle = (located.from + located.to) / 2;
    const covers = ({ roomId, index, from, to }) =>
      roomId === room.id && index === line.index && from <= middle && middle <= to;
    const end = derived.caps.find(covers);
    if (end) return { id: end.sourceId, width: end.source.width, isEnd: true };
    const piece = derived.pieces.find(({ partition, lines }) => !partition && lines.some(covers));
    return piece ? { id: piece.subjectId, width: piece.width, isEnd: false } : null;
  }
  return null;
}

/**
 * Whether the run of a dragged station goes on past the next station, `q` (`p` before it, `r` after):
 * a slanted wall ends square, so its own end lies between it and the room's corner, and turned
 * without that end it left a step or a wall of a few millimetres there.
 *
 * @param {Object} beside The vertex on the station's other side.
 */
function goesPast({ derived, room, point }, { corner, beside, p, q, r }) {
  const frame = lineFrame(corner, q);
  if (!frame || Math.abs(offset(frame, r)) > SAME) return false;
  if (along(frame, r) <= frame.length + SAME) return false;
  // Dropped on the next station, the two become one.
  if (
    Math.abs(offset(frame, point)) <= SAME &&
    Math.abs(along(frame, point) - frame.length) <= SAME
  )
    return true;
  const wall = wallOn(derived, room, p, q);
  if (wall?.id == null) return false;
  // What is left up to the room's corner turns with the wall, whichever wall it is.
  const isRest = !isStation(r) && !r.editingCutId && along(frame, r) - frame.length <= wall.width;
  if (!isRest && wallOn(derived, room, q, r)?.id !== wall.id) return false;
  // Along the wall beside it the station leaves this wall's end behind: the wall itself can't turn,
  // the other room's corner stands there.
  const other = wall.isEnd && lineFrame(beside, corner);
  return !(other && Math.abs(offset(other, point)) <= SAME);
}

/**
 * The part of a room boundary a corner drag reshapes on one side of the corner: from the corner
 * through automatic stations on the same straight line to the next corner or cut, which stays. An
 * automatic station dragged on its own reshapes its two edges, each with the rest of the wall it lies
 * on (`goesPast`), or the edges alone (`edgesOnly`) where that wall has no room to turn.
 *
 * @param {Object} drag
 * @param {Object} drag.derived The plan's pieces before the drag.
 * @param {Object} drag.room
 * @param {number} drag.index The dragged vertex's.
 * @param {{x: number, y: number}} drag.point Where it goes.
 * @param {boolean} [drag.edgesOnly]
 * @param {1|-1} step
 * @returns {{ids: string[], fixed: Object, corner: Object}}
 */
export function cornerRun(drag, step) {
  const { room, index } = drag;
  const n = room.vertices.length;
  const at = (k) => room.vertices[(((index + k * step) % n) + n) % n];
  const corner = at(0);
  // Vertices close together at a bend look straight one by one: the run stops where its line does.
  const lineEnds = new Set(roomLines(room).flatMap(({ frame }) => [frame.start.id, frame.end.id]));
  const onLine = (k) => {
    const frame = lineFrame(corner, at(k));
    if (!frame || Math.abs(offset(frame, at(k + 1))) > SAME) return false;
    return along(frame, at(k + 1)) > frame.length + SAME && !lineEnds.has(at(k).id);
  };
  const goesOn = isStation(corner)
    ? (k) =>
        !drag.edgesOnly &&
        goesPast(drag, { corner, beside: at(-1), p: at(k - 1), q: at(k), r: at(k + 1) })
    : onLine;
  let k = 1;
  while (k < n - 1 && isStation(at(k)) && goesOn(k)) k++;
  return { ids: [...Array(k + 1).keys()].map((j) => at(j).id), fixed: at(k), corner };
}
