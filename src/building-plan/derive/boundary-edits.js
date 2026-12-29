import { cleanPoint, outlineRefusal, polygonIssue } from '../geometry.js';
import { SAME, along, lineFrame, offset, pointAt } from './grid.js';
import { signedArea } from './room-lines.js';
import { mergeCollapsed, rebuildEdges } from './boundary-rebuild.js';
import { intersect, reconnectEnd } from './stretch-ends.js';

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [{ code, message }] });
};
const plus = (p, d) => ({ x: p.x + d.x, y: p.y + d.y });
const minus = (p, d) => ({ x: p.x - d.x, y: p.y - d.y });

/** Vertex IDs of a room line in boundary order (see `roomLines`). */
export function lineVertexIds(room, line) {
  const edge = (id) => room.edges.find((entry) => entry.id === id);
  return [...line.edges.map((entry) => edge(entry.id).startId), edge(line.edges.at(-1).id).endId];
}

/**
 * Move the stretch [from, to] of one room line (stations of `line.frame`, the room's vertex
 * order) by `delta`, perpendicular to the line, or by `map` (an affine map of the line's points,
 * with its inverse `unmap`: a corner drag turns the line), and reconnect each end:
 *
 * - `slide`: the stretch ends at a corner; the corner slides along the adjoining edge, whose
 *   direction stays fixed, or goes to `point` when given (a wrapped corner's second stretch). With `plan.reverse` (corner drags) it may slide on past the far end
 *   of the adjoining line, which then reverses.
 * - `jog` at `station`: the line continues straight; vertices between the stretch end and the
 *   station move with it (an extension), and a right-angle jog joins the moved line to the
 *   stationary vertex at the station.
 * - `shift` to `station`: the line ends at a jog that leads to a parallel continuation; the jog is
 *   placed at `station` (the moved line ends there, the continuation's first vertex slides along
 *   its line), or removed when `station` is null (the moved line joins the continuation).
 * - `bend` at `station` to `point`: a turned stretch ends where it crosses the line beyond; the
 *   vertex at the station moves to that point, no jog. With no station (the moved line lies on
 *   the adjoining line) the line's end vertex goes to `point`, or stays where the turn carries
 *   it.
 *
 * An end's `follow` (face drags): the contact's end at the stretch's end goes that much further
 * along the line, with the other room's corner (G4b). A jog's `direction`: a return along
 * another wall (`stretch-ends.js`).
 *
 * The room is edited in place. Returns, per resulting edge, its provenance: the old edge it is
 * part of with the old stations it spans (beyond the old ends when lengthened) and whether it
 * moved, or a jog. Edges of an extension carry `extension: 'start'|'end'` (the side they extend).
 *
 * @returns {{edges: Map<string, Object>, lengths: Map<string, number>}} Provenance by new edge
 *   ID, and the old edges' lengths.
 */
export function moveRoomStretch(room, plan, createId) {
  const { line, delta } = plan;
  const frame = line.frame;
  const map = plan.map || ((point) => plus(point, delta));
  const unmap = plan.unmap || ((point) => minus(point, delta));
  // A stretch that becomes two lines at one vertex (a dragged point's counterpart): beyond
  // `bendAt.station` the line moves by `bendAt.map`, and that vertex goes to `bendAt.point`. Each
  // end then reconnects its own part.
  const bend = plan.bendAt || null;
  const mapAt = (atEnd) => (atEnd && bend ? bend.map : map);
  const unmapAt = (atEnd) => (atEnd && bend ? bend.unmap : unmap);
  const movedFrameAt = (atEnd) => lineFrame(mapAt(atEnd)(frame.start), mapAt(atEnd)(frame.end));
  // Where an end's moved line crosses a line through `point` in `direction` (a jog's line): a
  // jog stays square to the old line even when the edit turns the moved one.
  const onMovedLine = (point, direction, atEnd) => {
    const moved = movedFrameAt(atEnd);
    return (
      (moved && intersect(moved.start, moved.tangent, point, direction)) || mapAt(atEnd)(point)
    );
  };
  const [startEnd, endEnd] = plan.ends;
  // `plan.readBack`: edge frames from before an earlier stretch of the same edit moved a vertex
  // of this line (a wrapped corner placed by the first stretch).
  const oldEdges = new Map(
    room.edges.map((edge) => {
      const point = (id) => room.vertices.find((vertex) => vertex.id === id);
      const frame =
        plan.readBack?.get(edge.id) || lineFrame(point(edge.startId), point(edge.endId));
      return [edge.id, { ...edge, frame }];
    })
  );
  // Working boundary: each entry keeps the vertex and where it came from in the old geometry.
  let list = room.vertices.map((vertex) => ({
    vertex: { ...vertex },
    back: { x: vertex.x, y: vertex.y },
    run: false,
  }));
  const indexOf = (id) => list.findIndex((entry) => entry.vertex.id === id);
  const ids = lineVertexIds(room, line);
  const station = (entry) => along(frame, entry.back);

  // Split the line at the stations where a vertex must exist (a jog's foot, a bend).
  const atStation = (end) => ['jog', 'bend'].includes(end.type) && end.station != null;
  const splits = [startEnd, endEnd].filter(atStation).map((end) => end.station);
  for (const value of splits) {
    if (ids.some((id) => Math.abs(station(list[indexOf(id)]) - value) <= SAME)) continue;
    const after = ids.findIndex((id) => station(list[indexOf(id)]) > value);
    if (after <= 0) refuse('invalid_dimension', 'The edited extent is outside its room edge.');
    const point = cleanPoint(pointAt(frame, value));
    const id = createId();
    list.splice(indexOf(ids[after]), 0, { vertex: { id, ...point }, back: point, run: false });
    ids.splice(after, 0, id);
  }

  const lineEntries = ids.map((id) => list[indexOf(id)]);
  const low = atStation(startEnd) ? startEnd.station : -Infinity;
  const high = atStation(endEnd) ? endEnd.station : Infinity;
  const removed = new Set();
  for (const entry of lineEntries) {
    const value = station(entry);
    if (value > low + SAME && value < high - SAME) entry.run = true;
  }
  // `shift` ends: vertices at or beyond the new jog station leave the line; the jog's corner takes
  // the place of one at the station (and its cut, if any).
  const leave = (entry, top) => {
    removed.add(entry.vertex.id);
    if (entry.vertex.editingCutId && !top.vertex.editingCutId)
      top.vertex = { ...top.vertex, editingCutId: entry.vertex.editingCutId };
  };
  if (startEnd.type === 'shift' && startEnd.station != null)
    for (const entry of lineEntries.slice(1, -1))
      if (station(entry) < startEnd.station + SAME) leave(entry, lineEntries[0]);
  if (endEnd.type === 'shift' && endEnd.station != null)
    for (const entry of lineEntries.slice(1, -1))
      if (station(entry) > endEnd.station - SAME) leave(entry, lineEntries.at(-1));

  for (const entry of lineEntries) {
    if (!entry.run) continue;
    const value = station(entry);
    const point =
      bend && Math.abs(value - bend.station) <= SAME
        ? bend.point
        : mapAt(Boolean(bend) && value > bend.station)(entry.back);
    entry.vertex = { ...entry.vertex, ...cleanPoint(point) };
  }

  // G4b: a contact's end inside the run (an automatic station) follows the other room's corner
  // along the line (`end.follow`, face drags only), and is read back where it now lies.
  const follows = [
    [startEnd, false],
    [endEnd, true],
  ].filter(([end]) => end.follow && !plan.map);
  for (const [end, atEnd] of follows) {
    const at = atEnd ? plan.to : plan.from;
    const entry = lineEntries.find((item) => Math.abs(station(item) - at) <= SAME);
    if (!entry?.run || !entry.vertex.physicalBoundaryId || entry.vertex.editingCutId) continue;
    const point = plus(entry.vertex, {
      x: frame.tangent.x * end.follow,
      y: frame.tangent.y * end.follow,
    });
    entry.vertex = { ...entry.vertex, ...cleanPoint(point) };
    entry.back = unmapAt(atEnd)(entry.vertex);
  }

  // Each end reconnects on the stretch's working state (`stretch-ends.js`).
  const jogs = [];
  const stretch = {
    room,
    plan,
    createId,
    frame,
    list,
    lineEntries,
    removed,
    jogs,
    oldEdges,
    mapAt,
    unmapAt,
    movedFrameAt,
    onMovedLine,
    station,
    indexOf,
    atStation,
  };
  reconnectEnd(stretch, startEnd, false);
  reconnectEnd(stretch, endEnd, true);
  // The room's own corner passed the point where the stretch bends, between two shared walls: the
  // second would be drawn on the first's line. (A cut passed retires instead, decision I3.)
  const isBend = (entry) => bend && Math.abs(station(entry) - bend.station) <= SAME;
  const passed = lineEntries.find((entry) => isBend(entry) && removed.has(entry.vertex.id));
  if (passed && !passed.vertex.editingCutId)
    refuse('invalid_room_geometry', outlineRefusal('edit', 'A room edge has collapsed.'));
  list = list.filter((entry) => !removed.has(entry.vertex.id));
  list = mergeCollapsed(list, room, jogs);

  const vertices = list.map((entry) => entry.vertex);
  const problem = polygonIssue(vertices);
  if (problem || Math.sign(signedArea(vertices)) !== Math.sign(signedArea(room.vertices)))
    refuse('invalid_room_geometry', outlineRefusal('edit', problem));
  const lengths = new Map([...oldEdges].map(([id, edge]) => [id, edge.frame?.length ?? 0]));
  // The stretch's ends where they now read back (a followed end moved along the line).
  const followed = {
    ...plan,
    from: plan.from + (plan.map ? 0 : startEnd.follow || 0),
    to: plan.to + (plan.map ? 0 : endEnd.follow || 0),
  };
  return { edges: rebuildEdges(room, list, oldEdges, jogs, followed, createId), lengths };
}
