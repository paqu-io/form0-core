import { SAME, along, pointAt } from './grid.js';
import { pieceMaterial } from './material.js';
import { convexPolygonOps as ops } from './polygon-ops.js';
import { intersect } from './stretch-ends.js';

const refuse = () => {
  const message = 'This edit would break the room outline. Try a smaller move.';
  throw Object.assign(new Error(message), { issues: [{ code: 'invalid_room_geometry', message }] });
};

/**
 * Where a jog of a growing stretch may stand: the room gains a strip beside the stretch (between
 * its old and its moved line); near the stretch's end that strip must stay out of other rooms'
 * wall material (a neighbour's corner, say), so the jog steps back to where that material begins.
 * Today's junction allowance, read from the material itself. The strip ends with the stretch, at
 * the room's line there when its corner slides along it: what stands past that end isn't in the
 * jog's way (a stretch shorter than two walls are wide). Nor is material that stands only at that
 * other end: stepping back would never clear it (a short part of a divided wall was gone).
 *
 * @param {Object} primary Primary data before the edit.
 * @param {Object} derived Its derivation.
 * @param {Object} line The stretch's room line.
 * @param {number} station The jog's station on the line.
 * @param {boolean} atEnd The jog ends the stretch (else starts it).
 * @param {number} gained How far the moved line lies outside the old one (positive).
 * @param {{station: number, adjoining: Object|undefined}} other The stretch's other end, and the
 *   room's line its corner slides along, if it does.
 * @returns {number} The station, stepped back towards the stretch if needed.
 */
export function retreatStation(primary, derived, line, station, atEnd, gained, other) {
  if (!(gained > SAME)) return station;
  const sign = atEnd ? 1 : -1;
  const widest = Math.max(0, ...derived.pieces.map((piece) => piece.width || 0));
  const reach = 2 * widest + SAME;
  const length = sign * (station - other.station);
  if (!(length > SAME)) return station;
  const near = station - sign * Math.min(reach, length);
  const outward = line.outward * gained;
  // The moved line's end there: short of the old one's where the line beyond leans in.
  const slid =
    length <= reach &&
    other.adjoining &&
    intersect(
      pointAt(line.frame, near, outward),
      line.frame.tangent,
      other.adjoining.frame.start,
      other.adjoining.frame.tangent
    );
  const leans = slid ? Math.max(0, sign * (along(line.frame, slid) - near)) : 0;
  if (leans >= length - SAME) return station;
  const strip = [
    pointAt(line.frame, near),
    pointAt(line.frame, station),
    pointAt(line.frame, station, outward),
    pointAt(line.frame, near + sign * leans, outward),
  ];
  // Material of every piece (corner fills need both walls), then only other rooms' pieces count.
  const { byPiece, corners } = pieceMaterial(
    { rooms: primary.rooms, partitions: primary.partitions },
    { pieces: derived.pieces, caps: derived.caps }
  );
  const ours = (piece) => piece?.lines.some((entry) => entry.roomId === line.roomId);
  const others = [...byPiece].filter(([piece]) => !piece.partition && !ours(piece));
  // The block at another room's corner is that room's, whichever of its two walls it is drawn with:
  // a shared wall has it at one end, the other room's own wall at the other.
  const blocks = corners.filter(
    ({ roomId, pieces }) => roomId !== line.roomId && pieces.some((piece) => !ours(piece))
  );
  const isInTheWay = (part) => {
    const values = part.map((vertex) => sign * (along(line.frame, vertex) - near));
    return (
      Math.min(...values) > leans + SAME || Math.max(...values) >= Math.min(reach, length) - SAME
    );
  };
  const clearOf = (list, from) => {
    let limit = from;
    for (const polygon of list.flat()) {
      // The strip's part inside this material: strip minus (strip minus material).
      const outside = ops.difference(strip, [polygon]);
      const inside = outside.length
        ? ops.difference(strip, outside).filter((part) => ops.area([part]) > 1e-9)
        : [strip];
      for (const vertex of inside.filter(isInTheWay).flat()) {
        const value = along(line.frame, vertex);
        limit = atEnd ? Math.min(limit, value) : Math.max(limit, value);
      }
    }
    return limit;
  };
  const beside = clearOf(
    others.map(([, polygons]) => polygons),
    station
  );
  const past = clearOf(
    blocks.map(({ polygons }) => polygons),
    beside
  );
  // A stretch no longer than that block is wide would be gone: its step stays at its end.
  const limit = sign * (past - near) > leans + SAME ? past : beside;
  // Never step back past the stretch's other side of the search window.
  const stepped = atEnd ? Math.max(limit, near) : Math.min(limit, near);
  // Over the whole stretch, nothing would be left to move, and the drag would count as done.
  if (length <= reach && sign * (stepped - near) <= leans + SAME) refuse();
  return stepped;
}
