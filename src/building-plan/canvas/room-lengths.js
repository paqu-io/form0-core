import { buildingPlanLengthEnds } from '../length-commands.js';
import { PILL_HEIGHT } from './draw/dimension-layout.js';

/**
 * A room's lengths (step 2, 2c: S7 to S12), from the sides core gives each room in the canvas
 * snapshot (`sides`: corner to corner along the bare wall face, with the rows and openings on
 * them). Each side is one length inside the room (S9); the selected wall's side, or the side of
 * the selected door or window, adds its chain (each row's stretch, each opening, the gaps
 * between) and the whole side steps further in. A selected wall beam or band's side (D1c) has
 * each row's stretch and the beam's own ends, not the openings', so its distance from the wall's
 * start and its length read as its fields. Lengths one of whose ends can move can be typed (step
 * 4, 4a): they carry their ends by id. Pure geometry: canvas units, offsets in screen pixels.
 */

/** How far a side's length stands into the room, as a drag's lengths do (so S10 keeps them in place). */
export const SIDE_OFFSET = 26;
/** How much further in the whole side stands when its chain shows (a free wall's too, 4d-3). */
export const WHOLE_STEP = 30;
/** A room narrower than this on screen, either way, shows no lengths (S12). */
export const ROOM_MIN_PIXELS = 100;

/** @typedef {{ x: number, y: number }} Point */
/**
 * @typedef {{ start: Point, end: Point, normal: Point,
 *   pieces: Array<{ from: Point, to: Point, faceId: string | null }>,
 *   openings: Array<{ subjectId: string, from: Point, to: Point }>,
 *   beams?: Array<{ subjectId: string, from: Point, to: Point }>,
 *   stations?: Array<{ at: Point, refs: object[] }> }} RoomSide `stations`: where its chain
 *   breaks, with what is there (core, step 4)
 */
/**
 * @typedef {{ from: Point, to: Point, normal: Point, offset: number, changing: boolean,
 *   ends: ReturnType<typeof buildingPlanLengthEnds>, key: string | null }} Dimension `ends`: a
 *   length that can be typed, its ends by id and the one that stays (core's
 *   `buildingPlanLengthEnds`), else null; `key`: the same length after an edit, from its ends;
 *   `id`: every length's, from what is where it starts and ends, so a typed value's preview can
 *   mark the lengths it changes (4e-0); without `ends`, `between` (its two stations) or `beamId`
 *   (a wall beam's or band's chain) say why
 */

const gap = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
// A length end as text, and a length's key from its ends: the same length after an edit (step 4;
// a column's sides and the faces they face since 4d-1; a free wall's or beam's ends and sides,
// 4d-2).
const refKey = (ref) =>
  [
    ref.kind,
    ref.vertexId ?? ref.openingId ?? ref.columnId ?? ref.faceId ?? ref.beamId,
    ref.edge ?? ref.side ?? ref.end ?? '',
  ].join(':');
export const lengthKey = (ends) => `${refKey(ends.from)}>${refKey(ends.to)}`;

/**
 * @param {{ sides?: RoomSide[] } | null | undefined} room
 * @param {{
 *   faceId?: string | null,
 *   openingId?: string | null,
 *   beamId?: string | null,
 *   minLength: number,
 *   pinnedFaceIds?: Iterable<string>,
 * }} options the selected wall row (its id), door, window or wall beam (its subject id), whose
 *   side shows its chain; the shortest length worth drawing, in canvas units; the pinned rows (a
 *   corner whose side beyond has one stays, 4b)
 * @returns {{ dimensions: Dimension[], reach: number }} `reach`: how far into the room, in screen
 *   pixels, the selected element's side has lengths (0 when none), for its name to stand past them
 */
export function roomLengths(
  room,
  { faceId = null, openingId = null, beamId = null, minLength, pinnedFaceIds = [] }
) {
  const pins = { pinnedFaceIds: [...pinnedFaceIds] };
  const dimensions = [];
  let reach = 0;
  for (const [sideIndex, side] of (room?.sides || []).entries()) {
    const length = gap(side.start, side.end);
    if (length < minLength) continue;
    const u = { x: (side.end.x - side.start.x) / length, y: (side.end.y - side.start.y) / length };
    const along = (point) => (point.x - side.start.x) * u.x + (point.y - side.start.y) * u.y;
    const at = (value) =>
      value === 0
        ? side.start
        : value === length
          ? side.end
          : { x: side.start.x + u.x * value, y: side.start.y + u.y * value };
    const beam =
      beamId != null ? (side.beams || []).find((entry) => entry.subjectId === beamId) : null;
    const selected =
      (faceId != null && side.pieces.some((piece) => piece.faceId === faceId)) ||
      (openingId != null && side.openings.some((opening) => opening.subjectId === openingId)) ||
      Boolean(beam);
    const stations = selected
      ? chainStations(side, along, length, minLength, beam)
      : [stationAt(0, side.stations?.[0]), stationAt(length, side.stations?.at(-1))];
    // A length between two stations; typed (step 4) where one of its ends can move, never on a
    // beam's chain (its lengths are its fields, WB10).
    // A station by what is there; a beam's chain's (no refs) by its place in the chain.
    const stationId = (station) =>
      station.refs.length
        ? station.refs.map(refKey).sort().join('+')
        : `side${sideIndex}@${stations.indexOf(station)}`;
    const dimension = (a, b, offset) => {
      const ends =
        !beam && a.refs.length && b.refs.length ? buildingPlanLengthEnds(a, b, pins) : null;
      return {
        id: `${stationId(a)}>${stationId(b)}`,
        from: at(a.value),
        to: at(b.value),
        normal: side.normal,
        changing: false,
        offset,
        ends,
        key: ends ? lengthKey(ends) : null,
        // What its tooltip says why from, when pointed at (`length-reasons.js`).
        ...(beam ? { beamId } : !ends && { between: [a, b] }),
      };
    };
    if (stations.length > 2) {
      for (let index = 1; index < stations.length; index += 1)
        dimensions.push(dimension(stations[index - 1], stations[index], SIDE_OFFSET));
      dimensions.push(dimension(stations[0], stations.at(-1), SIDE_OFFSET + WHOLE_STEP));
    } else dimensions.push(dimension(stations[0], stations.at(-1), SIDE_OFFSET));
    if (selected)
      reach = Math.max(
        reach,
        (stations.length > 2 ? SIDE_OFFSET + WHOLE_STEP : SIDE_OFFSET) + PILL_HEIGHT / 2
      );
  }
  return { dimensions, reach };
}

// A place along a side with what is there: core's station, its rows that move and its bend.
const stationAt = (value, station) => ({
  value,
  refs: station?.refs || [],
  moves: station?.moves,
  bend: station?.bend,
});

// Where the chain breaks along a side, with what is there: core's stations (its corners, split
// points and openings' edges), or for a selected beam (D1c) its ends instead of the openings';
// two closer than `minLength` count once, with what both hold.
function chainStations(side, along, length, minLength, beam = null) {
  const marks =
    side.stations && !beam
      ? side.stations.map((station) => stationAt(along(station.at), station))
      : [
          0,
          length,
          ...side.pieces.flatMap((piece) => [along(piece.from), along(piece.to)]),
          ...(beam ? [beam] : side.openings).flatMap((entry) => [
            along(entry.from),
            along(entry.to),
          ]),
        ].map((value) => ({ value, refs: [] }));
  const stations = [];
  for (const mark of marks
    .map((entry) => ({ ...entry, value: Math.min(Math.max(entry.value, 0), length) }))
    .sort((a, b) => a.value - b.value)) {
    const last = stations.at(-1);
    if (last && mark.value - last.value < minLength) {
      last.refs = [...last.refs, ...mark.refs];
      last.moves = last.moves || mark.moves;
      last.bend = last.bend || mark.bend;
    } else stations.push({ ...mark, refs: [...mark.refs] });
  }
  // The side's far end closes the chain, even when a station just before it was kept.
  if (length - stations.at(-1).value < minLength) stations.at(-1).value = length;
  return stations;
}

/**
 * Whether a room is too small on screen to hold its lengths (S12): its inside narrower than
 * `ROOM_MIN_PIXELS` either way.
 * @param {Point[] | null | undefined} vertices canvas units
 * @param {number} zoom screen pixels per canvas unit
 */
export function roomTooSmall(vertices, zoom) {
  if (!vertices?.length) return true;
  const xs = vertices.map((point) => point.x);
  const ys = vertices.map((point) => point.y);
  const width = (Math.max(...xs) - Math.min(...xs)) * zoom;
  const height = (Math.max(...ys) - Math.min(...ys)) * zoom;
  return width < ROOM_MIN_PIXELS || height < ROOM_MIN_PIXELS;
}
