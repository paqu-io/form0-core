import { renewBuildingPlanRowIdentities } from '../custom-rows.js';
import { copyBuildingPlanData as copy, equalValue } from '../model.js';
import { SAME } from './grid.js';
import { pieceAnchors, subjectTangent } from './subject-joins.js';
import { rowTangent } from './frames.js';
import { heldWallAnswers, sameCapAnswers } from './caps.js';
import { previousSideRoom } from './side-resets.js';
import { nameOf } from '../wall-children.js';
import { divideBeamsOnPieces } from './beam-divisions.js';
import { bandOf, heldBandValues } from '../band-rows.js';
import { openingPart, refusalError, said, wallPart } from '../refusal-words.js';

const refuse = (code, message, details = {}) => {
  throw refusalError(code, message, details);
};

/** The room-line span of a position anchored to a row: `from` metres from its edge start. */
export function anchoredSpan(context, faceId, from, width) {
  const anchor = context.anchorByFace.get(faceId);
  const located = anchor && context.edgeLine.get(`${anchor.roomId}:${anchor.edgeId}`);
  if (!located) return null;
  const start = located.edge.from + from;
  return { key: `${anchor.roomId}:${located.line.index}`, from: start, to: start + width };
}

const entryOn = (piece, key) => piece.lines.find((e) => `${e.roomId}:${e.index}` === key);

/** Host piece of each opening; an opening may not cross a piece boundary. */
function placeOpenings(context, subject, pieces) {
  const placed = new Map();
  for (const opening of subject.openings) {
    const span = anchoredSpan(context, opening.faceId, opening.from, opening.width);
    const subjectRef = { type: opening.type, id: opening.id };
    if (!span) {
      context.issues.push({ code: 'unanchored_opening', subject: subjectRef });
      placed.set(opening.id, pieces[0]);
      continue;
    }
    const host = pieces.find((piece) => {
      const entry = entryOn(piece, span.key);
      return entry && entry.from - SAME <= span.from && span.to <= entry.to + SAME;
    });
    if (host) {
      placed.set(opening.id, host);
      continue;
    }
    const crossed = pieces.some((piece) => {
      const entry = entryOn(piece, span.key);
      return entry && Math.min(entry.to, span.to) - Math.max(entry.from, span.from) > SAME;
    });
    if (crossed)
      refuse(
        'opening_crosses_split',
        said(
          'The wall divides where the rooms meet, across {opening}. Move it or adjust the room.',
          { opening: openingPart(opening) }
        ),
        { subject: subjectRef, openingIds: [opening.id] }
      );
    context.issues.push({ code: 'opening_outside_wall', subject: subjectRef });
    placed.set(opening.id, pieces[0]);
  }
  return placed;
}

const rooms = (ids) => [...ids].map(String).sort().join('|');
const pieceLength = (piece) => Math.max(...piece.lines.map((entry) => entry.to - entry.from));

/** Whether a piece holds a row of the subject's own, not only a step this edit added beside it. */
const onOwnRow = (context, subject, piece) =>
  pieceAnchors(context, piece).some(
    ({ subjectId, faceId }) => subjectId === subject.id && !context.anchorByFace.get(faceId)?.step
  );

/**
 * The piece that keeps a dividing subject: identity stays with what did not change. Among the
 * pieces with the same rooms as before (the rooms the subject's rows were in, plus the outside
 * for an exterior wall), the longest; failing that, a piece of a stationary room (the room the
 * command did not move), then the longest piece. A step the edit added beside the wall comes
 * after the wall's own rows, however long (2026-12-22). Ties go to the piece holding the start of
 * the reference row.
 */
function keptPiece(context, subject, pieces) {
  const anchors = context.anchorsBySubject.get(subject.id) || [];
  const before = new Set(anchors.map((anchor) => anchor.roomId));
  if (before.size === 1) before.add(null);
  const unchanged = pieces.filter((piece) => rooms(piece.roomIds) === rooms(before));
  const stationary = pieces.filter((piece) =>
    piece.roomIds.some((id) => context.preferredRoomIds.includes(id))
  );
  const same = unchanged.length ? unchanged : stationary.length ? stationary : pieces;
  const own = same.filter((piece) => onOwnRow(context, subject, piece));
  const pool = own.length ? own : same;
  const longest = Math.max(...pool.map(pieceLength));
  const tied = pool.filter((piece) => pieceLength(piece) >= longest - SAME);
  const anchor = context.anchorByFace.get(subject.referenceFaceId);
  const span = anchor && anchoredSpan(context, anchor.faceId, anchor.from, 0);
  const held =
    span &&
    tied.find((piece) => {
      const entry = entryOn(piece, span.key);
      return entry && span.from > entry.from - SAME && span.from < entry.to - SAME;
    });
  return held || tied[0];
}

/** Lineage of a division of `source`, as today's normalization writes it. */
export const divisionLineage = (source) => ({
  splitFromWallId: source.lineage?.splitFromWallId || source.id,
  dividedFromWallId: source.id,
  automaticDivision: 'adjacency',
});

/**
 * A copy's orientation basis on `piece`, read from the rooms: the copy's row of the room the
 * source's side +1 faced runs along it, a row of the room its side -1 faced the other way. The
 * source's own direction, inherited across an angle (a new jog), left its sides to rounding (the
 * answer sweep, 2026-12-14). Null when no room tells (a partition, no such row on the piece).
 */
function pieceBasis(context, source, piece) {
  const faced = (source.sides || []).map((side) => ({
    side,
    roomId: previousSideRoom(context, source, side),
  }));
  if (faced[0]?.roomId && faced[0].roomId === faced[1]?.roomId) return null;
  const rows = pieceAnchors(context, piece).filter((anchor) => anchor.subjectId === source.id);
  for (const { side, roomId } of faced) {
    const row = roomId && rows.find((anchor) => anchor.roomId === roomId);
    const tangent = row && rowTangent(context.rooms, context.anchorByFace.get(row.faceId) || row);
    if (tangent) return side.sign > 0 ? tangent : { x: -tangent.x, y: -tangent.y };
  }
  return null;
}

/**
 * A new subject copying the source's answers, side answers (new side IDs) and custom rows (new
 * row IDs). Its orientation basis is read from the rooms on its `piece` when they tell (see
 * `pieceBasis`), else the source's. Its reference row is chosen by the write-back.
 */
export function subjectCopy(context, source, piece = null) {
  const target = { ...copy(source), id: context.createId() };
  delete target.autoLabel;
  target.segmentId = context.createId();
  target.referenceFaceId = null;
  target.sides = target.sides.map((side) => ({ ...side, id: context.createId() }));
  renewBuildingPlanRowIdentities(target, context.createId);
  for (const side of target.sides) renewBuildingPlanRowIdentities(side, context.createId);
  context.subjects.set(target.id, target);
  context.children.set(target.id, source.id);
  const basis = (piece && pieceBasis(context, source, piece)) || context.basis.get(source.id);
  if (basis) context.basis.set(target.id, basis);
  return target;
}

/**
 * Divide before joining: a subject anchored on several pieces keeps the piece that did not change
 * (see `keptPiece`); every other piece gets a new subject copying the answers, the side answers
 * (new side IDs) and the custom rows (new row IDs), with the source's orientation basis. Openings
 * follow the piece that contains them; one crossing a boundary refuses the edit.
 */
export function divideSubjects(context) {
  const bySubject = new Map();
  for (const piece of context.pieces)
    for (const { subjectId } of piece.anchored) {
      if (!bySubject.has(subjectId)) bySubject.set(subjectId, []);
      bySubject.get(subjectId).push(piece);
    }
  for (const [id, pieces] of bySubject) {
    if (pieces.length < 2) continue;
    const subject = context.subjects.get(id);
    const kept = keptPiece(context, subject, pieces);
    // Beams across the pieces divide as the wall does (wall beams 2c); openings refuse.
    divideBeamsOnPieces(subject, pieces, kept, {
      spanOf: (beam) => anchoredSpan(context, beam.faceId, beam.from, beam.width),
      entryOn,
      createId: context.createId,
    });
    const placed = placeOpenings(context, subject, pieces);
    context.divided.add(id);
    const source = copy(subject);
    const division = divisionLineage(source);
    const subjectIds = [];
    // New pieces are numbered in order along the source's axis, as today (W3.1, W3.2, ...).
    const tangent = subjectTangent(context, source) || { x: 0, y: 0 };
    const station = (piece) =>
      ((piece.axis.start.x + piece.axis.end.x) * tangent.x +
        (piece.axis.start.y + piece.axis.end.y) * tangent.y) /
      2;
    for (const piece of [...pieces].sort((a, b) => station(a) - station(b))) {
      const onPiece = (opening) => placed.get(opening.id) === piece;
      let target = subject;
      if (piece !== kept) target = subjectCopy(context, source, piece);
      target.lineage = { ...source.lineage, ...division };
      delete target.lineage.thicknessProfile;
      target.openings = (piece === kept ? subject : source).openings.filter(onPiece);
      for (const entry of piece.anchored) if (entry.subjectId === id) entry.subjectId = target.id;
      subjectIds.push(target.id);
    }
    context.divisions.push({ source, subjectIds });
  }
}

/**
 * A subject left without a piece retires silently when nothing would be lost: no openings, no
 * custom rows, and either no answers or a compatible survivor of the same split root. An
 * automatic piece's thickness does not count (contacts and widening write it, F3 and F7); its
 * height does, as the derived core never writes one (G7: a closed jog's return keeps its own
 * height). A jog the Split spans is an automatic piece too, though it touches the cut (G12: a
 * thicker Split piece's notch closes on a reset). Otherwise it retires with what it holds listed
 * in `context.removed`, and the session asks first (queue item 1, 2026-12-15; it refused before,
 * as it still does with `context.refuseRemoved`). Openings refuse: they have their own review. Its
 * bands go with it, their rows' own values listed as its own answers (G36, 2026-12-16).
 */
export function retireSubjects(context) {
  const live = new Set(
    [...context.pieces, ...context.partitionPieces].map((piece) => piece.subjectId)
  );
  for (const subject of [...context.subjects.values()]) {
    if (live.has(subject.id)) continue;
    const openings = subject.openings.filter((opening) => !bandOf(opening));
    if (openings.length)
      refuse(
        'opening_crosses_edit_boundary',
        said('This edit removes the part of the wall that holds {opening}.', {
          opening: openingPart(openings[0]),
        }),
        {
          subject: { type: openings[0].type, id: openings[0].id },
          openingIds: openings.map((opening) => opening.id),
        }
      );
    const owners = [subject, ...(subject.sides || [])];
    const hasRows = owners.some((owner) =>
      Object.values(owner.repeatable || {}).some((rows) => rows.length)
    );
    const hasAnswers = owners.some((owner) =>
      ['overrides', 'providerOverrides', 'values'].some(
        (key) => Object.keys(owner[key] || {}).length
      )
    );
    // A cap's verdict leaves out a side that left its room (`sameCapAnswers`), its rows too.
    const capped = hasRows || hasAnswers ? capSource(context, subject, live) : null;
    const survivor = capped || (hasAnswers ? retirementSurvivor(context, subject, live) : null);
    const answersLost = (hasRows && !capped) || (hasAnswers && !survivor);
    const bands = heldBandValues(subject);
    if (answersLost || bands.length) {
      if (context.refuseRemoved)
        refuse(
          'wall_retirement_conflict',
          said(
            '{wall} has answers or records of its own that this edit would remove. Reset or remove them in its entry first.',
            { wall: wallNamed(subject) }
          ),
          { subject: { type: 'wall', id: subject.id } }
        );
      const held = answersLost
        ? heldWallAnswers(subject, (side) => previousSideRoom(context, subject, side))
        : [];
      // A survivor keeps its answers: only its records go.
      context.removed.push({
        subject,
        lost: [...(survivor ? held.filter((entry) => entry.collection) : held), ...bands],
      });
    }
    context.subjects.delete(subject.id);
    if (survivor) context.alias.set(subject.id, survivor.id);
    context.retired.push(subject.id);
  }
}

/** A wall as a refusal names it (G6): its label, else its automatic label (W3.2). */
export const wallNamed = (subject) => wallPart(subject.values?.wall_label || subject.autoLabel);

/** A stretch that became a cap retires into its source when their answers agree (F4). */
function capSource(context, subject, live) {
  const cap = context.caps.find((entry) => entry.subjectId === subject.id);
  const source = cap && context.subjects.get(context.resolve(cap.piece.subjectId));
  // A stretch the edit buried retires with its answers; the session asks first (point 2).
  if (cap?.lost) return source && live.has(source.id) ? source : null;
  const facing = {
    roomId: cap?.roomId,
    roomOf: (owner, side) => previousSideRoom(context, owner, side),
  };
  return source && live.has(source.id) && sameCapAnswers(subject, source, facing) ? source : null;
}

function retirementSurvivor(context, subject, live) {
  const origin = subject.lineage?.splitFromWallId || subject.lineage?.jogOriginWallId;
  if (!origin) return null;
  // A jog the Split spans is marked separated but is automatic all the same (G12).
  const automatic =
    subject.lineage?.automaticDivision &&
    (!subject.lineage.explicitPhysicalSeparation || subject.cutJog);
  const kept = (owner) =>
    Object.fromEntries(
      Object.entries(owner.overrides || {}).filter(
        ([key]) => !automatic || key !== 'wall_thickness'
      )
    );
  const same = (a, b) =>
    equalValue(kept(a), kept(b)) &&
    equalValue(a.providerOverrides || {}, b.providerOverrides || {}) &&
    equalValue(a.values || {}, b.values || {});
  return [...context.subjects.values()].find(
    (other) =>
      other !== subject &&
      live.has(other.id) &&
      (other.id === origin || other.lineage?.splitFromWallId === origin) &&
      same(other, subject) &&
      (subject.sides || []).every((side) => {
        const target = other.sides?.find((entry) => entry.sign === side.sign);
        return target && same(target, side);
      })
  );
}
