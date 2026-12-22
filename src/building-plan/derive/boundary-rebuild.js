import { SAME, along, lineFrame, offset } from './grid.js';

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [{ code, message }] });
};
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The vertex lay straight on a line of the room before the edit. */
function layStraight(room, id) {
  const { vertices } = room;
  const index = vertices.findIndex((vertex) => vertex.id === id);
  if (index < 0) return false;
  const [before, after] = [index - 1, index + 1].map((i) => vertices.at(i % vertices.length));
  const line = lineFrame(before, after);
  if (!line || Math.abs(offset(line, vertices[index])) > SAME) return false;
  const reach = along(line, vertices[index]);
  return reach > 0 && reach < line.length;
}

/**
 * A room's corner lands on an automatic station that lay straight on its line (where another
 * room's wall ends): the corner stays, and the station goes (chunk 6). A bend where a slanted
 * shared wall ends is a station too, but the line turns there: it stays (G4), as does a Split
 * point, and the corner a drag made for a step has no claim.
 */
const cornerStays = (room, kept, gone) =>
  Boolean(kept.physicalBoundaryId) &&
  ![kept.editingCutId, gone.editingCutId, gone.physicalBoundaryId].some(Boolean) &&
  room.vertices.some((vertex) => vertex.id === gone.id) &&
  layStraight(room, kept.id);

/**
 * Drop zero-length edges: a moved vertex that lands on its neighbour merges into it. `room`: as
 * before the edit; `jogs`: the edit's, renamed with a vertex that goes by its neighbour's name.
 */
export function mergeCollapsed(list, room, jogs) {
  for (let i = 0; i < list.length && list.length > 3; ) {
    const next = (i + 1) % list.length;
    if (gap(list[i].vertex, list[next].vertex) > SAME) {
      i++;
      continue;
    }
    // Keep the vertex that did not move, and any explicit cut. A kept stationary vertex now also
    // ends the moved line: it is read back on the old line for the run's edge.
    const [keep, drop] = list[i].run && !list[next].run ? [next, i] : [i, next];
    const [kept, gone] = [list[keep], list[drop]];
    if (cornerStays(room, kept.vertex, gone.vertex)) {
      const station = kept.vertex.id;
      kept.vertex = { ...gone.vertex, x: kept.vertex.x, y: kept.vertex.y };
      for (const jog of jogs) jog.ids = jog.ids.map((id) => (id === station ? gone.vertex.id : id));
    }
    if (gone.vertex.editingCutId && !kept.vertex.editingCutId)
      kept.vertex = { ...kept.vertex, editingCutId: gone.vertex.editingCutId };
    if (gone.run && !kept.run) {
      kept.out = kept.out || kept.back;
      kept.back = gone.back;
      kept.run = true;
    }
    list.splice(drop, 1);
    if (drop < i) i--;
  }
  return list;
}

/**
 * New edges from consecutive vertices, with provenance: a jog, or the old edge whose line holds
 * both ends' old positions (run edges are read back on the old line, other edges where they are).
 */
export function rebuildEdges(room, list, oldEdges, jogs, plan, createId) {
  const provenance = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const b = list[(i + 1) % list.length];
    const pair = [a.vertex.id, b.vertex.id];
    const jog = jogs.find((entry) => entry.ids[0] === pair[0] && entry.ids[1] === pair[1]);
    if (jog) {
      provenance.push({
        startId: pair[0],
        endId: pair[1],
        jog: true,
        replaces: jog.replaces ?? null,
        reversed: jog.reversed ?? null,
        end: jog.end,
      });
      continue;
    }
    // A run edge is read back on the old line; any other edge where its ends lie (a slid corner
    // or a slid continuation vertex at its new place on the old edge's line).
    const run = a.run && b.run;
    const [p, q] = run ? [a.back, b.back] : [a.out || a.back, b.out || b.back];
    let best = null;
    let nearest = null;
    for (const edge of oldEdges.values()) {
      if (!edge.frame) continue;
      if (Math.abs(offset(edge.frame, p)) > SAME || Math.abs(offset(edge.frame, q)) > SAME)
        continue;
      const [from, to] = [along(edge.frame, p), along(edge.frame, q)];
      if (to - from <= SAME) continue;
      const shared = Math.min(to, edge.frame.length) - Math.max(from, 0);
      if (!nearest || nearest.shared < shared) nearest = { edge, from, to, shared };
      if (shared < -SAME || (best && best.shared >= shared)) continue;
      best = { edge, from, to, shared };
    }
    const stations = run ? [along(plan.line.frame, p), along(plan.line.frame, q)] : null;
    // A stretch regained past the stretch's end (a closed return along another wall, the end
    // followed along the line, G4b) may read back past the old line's end: the nearest edge there.
    const regained =
      stations &&
      (Math.min(...stations) >= plan.to - SAME || Math.max(...stations) <= plan.from + SAME);
    if (!best && regained) best = nearest;
    if (!best)
      refuse(
        'invalid_room_geometry',
        'This edit would break the room outline. Try a smaller move.'
      );
    provenance.push({
      startId: pair[0],
      endId: pair[1],
      edgeId: best.edge.id,
      from: best.from,
      to: best.to,
      // A turned stretch also stretches: new stations are old ones times this ratio.
      ratio: run && plan.map ? gap(a.vertex, b.vertex) / (best.to - best.from) : 1,
      moved: run,
      extension: !stations
        ? null
        : Math.max(...stations) <= plan.from + SAME
          ? 'start'
          : Math.min(...stations) >= plan.to - SAME
            ? 'end'
            : null,
    });
  }
  // Each old edge's ID stays with one part: the preferred one (the moved part of `preferMoved`
  // edges, the staying part with `preferStaying`), else the part covering most of it.
  const keeper = new Map();
  for (const entry of provenance) {
    if (entry.jog) continue;
    const length =
      Math.min(entry.to, oldEdges.get(entry.edgeId).frame.length) - Math.max(entry.from, 0);
    const preferred =
      (plan.preferMoved?.includes(entry.edgeId) && entry.moved) ||
      (plan.preferStaying && !entry.moved);
    const rank = (preferred ? 1e9 : 0) + length;
    if (!keeper.has(entry.edgeId) || keeper.get(entry.edgeId).rank < rank)
      keeper.set(entry.edgeId, { entry, rank });
  }
  const result = new Map();
  const used = new Set();
  for (const entry of provenance) {
    let id;
    if (entry.jog && entry.replaces && !used.has(entry.replaces)) id = entry.replaces;
    else if (!entry.jog && keeper.get(entry.edgeId).entry === entry) id = entry.edgeId;
    else id = createId();
    used.add(id);
    entry.id = id;
    result.set(id, entry);
  }
  room.vertices = list.map((entry) => entry.vertex);
  room.edges = provenance.map(({ id, startId, endId }) => ({ id, startId, endId }));
  return result;
}
