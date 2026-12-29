import { cleanPoint, isPoint, outlineRefusal, polygonIssue } from '../geometry.js';
import { SAME, along, lineFrame, offset } from './grid.js';
import { deriveBuildingPlanPieces } from './pieces.js';
import { signedArea } from './room-lines.js';
import { editRuns, prepareEnds } from './run-edits.js';
import { cornerNeighbourRuns } from './corner-neighbours.js';
import { cornerRun } from './corner-run.js';
import { dropPassedStations, snapStations, stationsBetweenShared } from './corner-stations.js';
import { bendAfterTurn, dropPassedByBend } from './corner-bends.js';
import { bendBesideTurned } from './turned-contact-end.js';
import { openingsOnTurned, placeOnTurned } from './turned-openings.js';
import { nameOf } from '../wall-children.js';
import { isHeldWhole, keepHeldWhole } from './wall-beam-ends.js';
import { openingPart, refusalError, said } from '../refusal-words.js';

const refuse = (code, message, details = {}) => {
  throw refusalError(code, message, details);
};
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The plane map of a corner drag on one side: the run turns about its fixed end and stretches so
 * the corner reaches `point`; points beside the run keep their distance from it. A bend at the
 * fixed end may go to `bend` (`bendAfterTurn`). `keep` turns a point without the stretch: it keeps
 * its distance from the fixed end.
 */
function turnMap(fixed, corner, point, bend) {
  const before = lineFrame(fixed, corner);
  const after = lineFrame(bend || fixed, point);
  if (!before || !after)
    refuse('invalid_room_geometry', 'This corner would collapse a wall. Try a smaller move.');
  const scale = after.length / before.length;
  const place = (frame, station, distance) => ({
    x: frame.start.x + frame.tangent.x * station + frame.normal.x * distance,
    y: frame.start.y + frame.tangent.y * station + frame.normal.y * distance,
  });
  return {
    map: (p) => place(after, along(before, p) * scale, offset(before, p)),
    unmap: (p) => place(before, along(after, p) / scale, offset(after, p)),
    keep: (p) => place(after, along(before, p), offset(before, p)),
  };
}

/** The corner moves along the run's own line: the line keeps its place, only its length changes. */
function keepsLine(fixed, corner, point) {
  const before = lineFrame(fixed, corner);
  return Math.abs(offset(before, point)) <= SAME && along(before, point) > SAME;
}

/**
 * An anchor or opening span on an edge whose ends moved: kept from the end that stayed (or in
 * proportion when both moved); a span reaching an end that moved follows that end.
 */
function respan(from, to, length, next, startFixed, endFixed, follow = false) {
  let span;
  if (startFixed) span = [from, to];
  else if (endFixed) span = [next - (length - from), next - (length - to)];
  else span = [(from * next) / length, (to * next) / length];
  if (follow && from <= SAME) span[0] = 0;
  if (follow && to >= length - SAME) span[1] = next;
  return span;
}

/**
 * `move_corner` on the derived core (decision F8): the corner moves to `point`; on each side its
 * run (through automatic stations to the next corner or cut) turns about the run's fixed end.
 * A neighbour sharing a run keeps the shared wall: its facing stretch moves to the new parallel
 * line, its corner is where its own lines meet, and where its line goes on it makes a local
 * return. No widening and no seating: contacts form only where gaps are exact.
 *
 * A typed run, rise or angle (`slope-commands.js`) adds `keepsBend`, when the end it keeps is a
 * bend, and `towards`, where the corner is going when this is only the first of its two steps. The
 * session adds `edgesOnly` when a shared wall can't turn whole with the point where it ends.
 * `known`: the floor's pieces before the edit, only read, when they are.
 *
 * @returns {{result: Object, preferredRoomIds: string[]}}
 */
export function moveCorner(primary, operation, { createId, specifications, derived: known }) {
  const room = primary.rooms.find((entry) => entry.id === operation.roomId);
  const index = room ? room.vertices.findIndex((v) => v.id === operation.vertexId) : -1;
  if (index < 0 || !isPoint(operation.point))
    refuse('invalid_corner', 'Choose an existing room corner and a finite position.');
  const all = primary.rooms.map((entry) => entry.id);
  const corner = room.vertices[index];
  if (gap(corner, operation.point) <= SAME) return { result: {}, preferredRoomIds: all };
  const derived = known || deriveBuildingPlanPieces(primary, specifications);
  const { point, edgesOnly } = operation;
  const drag = { derived, room, index, point, edgesOnly };
  const sides = [cornerRun(drag, 1), cornerRun(drag, -1)].map((run) => {
    const side = { ...run, keepsLine: keepsLine(run.fixed, corner, operation.point) };
    const bend =
      bendAfterTurn(derived, room, side, operation.point) ||
      (operation.keepsBend ? null : bendBesideTurned(derived, room, side, operation.point));
    const { towards } = operation;
    return { ...side, bend, towards, ...turnMap(run.fixed, corner, operation.point, bend) };
  });

  const runs = cornerNeighbourRuns(derived, room, sides);
  const between = stationsBetweenShared(derived, room);
  prepareEnds(derived, runs, primary.subjects);
  const places = openingsOnTurned(primary, { room, sides, runs });

  for (const side of sides) if (side.bend) dropPassedByBend(primary, room, side);

  // The corner's own room: its runs turn; rows and openings keep their place from the end that
  // stayed. On a side whose line keeps its place, stations stay (or leave once passed).
  const lengths = new Map();
  const ends = (current) =>
    new Map(
      current.edges.map((edge) => [
        edge.id,
        [edge.startId, edge.endId].map((id) => current.vertices.find((v) => v.id === id)),
      ])
    );
  const before = ends(room);
  const outline = room.vertices;
  const moved = new Map();
  for (const side of sides)
    for (const id of side.keepsLine ? [] : side.ids.slice(1, -1))
      moved.set(id, side.map(room.vertices.find((v) => v.id === id)));
  for (const { fixed, bend } of sides) if (bend) moved.set(fixed.id, bend);
  moved.set(corner.id, operation.point);
  room.vertices = room.vertices.map((v) =>
    moved.has(v.id) ? { ...v, ...cleanPoint({ x: moved.get(v.id).x, y: moved.get(v.id).y }) } : v
  );
  for (const side of sides)
    if (side.keepsLine) dropPassedStations(primary, room, side, operation.point);
  const problem = polygonIssue(room.vertices);
  const turned = signedArea(room.vertices);
  if (problem || Math.sign(turned) !== Math.sign(signedArea(outline)))
    refuse('invalid_room_geometry', outlineRefusal('corner', problem));
  const after = ends(room);
  for (const [id, [p, q]] of before) {
    if (!after.has(id)) continue;
    const [p2, q2] = after.get(id);
    lengths.set(id, [gap(p, q), gap(p2, q2), gap(p, p2) <= 1e-12, gap(q, q2) <= 1e-12]);
  }
  respanRoom(primary, room, lengths, places);

  editRuns(
    primary,
    derived,
    runs.filter((run) => !run.stationary),
    { x: 0, y: 0 },
    { createId, specifications }
  );
  primary.contactWidths = [];
  snapStations(primary, room, sides, specifications, between);
  placeOnTurned(primary, places);
  const edited = new Set([room.id, ...runs.map((run) => run.roomId)]);
  return { result: {}, preferredRoomIds: all.filter((id) => !edited.has(id)) };
}

/**
 * Anchors and openings on the corner room's edges after its runs turned. The openings in `places`
 * get theirs once the walls around them have settled (`placeOnTurned`): not refused here.
 */
function respanRoom(primary, room, lengths, places) {
  for (const anchor of primary.anchors) {
    if (anchor.roomId !== room.id) continue;
    const [length, next, startFixed, endFixed] = lengths.get(anchor.edgeId);
    const ends = [anchor.from, anchor.to ?? length, length, next, startFixed, endFixed];
    const [from, to] = respan(...ends, true);
    // The stretch it gained by following an end that moved away (`lengthened-rows.js`).
    const [plainFrom, plainTo] = respan(...ends);
    const followed = [
      [from, plainFrom],
      [plainTo, to],
    ].filter(([x, y]) => y - x > SAME);
    if (followed.length) anchor.followed = followed;
    if (anchor.to != null) [anchor.from, anchor.to] = [from, to];
  }
  const first = new Map();
  for (const anchor of primary.anchors)
    if (!first.has(anchor.faceId)) first.set(anchor.faceId, anchor);
  for (const subject of primary.subjects.values())
    for (const opening of subject.openings || []) {
      const anchor = first.get(opening.faceId);
      if (anchor?.roomId !== room.id) continue;
      const [length, next, startFixed, endFixed] = lengths.get(anchor.edgeId);
      // A beam held over its whole row stays over it, however much shorter (G36).
      if (isHeldWhole(opening)) {
        keepHeldWhole(opening, anchor.from, anchor.to ?? next);
        continue;
      }
      const [from, to] = respan(
        opening.from,
        opening.from + opening.width,
        length,
        next,
        startFixed,
        endFixed
      );
      const start = startFixed || endFixed ? from : (from + to - opening.width) / 2;
      if (!places.has(opening) && (start < -SAME || start + opening.width > next + SAME))
        // Named, so the session offers its removal, as for a face drag (G23).
        refuse(
          'opening_crosses_edit_boundary',
          said('{opening} crosses this wall edit. Move it or split a different portion.', {
            opening: openingPart(opening),
          }),
          { subject: { type: opening.type, id: opening.id }, openingIds: [opening.id] }
        );
      opening.from = start;
    }
}
