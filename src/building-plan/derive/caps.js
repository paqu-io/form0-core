import { copyBuildingPlanData as copy, equalValue } from '../model.js';
import { buildingPlanMaterialCovered, clear, halfPlane, triangles } from '../footprints.js';
import { boundsOf } from '../geometry.js';
import { SAME, bends, pointAt } from './grid.js';
import { stripWidth } from './strip-width.js';
import {
  coverScraps,
  endsAtBend,
  insideSharedEnd,
  movedWithWall,
  stretchesInLine,
  wallGoesOn,
  wasCapOf,
} from './covered-stretches.js';
import { pieceMaterial } from './material.js';
import { convexPolygonOps as ops } from './polygon-ops.js';

const ANSWER_KEYS = ['values', 'overrides', 'providerOverrides'];
// F4′: a cap lies inside its source's material and has no thickness or height of its own.
const PHYSICAL = ['wall_thickness', 'wall_height'];
const answers = (owner, key) =>
  key === 'overrides'
    ? Object.fromEntries(
        Object.entries(owner?.overrides || {}).filter(([name]) => !PHYSICAL.includes(name))
      )
    : owner?.[key] || {};
const hasRows = (owner) => Object.values(owner?.repeatable || {}).some((rows) => rows?.length);
const hasAnswers = (owner) => ANSWER_KEYS.some((key) => Object.keys(answers(owner, key)).length);

/**
 * A stretch's subject loses nothing when it becomes a cap of `source`: it has no answers or
 * records, or the same answers as the source. Thickness and height answers do not count (F4′): a
 * cap has neither of its own.
 *
 * `facing`, when given: `{roomId, roomOf(owner, side)}`, the cap's room and the room a side faced
 * before the edit (null for the outside, undefined when unknown). A side that faced another room
 * does not count: it starts from its defaults anyway (`side-resets.js`). The stretch's side towards
 * the room is compared with the source's side towards it, the other with the other. Without it,
 * or when the source's sides' rooms are unknown, sides are matched by their answers alone.
 */
export function sameCapAnswers(subject, source, facing) {
  if (!subject) return true;
  const roomOf = (owner, side) => (facing ? facing.roomOf(owner, side) : undefined);
  const leaves = (side) => {
    const room = roomOf(subject, side);
    return room != null && room !== facing.roomId;
  };
  const sides = (subject.sides || []).filter((side) => !leaves(side));
  const owners = [subject, ...sides];
  if (owners.some(hasRows)) return false;
  if (!owners.some(hasAnswers)) return true;
  const same = (a, b) => ANSWER_KEYS.every((key) => equalValue(answers(a, key), answers(b, key)));
  if (!same(subject, source)) return false;
  const others = source?.sides || [];
  const towards = (owner, side) => roomOf(owner, side) === facing.roomId;
  const paired = Boolean(facing) && others.some((other) => towards(source, other));
  const counterparts = (side) =>
    !paired || roomOf(subject, side) === undefined
      ? others
      : others.filter((other) => towards(source, other) === towards(subject, side));
  return sides.filter(hasAnswers).every((side) => counterparts(side).some((o) => same(side, o)));
}

/** A side of `subject` faced a room other than the cap's (`facing`): the edit buried a wall. */
const leftAnotherRoom = (subject, facing) =>
  (subject?.sides || []).some((side) => {
    const room = facing.roomOf(subject, side);
    return room != null && room !== facing.roomId;
  });

/**
 * What a buried stretch loses as a cap (point 2): its whole wall's answers and its sides' answers
 * that differ from the source's (the side towards the room against the source's side towards it),
 * and its records. A side that left its room is not listed: it starts from its defaults anyway.
 *
 * @returns {Array<{scope: 'wall'|'side', roomId?: string|null, property?: string,
 *   value?: *, collection?: string, count?: number}>}
 */
export function lostCapAnswers(subject, source, facing) {
  const lost = [];
  const list = (owner, other, where) => {
    for (const key of ANSWER_KEYS)
      for (const [property, value] of Object.entries(answers(owner, key))) {
        if (other && equalValue(answers(other, key)[property], value)) continue;
        if (!lost.some((entry) => entry.property === property && entry.roomId === where.roomId))
          lost.push({ ...where, property, value: copy(value) });
      }
    for (const [collection, rows] of Object.entries(owner.repeatable || {}))
      if (rows?.length) lost.push({ ...where, collection, count: rows.length });
  };
  list(subject, source, { scope: 'wall' });
  const towards = (owner, side) => facing.roomOf(owner, side) === facing.roomId;
  for (const side of subject.sides || []) {
    const room = facing.roomOf(subject, side);
    if (room != null && room !== facing.roomId) continue;
    const twin = (source?.sides || []).find(
      (other) => towards(source, other) === towards(subject, side)
    );
    list(side, twin, { scope: 'side', roomId: room ?? null });
  }
  return lost;
}

/**
 * What a wall left with no piece loses (queue item 1, 2026-12-15): all it holds, as no other wall
 * stands for it. The whole wall's answers (its thickness and height included) and records, then
 * each side's, worded by the room the side faced (`roomOf(side)`: a room ID, null outside).
 *
 * @returns {Array<{scope: 'wall'|'side', roomId?: string|null, property?: string,
 *   value?: *, collection?: string, count?: number}>}
 */
export function heldWallAnswers(subject, roomOf) {
  const lost = [];
  const list = (owner, where) => {
    for (const key of ANSWER_KEYS)
      for (const [property, value] of Object.entries(owner?.[key] || {}))
        lost.push({ ...where, property, value: copy(value) });
    for (const [collection, rows] of Object.entries(owner?.repeatable || {}))
      if (rows?.length) lost.push({ ...where, collection, count: rows.length });
  };
  list(subject, { scope: 'wall' });
  for (const side of subject.sides || [])
    list(side, { scope: 'side', roomId: roomOf(side) ?? null });
  return lost;
}

/** The piece's band: from its room face outward by its width. */
function bandOf(line, from, to, width) {
  const out = line.outward * width;
  return [
    pointAt(line.frame, from),
    pointAt(line.frame, to),
    pointAt(line.frame, to, out),
    pointAt(line.frame, from, out),
  ];
}

/**
 * The band without its part over the next wall's run (chunk 6, 2026-12-22): where the room's line
 * bends (less than 45 degrees), the two walls' outer faces cross, and past the next wall's square
 * end stands that wall. Counted as this stretch's own, a scrap there (12 by 1.4 mm at 6.8 degrees)
 * made a wall of a stretch beside a slanted shared wall whose next wall ends at the other room's.
 */
function withoutNextRun(band, line, from, to, lines) {
  const own = lines
    .filter((entry) => entry.roomId === line.roomId)
    .sort((a, b) => a.index - b.index);
  let rest = band;
  for (const [step, reaches] of [
    [-1, from <= SAME],
    [1, to >= line.frame.length - SAME],
  ]) {
    const next = own[(own.indexOf(line) + step + own.length) % own.length];
    if (!reaches || !bends(line, next)) continue;
    const { frame } = next;
    const corner = pointAt(frame, step > 0 ? 0 : frame.length);
    rest = halfPlane(
      rest,
      corner,
      { x: corner.x + frame.normal.x, y: corner.y + frame.normal.y },
      step
    );
  }
  return rest;
}

const onLine = (entry, line) => entry.roomId === line.roomId && entry.index === line.index;

/** An opening of the subject lies on this stretch of the line. */
function hostsOpening(primary, piece, line) {
  const subject = primary.subjects.get(piece.subjectId);
  for (const opening of subject?.openings || []) {
    const anchor = primary.anchors.find((entry) => entry.faceId === opening.faceId);
    const edge = anchor && line.edges.find((entry) => entry.id === anchor.edgeId);
    if (!edge || anchor.roomId !== line.roomId) continue;
    const start = edge.from + opening.from;
    if (Math.min(start + opening.width, piece.line.to) - Math.max(start, piece.line.from) > SAME)
      return true;
  }
  return false;
}

/**
 * Caps (decision F4, variant C2). An exterior remainder of a room line, a stretch that is not the
 * whole line, is a cap when its own wall material lies wholly inside the other walls' material: it
 * has no row and its source supplies the material. Coverage ignores openings (an opening is a hole
 * in a wall, not a missing wall). A remainder stays a wall when it hosts an opening, ends at an
 * explicit cut inside its line, or carries answers that differ from its source's (`sameCapAnswers`:
 * a side that left its room does not count) and that no wall goes on with (`wallGoesOn`). A whole
 * room line, such as a jog, is always a wall.
 *
 * A strip inside a slanted shared wall's own end is one too (`insideSharedEnd`): that wall ends
 * square, short of the corner.
 *
 * One whose own material is only a scrap is one too (`coverScraps`).
 *
 * A band's part inside its own room's clear space is no wall's material: at an oblique concave
 * corner the band's square end crosses into the room (on a square plan it never does). At a bend the
 * other way, its part over the next wall's run is that wall's (`withoutNextRun`).
 *
 * The source is the piece next to the cap on the same line whose material covers more of it; a
 * covered stretch whose only neighbours on its line are caps takes the source of the cap next to
 * it (a run of caps in line has one source). A stretch in line with an outside wall it adds
 * nothing to is part of that wall (`joins`, `stretchesInLine`): the write-back joins it.
 *
 * @returns {{pieces: Array<Object>, caps: Array<Object>}} Pieces without the caps; caps as
 *   `{roomId, index, from, to, source, sourceId, subjectId, joins?}` (`subjectId`: the stretch's
 *   former subject, retired in favour of the source on write-back).
 */
export function separateCaps(primary, pieces, lines) {
  const { leftovers: kept = null } = primary;
  const lineOf = (entry) => lines.find((line) => onLine(entry, line));
  const widest = Math.max(0, ...pieces.map((piece) => piece.width || 0));
  const candidates = [];
  for (const piece of pieces) {
    if (piece.partition || piece.exposure !== 'exterior' || !(piece.width > 0)) continue;
    const line = lineOf(piece.line);
    const { from, to } = piece.line;
    const atStart = from <= SAME;
    const atEnd = to >= line.frame.length - SAME;
    if ((atStart && atEnd) || to - from > 2 * widest + SAME) continue;
    const innerCut = line.cuts.some(
      (cut) =>
        (Math.abs(cut.station - from) <= SAME && !atStart) ||
        (Math.abs(cut.station - to) <= SAME && !atEnd)
    );
    if (innerCut || hostsOpening(primary, piece, line)) continue;
    const width = stripWidth(piece, pieces);
    const band = withoutNextRun(bandOf(line, from, to, width), line, from, to, lines);
    candidates.push({ piece, line, band });
  }
  if (!candidates.length) return { pieces, caps: [] };

  // Only the material that reaches a candidate's band: the rest of the floor covers none of it.
  for (const candidate of candidates) candidate.box = boundsOf(candidate.band);
  const near = (polygon) => {
    const box = boundsOf(polygon);
    return candidates.some((candidate) => !clear(box, candidate.box));
  };
  const { byPiece } = pieceMaterial(
    { rooms: primary.rooms, partitions: primary.partitions },
    { pieces, caps: [] },
    { near, kept }
  );
  const spaces = new Map();
  const ownSpace = (roomId) => {
    if (!spaces.has(roomId)) {
      const room = primary.rooms.find((entry) => entry.id === roomId);
      const shape = kept?.shapeOf(room) ?? {};
      shape.triangles ??= triangles(room.vertices);
      spaces.set(roomId, shape.triangles);
    }
    return spaces.get(roomId);
  };
  const material = pieces.flatMap((piece) =>
    (byPiece.get(piece) || []).map((polygon) => ({ piece, polygon, box: boundsOf(polygon) }))
  );
  const materialBeside = ({ line, box }, excluded) => [
    ...ownSpace(line.roomId),
    ...material
      .filter((entry) => !excluded.has(entry.piece) && !clear(entry.box, box))
      .map(({ polygon }) => polygon),
  ];
  const covered = (candidate, excluded) => {
    const beside = materialBeside(candidate, excluded);
    const workOut = () => buildingPlanMaterialCovered(candidate.band, beside);
    return kept ? kept.isCovered(candidate.band, beside, workOut) : workOut();
  };
  // First against the walls that are not candidates; a candidate left a wall may then cover
  // another one.
  const all = new Set(candidates.map((candidate) => candidate.piece));
  for (const candidate of candidates) candidate.covered = covered(candidate, all);
  const first = new Set(candidates.filter((c) => c.covered).map((c) => c.piece));
  if (first.size < candidates.length)
    for (const candidate of candidates)
      if (!candidate.covered)
        candidate.covered = covered(candidate, new Set([...first, candidate.piece]));

  for (const candidate of candidates)
    candidate.covered ||= insideSharedEnd(candidate.piece, candidate.line, pieces, lines);
  coverScraps(candidates, { pieces, lines, materialBeside, ops });

  const caps = [];
  const capped = new Map();
  const overlap = (piece, band) =>
    ops.area([band]) -
    ops.area(
      (byPiece.get(piece) || []).reduce(
        (rest, clip) => rest.flatMap((part) => ops.difference(part, [clip])),
        [band]
      )
    );
  const isCovered = (other) => candidates.some((entry) => entry.piece === other && entry.covered);
  // The wall whose material covers most of a band: the one a buried stretch now lies inside.
  const covering = (piece, band) =>
    pieces
      .filter((other) => other !== piece && other.subjectId && !isCovered(other))
      .map((other) => ({ other, area: overlap(other, band) }))
      // None when no wall's own material overlaps it (a corner's material): "other walls".
      .filter((entry) => entry.area > SAME * SAME)
      .sort((a, b) => b.area - a.area)[0]?.other.subjectId ?? null;
  const facingOf = (roomId) => ({
    roomId,
    roomOf: (_, side) => primary.previousSideRooms?.get(side.id),
  });
  const capAs = ({ piece, line }, source, more) => {
    capped.set(piece, source);
    caps.push({
      roomId: line.roomId,
      index: line.index,
      from: piece.line.from,
      to: piece.line.to,
      source,
      sourceId: source.subjectId,
      subjectId: piece.subjectId,
      ...more,
    });
  };
  const open = new Set(candidates.filter((candidate) => candidate.covered));
  const subjectOf = (piece) => primary.subjects.get(piece.subjectId);
  const alike = (piece, wall) =>
    sameCapAnswers(subjectOf(piece), subjectOf(wall), facingOf(piece.line.roomId));
  const walls = pieces.filter((piece) => !isCovered(piece));
  const partOf = (piece, wall) =>
    alike(piece, wall) || movedWithWall(primary, lineOf(piece.line), piece, walls);
  // Beside a bend, a shared wall that faces outside again takes back the sliver past its old end.
  const takenBack = (piece, wall) =>
    endsAtBend(piece, lineOf(piece.line), lines) &&
    leftAnotherRoom(subjectOf(wall), facingOf(piece.line.roomId));
  const inLine = stretchesInLine(
    [...open].map((candidate) => candidate.piece),
    pieces,
    (piece, wall) =>
      partOf(piece, wall) &&
      (!wasCapOf(primary, lineOf(piece.line), piece, wall) || takenBack(piece, wall))
  );
  // A stretch whose wall goes on elsewhere loses nothing, whatever that wall holds.
  const losesNothing = (piece, source) => wallGoesOn(piece, walls) || alike(piece, source);
  for (const candidate of [...open]) {
    if (!inLine.has(candidate.piece)) continue;
    capAs(candidate, inLine.get(candidate.piece), { joins: true });
    open.delete(candidate);
  }
  // The first pass takes the walls next to it on its line (each stretch on its own); later passes
  // the source of a cap next to it, as the caps stood when the pass began, until none changes.
  for (let pass = 0, changed = true; changed; pass++) {
    changed = false;
    const known = new Map(pass ? capped : []);
    for (const candidate of [...open]) {
      const { piece, line, band } = candidate;
      const options = pieces
        .filter(
          (other) =>
            other !== piece &&
            other.lines.some(
              (entry) =>
                onLine(entry, line) &&
                (Math.abs(entry.to - piece.line.from) <= SAME ||
                  Math.abs(entry.from - piece.line.to) <= SAME)
            )
        )
        .flatMap((other) =>
          known.has(other) ? [known.get(other)] : isCovered(other) ? [] : [other]
        );
      const source = options
        .map((other) => ({ other, area: overlap(other, band) }))
        .sort(
          (a, b) =>
            b.area - a.area ||
            b.other.line.to - b.other.line.from - (a.other.line.to - a.other.line.from)
        )[0]?.other;
      if (!source) continue;
      open.delete(candidate);
      const own = subjectOf(piece);
      const facing = facingOf(line.roomId);
      let lost = null;
      if (!losesNothing(piece, source)) {
        // Point 2 (2026-12-14): a stretch this edit buried (another room faced it) is a cap all
        // the same, and the session asks before its own answers go. One already outside before
        // the edit stays a wall (C2).
        if (!leftAnotherRoom(own, facing)) continue;
        lost = lostCapAnswers(own, subjectOf(source), facing);
      }
      changed = true;
      capAs(
        candidate,
        source,
        lost && {
          lost,
          label: own.values?.wall_label || own.autoLabel || null,
          coveringId: covering(piece, band),
        }
      );
    }
  }
  return { pieces: pieces.filter((piece) => !capped.has(piece)), caps };
}
