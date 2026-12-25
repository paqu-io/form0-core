import { SAME, along, offset, pointAt } from './grid.js';

const refuse = (code, message, subject) => {
  throw Object.assign(new Error(message), {
    issues: [{ code, message, ...(subject ? { subject } : {}) }],
  });
};
import { anchorAt } from './line-spans.js';
import { retreatStation } from './jog-retreat.js';
import { planTurnedEnd } from './turn-ends.js';
import {
  clearStation,
  cornerFollow,
  junctionAllowance,
  junctionReturn,
} from './junction-allowance.js';
import {
  bentPartnerFollow,
  bentStationEnd,
  closedReturn,
  steppedBendEnd,
} from './contact-bends.js';
import { sharedWallStepEnd } from './shared-wall-step.js';
import { planSharedBend } from './shared-wall-bend.js';
import { turnedContactEnd } from './turned-contact-end.js';

export { pieceAtLineEnd } from './junction-allowance.js';

const dot = (a, b) => a.x * b.x + a.y * b.y;

/** Unit vector from a room line into its room. */
export const inward = (line) => ({
  x: -line.outward * line.frame.normal.x,
  y: -line.outward * line.frame.normal.y,
});

/** Offset into the room of a parallel line, measured from `line`. */
export const depth = (line, other) => -line.outward * offset(line.frame, other.frame.start);

/** The subject anchored on a room line just inside a station (towards `towards`). */
export function subjectNear(line, station, towards) {
  const probe = station + Math.sign(towards - station) * SAME * 2;
  return anchorAt(line, probe - SAME, probe + SAME) || null;
}

/** The current piece covering a point of a room line, if any. */
export function pieceAt(derived, line, station) {
  return derived.pieces.find((piece) =>
    piece.lines.some(
      (entry) =>
        entry.roomId === line.roomId &&
        entry.index === line.index &&
        entry.from - SAME <= station &&
        station <= entry.to + SAME
    )
  );
}

/** The dragged stretch: the row's edge (or `interval` of it) as stations of its room line. */
export function locateFace(primary, operation, lines) {
  if (primary.partitions.some((partition) => partition.faceId === operation.faceId))
    refuse('unsupported_face_edit', 'Resize the host wall of an internal partition directly.');
  const anchors = primary.anchors.filter(
    (anchor) =>
      anchor.faceId === operation.faceId &&
      (!operation.edgeId || anchor.edgeId === operation.edgeId)
  );
  if (!anchors.length) throw new Error('The wall face no longer exists.');
  const edgeIds = [...new Set(anchors.map((anchor) => anchor.edgeId))];
  if (edgeIds.length !== 1)
    refuse('ambiguous_face_edit', 'Choose one straight wall to edit.', {
      type: 'room_face',
      id: operation.faceId,
    });
  const roomId = anchors[0].roomId;
  const line = lines.find(
    (entry) => entry.roomId === roomId && entry.edges.some((edge) => edge.id === edgeIds[0])
  );
  const edge = line.edges.find((entry) => entry.id === edgeIds[0]);
  // The whole room line, every row in line with the row named (step 4, T5: a typed side length).
  if (operation.wholeLine === true)
    return {
      roomId,
      line,
      edgeId: edge.id,
      edgeIds: line.edges.map((entry) => entry.id),
      from: 0,
      to: line.frame.length,
    };
  const length = edge.to - edge.from;
  const interval = operation.interval || [
    Math.min(...anchors.map((anchor) => anchor.from)),
    Math.max(...anchors.map((anchor) => anchor.to ?? length)),
  ];
  if (
    !Array.isArray(interval) ||
    !interval.every(Number.isFinite) ||
    interval[0] < -SAME ||
    interval[1] > length + SAME ||
    interval[1] - interval[0] <= SAME
  )
    refuse('invalid_dimension', 'The edited extent is outside its room edge.');
  return {
    roomId,
    line,
    edgeId: edge.id,
    from: edge.from + Math.max(0, interval[0]),
    to: edge.from + Math.min(length, interval[1]),
  };
}

/** Neighbours sharing the dragged stretch follow it: their facing stretch moves too. */
export function followers(derived, lines, stretch) {
  const result = [];
  for (const piece of derived.pieces) {
    if (piece.partition || piece.lines.length < 2) continue;
    const own = piece.lines.find(
      (entry) => entry.roomId === stretch.roomId && entry.index === stretch.line.index
    );
    const other = piece.lines.find((entry) => entry !== own);
    if (!own || !other) continue;
    const from = Math.max(own.from, stretch.from);
    const to = Math.min(own.to, stretch.to);
    if (to - from <= SAME) continue;
    const line = lines.find(
      (entry) => entry.roomId === other.roomId && entry.index === other.index
    );
    const [a, b] = [from, to]
      .map((station) => along(line.frame, pointAt(stretch.line.frame, station)))
      .sort((x, y) => x - y);
    result.push({
      roomId: line.roomId,
      line,
      from: a,
      to: b,
      width: piece.width,
      subjectId: piece.subjectId,
    });
  }
  return result;
}

const minus = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });

/**
 * Plan one end of a moved stretch: slide its corner, or place a jog where the room's clear space
 * stays out of the partner room's wall material (the partner being the room across the moved
 * wall). F1: a new jog copies the adjacent part with its own exposure, else the moved part.
 */
export function planEnd(derived, run, atEnd, delta, primary = null) {
  const bend = planTurnedEnd(run, atEnd);
  if (bend) return bend;
  const { line, situation } = run.ends[atEnd ? 1 : 0];
  const station = atEnd ? run.to : run.from;
  const sign = atEnd ? 1 : -1;
  // How far the line moves into the room at this end (a turned line moves by different amounts).
  const point = pointAt(line.frame, station);
  const map = run.maps?.[atEnd ? 1 : 0] || run.map;
  const shift = map ? minus(map(point), point) : delta;
  const moved = dot(shift, inward(line));
  const partner = run.ends[atEnd ? 1 : 0].partner;
  // The contact's end follows the other room's corner along this line (zero on a square plan).
  const follow = map ? 0 : cornerFollow(line, partner, shift);
  // A stretch growing with no room across it: its jog steps back from other rooms' material.
  // The strip the room gains lies between the old and the moved line (not the continuation).
  const { situation: opposite } = run.ends[atEnd ? 0 : 1];
  const otherEnd = {
    station: atEnd ? run.from : run.to,
    adjoining: opposite.kind === 'slide' ? opposite.adjoining : undefined,
  };
  const place = (value) =>
    moved < -SAME && !partner && primary
      ? retreatStation(primary, derived, line, value, atEnd, -moved, otherEnd)
      : value;
  const jogExposure = partner?.situation.kind === 'straight' ? 'interior' : 'exterior';
  const moving = {
    anchor: subjectNear(line, station, station - sign),
    exposure:
      run.partnerRun && !run.partnerRun.detached
        ? 'interior'
        : pieceAt(derived, line, station - sign * SAME * 2)?.exposure,
  };
  // F1: a new jog copies the adjacent part with its exposure, else the moved part.
  const choose = (staying) =>
    [moving, staying].find((part) => part.anchor && part.exposure === jogExposure)?.anchor ||
    moving.anchor;
  // The part a jog at `target` on `on` leaves where it was (beyond the target).
  const stayingAt = (on, target) => ({
    anchor: subjectNear(on, target, target + sign),
    exposure: pieceAt(derived, on, target + sign * SAME * 2)?.exposure,
  });
  // The other room's corner dragged where the shared wall ends (`turned-contact-end.js`).
  const turned = map ? turnedContactEnd(derived, primary, run, atEnd) : null;
  if (turned?.type === 'slide') return turned;
  if (turned) {
    const { beyond: own, ...plan } = turned;
    return { ...plan, jogAnchor: choose(stayingAt(own, turned.at)) };
  }
  if (situation.kind === 'slide') {
    // A return along another wall that the moved line closes (it lands on the parallel line
    // beyond) goes as a closed step does: what moved with the line continues the line beyond.
    const beyond = situation.continuation;
    if (beyond && Math.abs(moved - depth(line, beyond)) <= SAME) {
      const at = atEnd ? 0 : beyond.frame.length;
      return {
        type: 'shift',
        station: null,
        joinAnchor: subjectNear(beyond, at, at + sign),
        follow,
      };
    }
    // G4: a bend where a shared wall ends acts as that wall's end (`contact-bends.js`).
    const end = run.ends[atEnd ? 1 : 0];
    // A bend between two shared walls, and a wall pushed out past such a bend.
    const between = map ? null : planSharedBend(derived, primary, run, atEnd, moved, delta);
    if (between?.type === 'slide') return between;
    if (between)
      return { ...between, jogAnchor: choose(stayingAt(situation.adjoining, between.at)) };
    // The shared wall dragged past the room's own wall beyond its end: that wall's step changes.
    const passed = map ? null : sharedWallStepEnd(derived, end, moved);
    if (passed) {
      const { own, ...plan } = passed;
      const jogAnchor = own && choose(stayingAt(own, atEnd ? 0 : own.frame.length));
      return { ...plan, follow, ...(jogAnchor ? { jogAnchor } : {}) };
    }
    const bent = map ? null : bentStationEnd(derived, primary, end, moved, partner, place);
    if (bent?.type === 'slide') return bent;
    if (bent?.type === 'junction')
      return { ...bent, follow, jogAnchor: choose(stayingAt(situation.adjoining, bent.at)) };
    // What stays beyond a jog there is the room's line beyond the bend (as on a square plan, the
    // line beyond the station), not what is left of this line short of the bend.
    const after = atEnd ? 0 : situation.adjoining.frame.length;
    if (bent) return { ...bent, jogAnchor: choose(stayingAt(situation.adjoining, after)) };
    // The room's own wall dragged past the bend its step stands on: as from the bend.
    const stepped = map ? null : steppedBendEnd(derived, primary, end, moved, place);
    if (stepped?.type === 'slide') return stepped;
    if (stepped) {
      const { stay, ...plan } = stepped;
      return { ...plan, jogAnchor: choose(stayingAt(stay, atEnd ? 0 : stay.frame.length)) };
    }
    const closed = closedReturn(derived, primary, run, atEnd, shift);
    if (closed) return closed;
    // The contact's end follows the other room's corner onto its return (G4).
    const onto = map ? 0 : bentPartnerFollow(derived, primary, end, station, shift);
    return Math.abs(onto) > SAME ? { type: 'slide', follow: onto } : { type: 'slide' };
  }
  const relative = situation.kind === 'shift' ? moved - depth(line, situation.continuation) : moved;
  // The step remains: the moved line stops short of the continuation, as the old line did.
  const remains =
    situation.kind === 'shift' &&
    Math.abs(relative) > SAME &&
    Math.sign(relative) === Math.sign(-depth(line, situation.continuation));
  // A held jog (another room's contact) stays while the step remains: the corner slides along it.
  if (situation.held && remains) return { type: 'slide' };
  const allowance = relative > SAME ? junctionAllowance(derived, line, partner, run.width ?? 0) : 0;
  if (situation.kind === 'shift') {
    const continuation = situation.continuation;
    const at = atEnd ? 0 : continuation.frame.length;
    const staying = {
      anchor: subjectNear(continuation, at, at + sign),
      exposure: pieceAt(derived, continuation, at + sign * SAME * 2)?.exposure,
    };
    // The moved line runs on again on the continuation: what moved with it there continues it.
    if (Math.abs(relative) <= SAME)
      return { type: 'shift', station: null, joinAnchor: staying.anchor };
    // The old jog's own wall stays with it; a stretch that was another wall's contact does not.
    const keep = situation.jog.edges
      .filter((edge) => {
        const piece = pieceAt(derived, situation.jog, (edge.from + edge.to) / 2);
        return piece?.subjectId && piece.exposure === 'exterior';
      })
      .map((edge) => edge.id);
    // `remains`: the step stays where it stands (see `editRuns`), at the line's end: a covered
    // stretch between the moved wall's end and the step moves with that wall (chunk 6). An outward
    // step stands farther only where the other room's wall would reach it. A turned line (a corner
    // drag) as before.
    let target = sign * station + allowance;
    if (remains && !map) {
      const clear = relative > SAME ? clearStation(derived, line, partner, moved) : null;
      const end = sign * (atEnd ? line.frame.length : 0);
      target = Math.max(end, clear == null ? target : sign * clear);
    }
    return {
      type: 'shift',
      station: place(sign * target),
      remains,
      keep,
      jogAnchor: choose(staying),
    };
  }
  // Against the other room's adjoining wall the return runs parallel to it (square on a plan
  // drawn square, along a slanted wall otherwise): a shrinking room's outside that wall, a growing
  // room's on its room face, continuing it (G4b), which may stand short of the contact's end.
  const square =
    Math.abs(relative) > SAME ? junctionReturn(derived, line, partner, relative < 0) : null;
  const slack = relative < 0 ? (run.width ?? 0) + SAME : SAME;
  const against = square && sign * (square.station - station) > -slack ? square : null;
  const target = against ? against.station : place(station + sign * allowance);
  // A jog would pass the line's corner: the whole remainder of the line moves instead.
  if (atEnd ? target >= line.frame.length - SAME : target <= SAME) return { type: 'slide' };
  return {
    type: 'jog',
    station: target,
    follow,
    jogAnchor: choose(stayingAt(line, target)),
    ...(against ? { direction: against.direction } : {}),
  };
}
