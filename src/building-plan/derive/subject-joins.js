import { equalValue } from '../model.js';
import { mergeWallAnswers } from '../wall-merge.js';
import { createWallSides } from '../wall-sides.js';
import { SAME } from './grid.js';
import { rowTangent } from './frames.js';
import { emptyUncovered, uncoveredSubjects } from './covered-stretches.js';
import { carrySharedChoices, roomsChanged } from './shared-choices.js';
import { assertJoinThickness, prepareJoinChoice } from './value-choices.js';
import { roomPart } from '../refusal-words.js';

const LABEL = /^W\d+(?:\.\d+)*$/;
const labelParts = (label) =>
  LABEL.test(label || '') ? label.slice(1).split('.').map(Number) : null;

/** A subject's label; a copy made by this write-back goes by its source's label. */
const labelOf = (context, subject) =>
  subject.autoLabel ?? context.original.get(context.children.get(subject.id))?.autoLabel;

/** Lower label first: W2 before W7, W3 before W12, W3 before W3.1. */
export function compareLabels(first, second) {
  const [x, y] = [labelParts(first), labelParts(second)];
  if (x && !y) return -1;
  if (y && !x) return 1;
  if (x && y)
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const difference = (x[i] ?? -1) - (y[i] ?? -1);
      if (difference) return difference;
    }
  return 0;
}

/** Lower label first, then lower ID. */
export const compareSubjects = (context, a, b) =>
  compareLabels(labelOf(context, a), labelOf(context, b)) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The anchors on the room lines a piece faces that overlap its span, with their room. */
export function pieceAnchors(context, piece) {
  const found = [];
  for (const entry of piece.lines)
    for (const anchor of context.lines.get(`${entry.roomId}:${entry.index}`)?.anchors || [])
      if (Math.min(anchor.to, entry.to) - Math.max(anchor.from, entry.from) > SAME)
        found.push({ ...anchor, roomId: entry.roomId });
  return found;
}

/**
 * Canonical direction of a subject, read from its reference row in the primary geometry. Without
 * that row (its room removed, or moved off the wall), another row gives it through the side it
 * was on: a row's room lies on side +1 of the row's own direction, so a row on side -1 runs the
 * other way. Without either, a removed reference room handed its side to the other room (the
 * survey's W7, 2026-12-14).
 */
export function subjectTangent(context, subject) {
  const anchor = context.anchorByFace.get(subject.referenceFaceId);
  if (anchor) return rowTangent(context.rooms, anchor);
  for (const other of context.anchorsBySubject?.get(subject.id) || []) {
    const sign = subject.sides?.find((side) => side.id === other.sideId)?.sign;
    const tangent = sign && rowTangent(context.rooms, other);
    if (tangent) return { x: tangent.x * sign, y: tangent.y * sign };
  }
  return null;
}

/**
 * 1 when two subjects run the same way, -1 when they run opposite (side signs then swap). Each
 * subject's signs are defined against its basis: its reference row's direction, or its source's
 * for a copy made by this write-back.
 */
export function relativeDirection(context, a, b) {
  const [x, y] = [a, b].map((subject) => context.basis.get(subject.id));
  return x && y && x.x * y.x + x.y * y.y < 0 ? -1 : 1;
}

/**
 * Join `other` into `survivor`: every answer, side answer and custom row survives, or the edit is
 * refused with today's codes. Openings and rows (through the pieces) move.
 */
export function absorbSubject(context, survivor, other) {
  const direction = relativeDirection(context, survivor, other);
  const carry = carrySharedChoices(survivor, other);
  mergeWallAnswers(survivor, other, direction);
  carry();
  survivor.lineage = {
    ...(survivor.lineage || {}),
    mergedWallIds: [...(survivor.lineage?.mergedWallIds || []), other.id],
  };
  survivor.openings.push(...other.openings);
  context.alias.set(other.id, survivor.id);
  context.subjects.delete(other.id);
  context.joins.push({ survivorId: survivor.id, absorbedId: other.id });
}

function newSubject(context) {
  const { createId } = context;
  const subject = {
    id: createId(),
    overrides: {},
    properties: {},
    provenance: {},
    values: {},
    referenceFaceId: null,
    segmentId: createId(),
    segmentFlags: {},
    lastWidth: 0,
    sides: createWallSides(createId).map(({ roomId, ...side }) => side),
    openings: [],
  };
  context.subjects.set(subject.id, subject);
  context.created.push(subject.id);
  return subject;
}

/**
 * The subjects anchored on each boundary piece, with the rooms each is anchored from (`roomId`,
 * the first, names it).
 */
export function collectPieceSubjects(context) {
  for (const piece of context.pieces) {
    piece.anchored = [];
    for (const anchor of pieceAnchors(context, piece)) {
      if (!context.subjects.has(anchor.subjectId)) {
        context.issues.push({ code: 'dangling_anchor', faceId: anchor.faceId });
        continue;
      }
      const known = piece.anchored.find((entry) => entry.subjectId === anchor.subjectId);
      if (known) known.roomIds.push(anchor.roomId);
      else {
        const { subjectId, roomId } = anchor;
        piece.anchored.push({ subjectId, roomId, roomIds: [roomId] });
      }
    }
  }
}

/**
 * After divisions every subject lies on one piece. A piece with rows of two subjects is a new
 * contact: they join. The survivor is the wall the other was divided from, then one from before
 * the edit that lies whole on the piece, then one from before it, then one of a room the command
 * did not move (a shared wall is both its rooms'), then the lower label. A bare piece gets a new one.
 */
export function joinPieceSubjects(context) {
  const rank = ({ subject }) =>
    context.original.has(subject.id) ? (context.divided.has(subject.id) ? 1 : 2) : 0;
  const preferred = ({ roomIds }) =>
    Number(roomIds.some((roomId) => context.preferredRoomIds.includes(roomId)));
  const order = (a, b) =>
    Number(dividedFrom(a.subject, b.subject)) - Number(dividedFrom(b.subject, a.subject)) ||
    rank(b) - rank(a) ||
    preferred(b) - preferred(a) ||
    compareSubjects(context, a.subject, b.subject);
  const bare = [];
  for (const piece of context.pieces) {
    const members = [];
    for (const { subjectId, roomId, roomIds } of piece.anchored) {
      const subject = context.subjects.get(context.resolve(subjectId));
      const known = members.find((member) => member.subject === subject);
      if (known) known.roomIds.push(...roomIds);
      else if (subject) members.push({ subject, roomId, roomIds: [...roomIds] });
    }
    if (!members.length) {
      bare.push(piece);
      continue;
    }
    const [survivor, ...others] = members.sort(order);
    if (others.length) askJoinChoice(context, piece, survivor.subject, members);
    for (const { subject } of others) absorbSubject(context, survivor.subject, subject);
    piece.subjectId = survivor.subject.id;
  }
  // New walls are numbered around each room in edge order, as a created room's walls are today.
  const roomOrder = new Map(context.primary.rooms.map((room, index) => [room.id, index]));
  const position = (piece) => {
    const [entry] = [...piece.lines].sort(
      (a, b) => roomOrder.get(a.roomId) - roomOrder.get(b.roomId)
    );
    return [roomOrder.get(entry.roomId), entry.index, entry.from];
  };
  const before = (a, b) => {
    const [x, y] = [position(a), position(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  for (const piece of bare.sort(before)) piece.subjectId = newSubject(context).id;
}

const nameText = (value) =>
  typeof value === 'string'
    ? value
    : (value?.other?.[0]?.label ?? value?.choice?.[0]?.label ?? value?.choice?.[0]?.value ?? null);

/**
 * Walls joining into one piece (2026-11-16): an own thickness that disagrees with the contact's
 * width refuses (c3); other differing values become one choice for the session to ask (option a),
 * a join when the piece faces other rooms than its walls did, a rejoin when it faces the same.
 */
function askJoinChoice(context, piece, survivor, members) {
  const described = members.map((member) => ({
    ...member,
    label: labelOf(context, member.subject) ?? null,
    // Its room, when it has a name, as a refusal names it (refusals unit).
    room: nameText(context.rooms.get(member.roomId)?.values?.room_name)
      ? roomPart(context.rooms.get(member.roomId), [...context.rooms.values()])
      : null,
  }));
  assertJoinThickness(piece, described);
  const origin = members.some((member) => roomsChanged(context, member.subject.id, piece))
    ? 'join'
    : 'rejoin';
  const direction = (subject) => relativeDirection(context, survivor, subject);
  const choice = prepareJoinChoice(survivor, described, direction, origin);
  if (choice) context.issues.push(choice);
}

/** A wall that touches a Split: it joins on its own only a piece of its own (`ownPiece`). */
const separated = (subject) => Boolean(subject.lineage?.explicitPhysicalSeparation);
const SUBJECT_KEYS = ['overrides', 'providerOverrides', 'values', 'repeatable'];
export const sameAnswers = (a, b) =>
  SUBJECT_KEYS.every((key) => equalValue(a[key] || {}, b[key] || {}));

/** Where two pieces meet on every room line they face, with no explicit cut there. */
function touching(context, p, q) {
  if (p.lines.length !== q.lines.length) return false;
  return p.lines.every((entry) => {
    const other = q.lines.find(
      (line) => line.roomId === entry.roomId && line.index === entry.index
    );
    if (!other) return false;
    const station =
      Math.abs(entry.to - other.from) <= SAME
        ? entry.to
        : Math.abs(other.to - entry.from) <= SAME
          ? entry.from
          : null;
    const line = context.lines.get(`${entry.roomId}:${entry.index}`);
    return station != null && !line.cuts.some((cut) => Math.abs(cut.station - station) <= SAME);
  });
}

/** `a` is a piece an edit divided from `b`. */
const dividedFrom = (a, b) => a.id !== b.id && a.lineage?.dividedFromWallId === b.id;
/** One is divided from the other, or made by this edit: a Split elsewhere on it is no reason. */
const ownPiece = (context, a, b) =>
  [a, b].some((subject) => !context.original.has(subject.id)) ||
  dividedFrom(a, b) ||
  dividedFrom(b, a);

/** Two walls with the same answers, side by side, no Split keeping them apart. */
function rejoins(context, a, b) {
  if ((separated(a) || separated(b)) && !ownPiece(context, a, b)) return false;
  if (!sameAnswers(a, b)) return false;
  const direction = relativeDirection(context, a, b);
  return a.sides.every((side) => {
    const match = b.sides.find((entry) => entry.sign === side.sign * direction);
    return match && sameAnswers(side, match);
  });
}

/**
 * Pieces join again when they meet with the same rooms, no explicit cut between them, the same
 * width and the same answers: a boundary that no room, cut or answer explains does not survive.
 * A wall that touches a Split joins only a piece of its own (2026-12-21). A subject that existed
 * survives, then the wall the other was divided from, then the longer piece, then the split root,
 * then the lower label. A stretch the edit uncovered (a cap before) has nothing of its own: it
 * joins the wall it goes on from whatever that wall holds.
 */
export function rejoinAutomaticPieces(context) {
  // Identity stays with what did not change: a wall that existed, then the one divided from.
  const length = (piece) => Math.max(...piece.lines.map((entry) => entry.to - entry.from));
  const onUncovered = uncoveredSubjects(context);
  const uncovered = (subject) => onUncovered.has(subject.id);
  const order = ([a, p], [b, q]) =>
    Number(uncovered(a)) - Number(uncovered(b)) ||
    Number(context.original.has(b.id)) - Number(context.original.has(a.id)) ||
    Number(dividedFrom(a, b)) - Number(dividedFrom(b, a)) ||
    length(q) - length(p) ||
    Number(b.id === b.lineage?.splitFromWallId) - Number(a.id === a.lineage?.splitFromWallId) ||
    compareSubjects(context, a, b);
  for (let joined = true; joined; ) {
    joined = false;
    for (const p of context.pieces) {
      for (const q of context.pieces) {
        if (p === q || p.subjectId === q.subjectId || p.width !== q.width) continue;
        if (p.thickness !== q.thickness || !touching(context, p, q)) continue;
        const [a, b] = [p, q].map((piece) => context.subjects.get(piece.subjectId));
        if (!uncovered(a) && !uncovered(b) && !rejoins(context, a, b)) continue;
        const [[survivor], [other]] = [
          [a, p],
          [b, q],
        ].sort(order);
        if (uncovered(other)) emptyUncovered(context, other);
        absorbSubject(context, survivor, other);
        for (const entry of p.lines) {
          const line = q.lines.find((x) => x.roomId === entry.roomId && x.index === entry.index);
          entry.from = Math.min(entry.from, line.from);
          entry.to = Math.max(entry.to, line.to);
        }
        for (const piece of context.pieces)
          if (piece.subjectId === other.id) piece.subjectId = survivor.id;
        context.pieces.splice(context.pieces.indexOf(q), 1);
        joined = true;
        break;
      }
      if (joined) break;
    }
  }
}
