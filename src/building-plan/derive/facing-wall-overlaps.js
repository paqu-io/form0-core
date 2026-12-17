import { planIssue } from '../model.js';
import { SAME, along, offset, overlap } from './grid.js';
import { exteriorFaces, outwardOf, roomEdges, stations } from './self-facing-walls.js';
import { wallNamed } from './subject-divisions.js';
import { lengthPart, said } from '../refusal-words.js';

/** Overlap areas (m²) below this are the same. */
const AREA = 1e-6;

/** The parts of `interval` (stations on face's line) that its room's own edges cover. */
function alongEdges(face, edges, interval) {
  const out = outwardOf(face);
  const parts = [];
  for (const edge of edges) {
    if (edge.roomId !== face.roomId) continue;
    const edgeOut = outwardOf(edge);
    if (out.x * edgeOut.x + out.y * edgeOut.y < 1 - 1e-6) continue;
    if (Math.abs(offset(face.frame, edge.frame.start)) > SAME) continue;
    if (Math.abs(offset(face.frame, edge.frame.end)) > SAME) continue;
    const hit = overlap(interval, stations(face.frame, edge));
    if (hit) parts.push(hit);
  }
  return parts;
}

/**
 * Exterior walls of two rooms that face each other across the outside and cross into each other:
 * further apart than the wider wall, closer than both widths together. Measured along both rooms'
 * own edges, so corner blocks and caps are left alone. Both walls in one band (the gap equal to
 * the wider wall) is seating's family (G13); a smaller gap enters the room (the clearance check).
 *
 * @returns {Array<{a: Object, b: Object, depth: number, area: number}>} Each crossing pair of
 *   faces, how far their materials overlap and over what area.
 */
function crossingWalls(floor) {
  const faces = exteriorFaces(floor);
  const edges = roomEdges(floor);
  const found = [];
  for (let i = 0; i < faces.length; i++)
    for (let j = i + 1; j < faces.length; j++) {
      const [a, b] = [faces[i], faces[j]];
      if (a.roomId === b.roomId) continue;
      const [outA, outB] = [outwardOf(a), outwardOf(b)];
      if (outA.x * outB.x + outA.y * outB.y > -1 + 1e-6) continue;
      const gap = offset(a.frame, b.frame.start) * a.outward;
      if (Math.abs(gap - offset(a.frame, b.frame.end) * a.outward) > SAME) continue;
      const depth = a.width + b.width - gap;
      if (!(gap > Math.max(a.width, b.width) + SAME) || depth <= SAME) continue;
      const shared = overlap(stations(a.frame, a), stations(a.frame, b));
      if (!shared) continue;
      let length = 0;
      for (const part of alongEdges(a, edges, shared)) {
        const onB = part
          .map((station) =>
            along(b.frame, {
              x: a.frame.start.x + a.frame.tangent.x * station,
              y: a.frame.start.y + a.frame.tangent.y * station,
            })
          )
          .sort((x, y) => x - y);
        for (const [from, to] of alongEdges(b, edges, onB)) length += to - from;
      }
      if (length > SAME) found.push({ a, b, depth, area: depth * length });
    }
  return found;
}

const outline = (room) => JSON.stringify(room?.vertices.map(({ x, y }) => [x, y]));

/** The edit changed this face's room outline or its wall's width. */
function edited(face, before, candidate) {
  const previous = before.rooms.find((room) => room.id === face.roomId);
  const room = candidate.rooms.find((entry) => entry.id === face.roomId);
  if (!previous || outline(previous) !== outline(room)) return true;
  const wall = before.walls.find((entry) => entry.id === face.wall.id);
  return !wall || wall.properties?.wall_thickness !== face.width;
}

/**
 * G20: an edit must not make two rooms' exterior walls cross into each other, or cross deeper
 * than they already did (a plan saved with crossing walls stays editable). The message names the
 * edited wall first, by its label (labels are unique on a floor; rooms' names and positions can
 * repeat or differ from what the canvas shows), and says what to do: move it further, or close
 * enough to share the wall; for a data edit (a thickness), choose a thinner wall.
 *
 * @param {Object} before The floor before the edit.
 * @param {Object} candidate The floor after it.
 * @param {{dataEdit?: boolean}} [options] The edit changes data only (a thickness), not geometry.
 * @returns {Array<Object>} A `facing_walls_overlap` issue, or none.
 */
export function facingWallOverlapIssues(before, candidate, { dataEdit = false } = {}) {
  const found = crossingWalls(candidate);
  if (!found.length) return [];
  const key = ({ a, b }) => [a.roomId, b.roomId].sort().join('|');
  const areas = (list) => {
    const sums = new Map();
    for (const entry of list) sums.set(key(entry), (sums.get(key(entry)) || 0) + entry.area);
    return sums;
  };
  const was = areas(crossingWalls(before));
  const now = areas(found);
  const grown = found.find((entry) => now.get(key(entry)) > (was.get(key(entry)) || 0) + AREA);
  if (!grown) return [];
  const swap = edited(grown.b, before, candidate) && !edited(grown.a, before, candidate);
  const [named, other] = swap ? [grown.b, grown.a] : [grown.a, grown.b];
  const parts = {
    wall: wallNamed(named.wall),
    other: wallNamed(other.wall),
    depth: lengthPart(grown.depth),
  };
  return [
    planIssue(
      'facing_walls_overlap',
      dataEdit
        ? said(
            '{wall} would overlap {other} by {depth}. Choose a thinner wall or move the rooms apart.',
            parts
          )
        : said(
            '{wall} would overlap {other} by {depth}. Move it at least {depth} further away, or close enough to share the wall.',
            parts
          ),
      { type: 'room', id: named.roomId },
      { wallId: named.wall.id }
    ),
  ];
}
