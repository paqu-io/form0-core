import { cleanPoint } from '../geometry.js';
import { SAME, along, lineFrame, offset, pointAt } from './grid.js';

/**
 * How a moved stretch of a room line reconnects at each end (`moveRoomStretch`): a slid corner, a
 * bend, a jog at a station, or a step's jog placed again or removed (`shift`). Each works on the
 * stretch's working state `s` (the boundary list, the line's entries, the vertices removed, the
 * jogs created, the old edges and the stretch's maps), as `moveRoomStretch` builds it.
 */

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [{ code, message }] });
};
const minus = (p, d) => ({ x: p.x - d.x, y: p.y - d.y });

/** A collapse refusal says what to do, as the corner's (G6). */
const COLLAPSE = 'This edit would collapse a wall. Try a smaller move.';

/** Intersection of the lines through p (direction u) and q (direction v), or null if parallel. */
export function intersect(p, u, q, v) {
  const det = u.x * v.y - u.y * v.x;
  if (Math.abs(det) <= 1e-12 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) return null;
  const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / det;
  return { x: p.x + u.x * t, y: p.y + u.y * t };
}

// Decision E: vertices of the moved line that an end placed on it (a slid corner, a bend) has
// reached or passed leave the outline; a cut passed retires in this room (decision I3), and the
// row of the collapsed stretch follows the write-back's lifecycle.
function leavePassed(s, placed, atEnd) {
  const { lineEntries, removed, movedFrameAt } = s;
  const movedFrame = movedFrameAt(atEnd);
  if (!movedFrame) return;
  const inner = lineEntries.slice(1, -1);
  const order = atEnd ? inner.reverse() : inner;
  const outward = (entry) => (atEnd ? 1 : -1) * along(movedFrame, entry.vertex);
  // Inner vertices from the placed end inwards (after it when it is itself an inner vertex).
  for (const entry of order.slice(order.indexOf(placed) + 1)) {
    if (!entry.run || outward(entry) < outward(placed) - SAME) break;
    removed.add(entry.vertex.id);
  }
}

/**
 * A return along another wall (`end.direction`, G4b) is not square to the line: moved vertices its
 * top (`point`) reached or passed leave the line, and so do automatic stations the stretch kept
 * between its end and the return's foot (a return short of the end), so the line beyond reaches
 * the foot.
 */
function leaveAroundReturn(s, end, atEnd, stay, point) {
  const { plan, lineEntries, removed, movedFrameAt, station } = s;
  const movedFrame = movedFrameAt(atEnd);
  const sign = atEnd ? 1 : -1;
  const stretchEnd = atEnd ? plan.to : plan.from;
  for (const entry of lineEntries) {
    if (entry === stay) continue;
    const passed =
      movedFrame && sign * (along(movedFrame, entry.vertex) - along(movedFrame, point)) >= -SAME;
    if (entry.run && passed) removed.add(entry.vertex.id);
    const value = station(entry);
    const between = sign * (value - end.station) > SAME && sign * (value - stretchEnd) <= SAME;
    const automatic = entry.vertex.physicalBoundaryId && !entry.vertex.editingCutId;
    // The line's own end (a bend where the shared wall ends, G4) stays: the line turns there.
    const lineEnd = entry === lineEntries[0] || entry === lineEntries.at(-1);
    if (!entry.run && between && automatic && !lineEnd) removed.add(entry.vertex.id);
  }
}

/**
 * A wrapped corner goes straight to where it belongs (`end.point`): the automatic stations it passes
 * on the line it slides along leave with it. Left there, they lay behind the corner, and the outline
 * crossed itself.
 *
 * @param {(k: number) => Object} at The boundary's entries from the corner on.
 */
function leaveBehindCorner({ list, removed }, at, point) {
  const { back: from } = at(0);
  for (let k = 1; k < list.length - 2; k++) {
    const { vertex, back } = at(k);
    if (!vertex.physicalBoundaryId || vertex.editingCutId) return;
    const edge = lineFrame(from, back);
    const beyond = at(k + 1).back;
    if (!edge || [beyond, point].some((p) => Math.abs(offset(edge, p)) > SAME)) return;
    if (along(edge, beyond) <= edge.length || along(edge, point) <= edge.length + SAME) return;
    removed.add(vertex.id);
  }
}

/**
 * The moved line's end vertex leaves for the jog's foot (G1; I3 (b), as the old engine's
 * `56cd5e5`). A cut on it stays when the foot carries the same cut: the jog between the Split's
 * portions closed and the Split point is straight again. Otherwise the jog was a Split portion that
 * collapsed onto a corner, and the cut retires in this room: no vertex keeps it.
 */
function settleCut(s, gone, foot) {
  const cutId = gone.vertex.editingCutId;
  if (!cutId || foot.vertex.editingCutId === cutId) return;
  for (const entry of s.list)
    if (entry.vertex.editingCutId === cutId) {
      const { editingCutId: _, ...vertex } = entry.vertex;
      entry.vertex = vertex;
    }
}

/**
 * Reconnect one end of the moved stretch (`end` as planned; `atEnd`: its end, else its start).
 */
export function reconnectEnd(s, end, atEnd) {
  const { room, plan, createId, frame, list, lineEntries, removed, jogs, oldEdges } = s;
  const { mapAt, unmapAt, onMovedLine, station, indexOf, atStation } = s;
  // A bend between two shared walls is a station, where they end (`shared-wall-bend.js`).
  const mark = ({ marks }) => (marks ? { physicalBoundaryId: createId() } : {});
  const corner = atEnd ? lineEntries.at(-1) : lineEntries[0];
  const position = indexOf(corner.vertex.id);
  const step = atEnd ? 1 : -1;
  const neighbour = list[(position + step + list.length) % list.length];
  if (end.type === 'slide') {
    // The corner slides along the outline beyond it until the moved line meets it: the
    // adjoining line (lengthened or shortened), or, when the moved line passes that line's far
    // end, a later edge; the vertices it passes leave the outline (their edges collapse).
    const movedDirection = minus(mapAt(atEnd)(frame.end), mapAt(atEnd)(frame.start));
    const at = (k) => list[(position + k * step + 2 * list.length) % list.length];
    // A wrapped corner's second stretch already knows where the corner goes (`end.point`).
    let point = end.point || null;
    let reversed = null;
    if (point && !end.passes) leaveBehindCorner(s, at, point);
    // A closed return (`closedReturn`): the vertices it passes leave, the line beyond lengthens.
    for (let passed = 1; passed <= (end.passes || 0); passed++) removed.add(at(passed).vertex.id);
    for (let k = 1; k < Math.min(list.length - 1, 8) && !point; k++) {
      const [from, to] = [k === 1 ? corner.back : at(k - 1).back, at(k).back];
      const edge = lineFrame(from, to);
      if (!edge) continue;
      const hit = intersect(corner.vertex, movedDirection, from, minus(to, from));
      const reach = hit && along(edge, hit);
      // The first edge may lengthen (the corner moves away from it); later ones must contain it.
      if (hit && reach <= edge.length + SAME && (k === 1 || reach >= -SAME)) {
        // A Split holds its place: its portion never passes the other one and carries the cut on.
        const cut = corner.vertex.editingCutId;
        for (let passed = 1; passed < k && cut; passed++)
          if (at(passed).vertex.editingCutId === cut) refuse('invalid_room_geometry', COLLAPSE);
        point = hit;
        for (let passed = 1; passed < k; passed++) removed.add(at(passed).vertex.id);
      } else if (
        plan.reverse &&
        hit &&
        reach > edge.length + SAME &&
        Math.abs(offset(edge, at(k + 1).back)) > SAME
      ) {
        // Decision F: a corner drag carries the corner on along this line past its far end,
        // where the outline turns away; the edge to that vertex reverses (a return flips).
        point = hit;
        for (let passed = 1; passed < k; passed++) removed.add(at(passed).vertex.id);
        const [p, q] = atEnd ? [at(k - 1), at(k)] : [at(k), at(k - 1)];
        const old = room.edges.find(
          (entry) => entry.startId === p.vertex.id && entry.endId === q.vertex.id
        );
        const ids = [corner.vertex.id, at(k).vertex.id];
        reversed = { ids: atEnd ? ids : ids.reverse(), end: atEnd ? 1 : 0, reversed: old?.id };
      }
    }
    if (!point) refuse('invalid_room_geometry', COLLAPSE);
    if (reversed) jogs.push(reversed);
    corner.vertex = { ...corner.vertex, ...cleanPoint(point), ...mark(end) };
    corner.back = unmapAt(atEnd)(point);
    corner.out = end.out || point;
    leavePassed(s, corner, atEnd);
    return;
  }
  if (end.type === 'bend') {
    // The vertex at the station (or the line's end) is where the moved line meets the line
    // beyond: read back on the old line for the moved edge, where it is for the other.
    const entry = atStation(end)
      ? lineEntries.find((item) => Math.abs(station(item) - end.station) <= SAME)
      : corner;
    if (end.point) {
      entry.vertex = { ...entry.vertex, ...cleanPoint(end.point) };
      entry.back = unmapAt(atEnd)(end.point);
    }
    entry.out = { x: entry.vertex.x, y: entry.vertex.y };
    entry.run = true;
    leavePassed(s, entry, atEnd);
    return;
  }
  if (end.type === 'junction') {
    // G4: the return against the other room's wall at a bend where the shared wall ends: the
    // corner goes to the return's top on the moved line, and the return's foot is a new vertex
    // on the line beyond (or, `closes`, on the line through the bend that a step stood on: the
    // step closes, the vertices it passes leave, and the foot joins the bend, both edges new).
    for (let passed = 1; passed <= (end.passes || 0); passed++)
      removed.add(list[(position + passed * step + list.length) % list.length].vertex.id);
    const top = onMovedLine(pointAt(frame, end.station), end.direction, atEnd);
    corner.vertex = { ...corner.vertex, ...cleanPoint(top) };
    corner.back = unmapAt(atEnd)(top);
    corner.out = top;
    // Where a shared wall ended past the return leaves the line (`sharedWallStepEnd`).
    if (end.leaves) leavePassed(s, corner, atEnd);
    const side = atEnd ? 1 : 0;
    const jog = (from, to) => jogs.push({ ids: atEnd ? [from, to] : [to, from], end: side });
    // A step placed on the bend itself stands on it, with no foot of its own (chunk 6); so does one
    // whose bend goes to where the foot is (`moves`).
    const bend = end.closes && list.find((entry) => entry.vertex.id === end.closes);
    if (bend && end.moves) {
      bend.vertex = { ...bend.vertex, ...cleanPoint(end.foot) };
      bend.back = end.foot;
    }
    if (bend && Math.hypot(bend.back.x - end.foot.x, bend.back.y - end.foot.y) <= SAME) {
      jog(corner.vertex.id, end.closes);
      return;
    }
    const foot = {
      vertex: { id: createId(), ...cleanPoint(end.foot), ...mark(end) },
      back: end.foot,
      run: false,
    };
    list.splice(atEnd ? position + 1 : position, 0, foot);
    jog(corner.vertex.id, foot.vertex.id);
    if (end.closes) jog(foot.vertex.id, end.closes);
    return;
  }
  if (end.type === 'jog') {
    // The stationary vertex at the station stays; a moved copy starts the jog.
    const stay = lineEntries.find((entry) => Math.abs(station(entry) - end.station) <= SAME);
    const point = cleanPoint(onMovedLine(stay.back, end.direction || frame.normal, atEnd));
    // A jog formed at a cut carries the cut at both ends, as today (the Split spans the jog).
    const cut = stay.vertex.editingCutId ? { editingCutId: stay.vertex.editingCutId } : {};
    const moved = { vertex: { id: createId(), ...point, ...cut }, back: stay.back, run: true };
    const at = indexOf(stay.vertex.id);
    list.splice(atEnd ? at : at + 1, 0, moved);
    jogs.push({
      ids: atEnd ? [moved.vertex.id, stay.vertex.id] : [stay.vertex.id, moved.vertex.id],
      end: atEnd ? 1 : 0,
    });
    if (end.direction) leaveAroundReturn(s, end, atEnd, stay, point);
    return;
  }
  // shift: the line's end vertex is the top of a jog (one or more collinear edges) leading to
  // the continuation; the jog's inner stations go, the derivation places them again.
  const at = (k) => list[(position + k * step + 2 * list.length) % list.length];
  const jogFrame = lineFrame(corner.back, neighbour.back);
  let reach = 1;
  while (
    jogFrame &&
    reach < list.length - 2 &&
    Math.abs(offset(jogFrame, at(reach + 1).back)) <= SAME
  )
    reach++;
  const foot = at(reach);
  const far = at(reach + 1);
  const jogEdges = [];
  for (let k = 0; k < reach; k++) {
    const [p, q] = atEnd ? [at(k), at(k + 1)] : [at(k + 1), at(k)];
    const edge = room.edges.find(
      (entry) => entry.startId === p.vertex.id && entry.endId === q.vertex.id
    );
    if (edge) jogEdges.push(oldEdges.get(edge.id));
    if (k > 0) removed.add(at(k).vertex.id);
  }
  const jogDirection = minus(foot.back, corner.back);
  const continuation = minus(far.back, foot.back);
  if (end.station == null) {
    // The moved line now runs on the continuation: its last edge reaches the continuation's
    // first vertex, which is read back on the old line like a slid corner.
    removed.add(corner.vertex.id);
    settleCut(s, corner, foot);
    foot.out = foot.back;
    foot.back = unmapAt(atEnd)(foot.back);
    foot.run = true;
    return;
  }
  const top = onMovedLine(pointAt(frame, end.station), jogDirection, atEnd);
  const point = intersect(top, jogDirection, foot.back, continuation);
  if (!point) refuse('invalid_room_geometry', COLLAPSE);
  corner.vertex = { ...corner.vertex, ...cleanPoint(top) };
  corner.back = pointAt(frame, end.station);
  corner.run = true;
  foot.vertex = { ...foot.vertex, ...cleanPoint(point) };
  foot.back = point;
  foot.out = point;
  // The relocated jog keeps the identity of its longest old edge among those it owned (the
  // planner's `keep`; a stretch that was another wall's contact is not the jog's own).
  const own = end.keep ? jogEdges.filter((edge) => end.keep.includes(edge.id)) : jogEdges;
  const old = [...own].sort((x, y) => (y.frame?.length ?? 0) - (x.frame?.length ?? 0))[0];
  jogs.push({
    ids: atEnd ? [corner.vertex.id, foot.vertex.id] : [foot.vertex.id, corner.vertex.id],
    replaces: old?.id ?? null,
    end: atEnd ? 1 : 0,
  });
}
