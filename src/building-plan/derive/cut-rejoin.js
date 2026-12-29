import { equalValue, own } from '../model.js';
import { mergeWallAnswers } from '../wall-merge.js';
import { SAME, along, lineFrame, offset } from './grid.js';
import { deriveBuildingPlanPieces } from './pieces.js';
import { pieceAt } from './face-plans.js';
import { joinEdges } from './cut-edges.js';
import { prepareJoinChoice } from './value-choices.js';
import { carrySharedChoices } from './shared-choices.js';
import { mergeMeetingBeams } from './beam-divisions.js';
import { compareLabels } from './subject-joins.js';
import { refusalError, said, valuePart, wallPart } from '../refusal-words.js';

const beamIds = (subject) =>
  new Set(
    (subject?.openings || []).filter((entry) => entry.type === 'beam').map((entry) => entry.id)
  );

const refuse = (code, message) => {
  throw refusalError(code, message);
};
const notAligned = () =>
  refuse('cut_not_aligned', 'Align the split portions on the same straight line before rejoining.');
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// A thickness as its field shows it; none known reads "unknown".
const thickness = (metres) => valuePart(metres > 0 ? metres : null, 'wall_thickness');
const thicknessOf = (subject) =>
  own(subject.overrides, 'wall_thickness')
    ? subject.overrides.wall_thickness
    : (subject.properties?.wall_thickness ?? null);
/** Both hold custom records and they differ (one holding none keeps the other's, as a join). */
const recordsDiffer = (a, b) =>
  [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].some(
    (key) => a?.[key]?.length && b?.[key]?.length && !equalValue(a[key], b[key])
  );

/** Two runs continue each other: same direction, the second on the first's line. */
function collinear(first, second) {
  const a = lineFrame(first[0], first[1]);
  const b = lineFrame(second[0], second[1]);
  if (!a || !b || a.tangent.x * b.tangent.x + a.tangent.y * b.tangent.y <= 0) notAligned();
  if (Math.abs(offset(a, second[1])) > SAME) notAligned();
}

/**
 * Rejoin checks (rule 5, revised 2026-11-16): the portions must face the same rooms (`adjacent`).
 * Differing values are asked by one choice (`rejoinSubjects`) except what no choice can settle:
 * a different thickness (geometry; item 5) and different custom records, which refuse in plain
 * words, and different explicit providers, which refuse as before. `facing`: the sign of a
 * subject's side towards the cut's room.
 */
function compatible(a, b, facing, adjacent = true) {
  if (!a || !b)
    refuse('cut_physical_conflict', "These portions no longer meet, so they can't be rejoined.");
  if (a === b) return;
  if (!adjacent)
    refuse(
      'cut_answer_conflict',
      "These portions face different rooms, so they can't be rejoined."
    );
  const names = {
    first: wallPart(a.autoLabel, 'This portion'),
    second: wallPart(b.autoLabel, 'The next portion'),
  };
  const [x, y] = [a, b].map(thicknessOf);
  if (!equalValue(x, y))
    refuse(
      'cut_construction_conflict',
      said(
        '{first} and {second} have different thicknesses ({firstThickness} and {secondThickness}). Set the same thickness on both, then rejoin.',
        { ...names, firstThickness: thickness(x), secondThickness: thickness(y) }
      )
    );
  const direction = facing(a) * facing(b);
  const sideRecords = (a.sides || []).some((side) =>
    recordsDiffer(
      side.repeatable,
      (b.sides || []).find((entry) => entry.sign === side.sign * direction)?.repeatable
    )
  );
  if (recordsDiffer(a.repeatable, b.repeatable) || sideRecords)
    refuse(
      'cut_construction_conflict',
      said(
        '{first} and {second} have different custom records. Make them the same on both, then rejoin.',
        names
      )
    );
  if (!equalValue(a.providerOverrides || {}, b.providerOverrides || {}))
    refuse(
      'cut_construction_conflict',
      'These portions have different values of their own. Make them the same on both, then rejoin.'
    );
}

/**
 * Decision I6: Rejoin gives back the wall the Split divided. When one subject was divided from the
 * other (`dividedFromWallId` or `splitFromWallId`), that other survives; null when neither
 * was.
 */
function divisionSurvivor(a, b) {
  const from = (x, y) => [x.lineage?.dividedFromWallId, x.lineage?.splitFromWallId].includes(y.id);
  if (from(b, a)) return [a, b];
  if (from(a, b)) return [b, a];
  return null;
}

const lengthOf = (piece) => Math.max(...piece.lines.map((entry) => entry.to - entry.from));

/**
 * The wall that stays and the one that goes, of two that were never one (a drag left them side by
 * side, their answers keeping them apart): the longer stays, then the lower label. The same from
 * both rooms of a shared wall.
 */
function longerFirst([a, p], [b, q]) {
  const longer = lengthOf(q) - lengthOf(p);
  const order =
    (Math.abs(longer) > SAME && longer) ||
    compareLabels(a.autoLabel, b.autoLabel) ||
    (a.id < b.id ? -1 : 1);
  return order > 0 ? [b, a] : [a, b];
}

/**
 * `other` joins `survivor`: values that differ become one choice for the session (option a, as a
 * rejoin), every other answer merges; rows, paths and openings move.
 */
function absorbDivision(primary, survivor, other, facing) {
  const direction = (subject) => (subject === survivor ? 1 : facing(survivor) * facing(subject));
  const members = [survivor, other].map((subject) => ({
    subject,
    roomId: null,
    label: subject.autoLabel ?? null,
  }));
  const choice = prepareJoinChoice(survivor, members, direction, 'rejoin');
  if (choice) (primary.valueChoices ||= []).push(choice);
  const carry = carrySharedChoices(survivor, other);
  mergeWallAnswers(survivor, other, direction(other));
  carry();
  for (const entry of [...primary.anchors, ...primary.partitions])
    if (entry.subjectId === other.id) entry.subjectId = survivor.id;
  survivor.openings = [...(survivor.openings || []), ...(other.openings || [])];
  survivor.lineage = {
    ...(survivor.lineage || {}),
    mergedWallIds: [...(survivor.lineage?.mergedWallIds || []), other.id],
  };
  primary.subjects.delete(other.id);
}

/** Partition portions meeting at the cut become one subject (I6, else the first's). */
function rejoinPartitions(primary, roomId, cutId, createId) {
  const portions = primary.partitions.filter((entry) => entry.roomId === roomId);
  const before = portions.find((entry) => entry.path.at(-1).editingCutId === cutId);
  const after = portions.find((entry) => entry.path[0].editingCutId === cutId);
  if (!before || !after || before === after || gap(before.path.at(-1), after.path[0]) > SAME)
    notAligned();
  const [a, b] = [before, after].map((entry) => primary.subjects.get(entry.subjectId));
  compatible(a, b, () => 1);
  collinear([before.path[0], before.path.at(-1)], [after.path[0], after.path.at(-1)]);
  const length = gap(before.path[0], before.path.at(-1));
  for (const subject of primary.subjects.values())
    for (const opening of subject.openings || [])
      if (opening.faceId === after.faceId)
        Object.assign(opening, { faceId: before.faceId, from: opening.from + length });
  const pair = a !== b ? divisionSurvivor(a, b) || [a, b] : [a, a];
  const keepIds = beamIds(pair[0]);
  if (a !== b) absorbDivision(primary, ...pair, () => 1);
  Object.assign(before, {
    path: [before.path[0], after.path.at(-1)],
    freeEdges: [createId()],
    sides: [before.sides[0]],
    bindingIds: [null],
  });
  // The beams the Split divided are one again when they meet and match (wall beams 2c).
  mergeMeetingBeams(primary, pair[0], keepIds);
  primary.partitions = primary.partitions.filter((entry) => entry !== after);
  const room = primary.rooms.find((entry) => entry.id === roomId);
  if (room.faceOrder) room.faceOrder = room.faceOrder.filter((id) => id !== after.faceId);
}

/**
 * `rejoin_cut` on the derived core (item 4, rule 5): an explicit cut, or an automatic boundary
 * by its ID, goes from every room and partition carrying it. The portions must continue each other
 * and face the same rooms; their differing values are asked once (2026-11-16). The wall the Split
 * divided survives (I6); of two that were never one, the longer (`longerFirst`).
 *
 * @returns {{result: Object, preferredRoomIds: string[]}}
 */
export function rejoinCut(primary, { cutId }, { createId, specifications }) {
  const matches = (v) => (v.editingCutId || v.physicalBoundaryId) === cutId;
  const targets = primary.rooms.filter((room) => room.vertices.some(matches));
  const free = primary.partitions.filter((p) => p.path.some((v) => v.editingCutId === cutId));
  if (!cutId || (!targets.length && !free.length))
    refuse('missing_cut', 'Choose an existing editing cut to rejoin.');
  for (const roomId of new Set(free.map((entry) => entry.roomId)))
    rejoinPartitions(primary, roomId, cutId, createId);

  const derived = deriveBuildingPlanPieces(primary, specifications);
  const joins = [];
  for (const room of targets) {
    const vertices = room.vertices.filter(matches);
    if (vertices.length !== 1) notAligned();
    const vertex = vertices[0];
    const into = room.edges.find((edge) => edge.endId === vertex.id);
    const out = room.edges.find((edge) => edge.startId === vertex.id);
    const point = (id) => room.vertices.find((v) => v.id === id);
    collinear([point(into.startId), vertex], [vertex, point(out.endId)]);
    const line = derived.lines.find(
      (entry) => entry.roomId === room.id && entry.edges.some((edge) => edge.id === into.id)
    );
    const station = along(line.frame, vertex);
    const [p, q] = [station - 2 * SAME, station + 2 * SAME].map((s) => pieceAt(derived, line, s));
    // Another wall's end there (`caps.js`): the room's walls on both sides of it stand apart.
    const isAtEnd = derived.caps.some(
      (cap) =>
        cap.roomId === room.id &&
        cap.index === line.index &&
        cap.from - SAME <= station &&
        station <= cap.to + SAME
    );
    if (isAtEnd && !(p && q))
      refuse(
        'cut_physical_conflict',
        "Another wall ends between these portions, so they can't be rejoined."
      );
    const rooms = (piece) =>
      piece &&
      piece.lines
        .map((entry) => entry.roomId)
        .sort()
        .join('|');
    const facing = (subject) =>
      primary.anchors.find((anchor) => anchor.faceId === subject.referenceFaceId)?.roomId ===
      room.id
        ? 1
        : -1;
    const [a, b] = [p, q].map((piece) => piece && primary.subjects.get(piece.subjectId));
    compatible(a, b, facing, rooms(p) === rooms(q));
    const pair = a === b ? [a, a] : divisionSurvivor(a, b) || longerFirst([a, p], [b, q]);
    joins.push({ room, vertex, pair, facing });
  }
  const merges = [];
  for (const { pair, facing } of joins) {
    const [survivor, other] = pair;
    merges.push({ survivor, keepIds: beamIds(survivor) });
    if (other !== survivor && primary.subjects.has(other.id))
      absorbDivision(primary, survivor, other, facing);
  }
  for (const { room, vertex, pair } of joins) {
    joinEdges(primary, room, vertex.id);
    // The cut was the separation today's Split recorded on both walls: it goes with the cut.
    for (const subject of pair)
      if (subject.lineage?.explicitPhysicalSeparation) {
        const { explicitPhysicalSeparation: _, ...lineage } = subject.lineage;
        subject.lineage = lineage;
      }
  }
  // The beams the Split divided are one again when they meet and match (wall beams 2c).
  for (const { survivor, keepIds } of merges)
    if (survivor && primary.subjects.has(survivor.id))
      mergeMeetingBeams(primary, survivor, keepIds);
  return { result: {}, preferredRoomIds: primary.rooms.map((room) => room.id) };
}
