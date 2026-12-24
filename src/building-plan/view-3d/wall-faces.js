import { cross, distance, dot, subtract } from '../geometry.js';
import { NEAR, along, stations } from './wall-stretches.js';
import { dashedLine, line, shadeOf, upright } from './shapes.js';
import { standsOut } from './floor-facts.js';

/**
 * A stretch of wall as drawn (3D view): the rectangles left around its doors and windows, its
 * bands and beams as stripes of the same surface (no second surface to flicker against it), and
 * its lines. A wall of unknown height ends in a dashed line, as in Front.
 */

/**
 * The doors and windows in a stretch: where along it, and between which levels. Against another
 * wall only its own: that wall's door there is a hole in front of it, not in it.
 */
function holesIn(stretch, openings, top) {
  const place = (point) => {
    const offset = subtract(point, stretch.start);
    return { t: dot(offset, stretch.tangent), off: dot(offset, stretch.normal) };
  };
  return openings.flatMap((opening) => {
    if (opening.head === null || opening.sill >= top - NEAR) return [];
    if (stretch.against.length && opening.wallId !== stretch.wallId) return [];
    const [a, b, c, d] = opening.polygon;
    const sides = opening.polygon.length
      ? [
          [a, b],
          [d, c],
        ]
      : [opening.points];
    return sides.flatMap((side) => {
      const ends = side.map(place);
      if (ends.some(({ off }) => Math.abs(off) >= 2 * NEAR)) return [];
      const from = Math.max(stretch.from, Math.min(ends[0].t, ends[1].t));
      const to = Math.min(stretch.to, Math.max(ends[0].t, ends[1].t));
      return to - from > NEAR
        ? [{ opening, from, to, sill: opening.sill, head: Math.min(opening.head, top) }]
        : [];
    });
  });
}

function toSegment(point, { start, end }) {
  const run = subtract(end, start);
  const size = dot(run, run);
  const at = size ? Math.max(0, Math.min(1, dot(subtract(point, start), run) / size)) : 0;
  return Math.hypot(point.x - start.x - run.x * at, point.y - start.y - run.y * at);
}

/** The bands and beams of a wall in one of its stretches. */
function stripesIn(stretch, wall) {
  const drawn = wall.beams.filter(
    (beam) => beam.bottom !== null && !(beam.band === 'ring' && wall.height === null)
  );
  const place = (point) => dot(subtract(point, stretch.start), stretch.tangent);
  const stripes = [];
  // A band runs on round its wall's ends and corners: each place shows the nearest segment's.
  const cuts = stations(
    wall.segments.flatMap(({ start, end }) => [place(start), place(end)]),
    stretch.from,
    stretch.to
  );
  for (const [index, from] of cuts.slice(0, -1).entries()) {
    const to = cuts[index + 1];
    const middle = along(stretch, (from + to) / 2);
    const distances = wall.segments.map((segment) => toSegment(middle, segment));
    const nearest = wall.segments[distances.indexOf(Math.min(...distances))];
    for (const beam of drawn)
      if (beam.band && beam.frame.start === nearest.start) stripes.push({ beam, from, to });
  }
  for (const beam of drawn) {
    if (beam.band || standsOut(beam)) continue;
    const { frame } = beam;
    if (Math.abs(cross(frame.tangent, stretch.tangent)) > 1e-6) continue;
    const middle = subtract(along(stretch, (stretch.from + stretch.to) / 2), frame.start);
    if (Math.abs(Math.abs(cross(frame.tangent, middle)) - (beam.thickness || 0) / 2) > 2 * NEAR)
      continue;
    const ends = [beam.from, beam.to].map((offset) =>
      place({
        x: frame.start.x + frame.tangent.x * offset,
        y: frame.start.y + frame.tangent.y * offset,
      })
    );
    const from = Math.max(stretch.from, Math.min(...ends));
    const to = Math.min(stretch.to, Math.max(...ends));
    if (to - from > NEAR) stripes.push({ beam, from, to });
  }
  return stripes;
}

/** A level line along a stretch, left out where a hole crosses it. */
function levelLine(stretch, level, holes, { from = stretch.from, to = stretch.to, dashed } = {}) {
  const result = [];
  let start = from;
  const until = (end) => {
    if (end - start <= NEAR) return;
    const [a, b] = [along(stretch, start), along(stretch, end)];
    result.push(...(dashed ? dashedLine(a, b, level) : line(a, level, b, level)));
  };
  const crossing = holes
    .filter((hole) => hole.sill <= level + NEAR && (hole.head > level + NEAR || hole.reaches))
    .sort((a, b) => a.from - b.from);
  for (const hole of crossing) {
    until(Math.min(hole.from, to));
    start = Math.max(start, hole.to);
  }
  until(to);
  return result;
}

/** Whether a wall's surface runs on past a stretch's end: no line between the two. */
function runsOn(stretch, end, top, all) {
  const point = along(stretch, end);
  return all.some(
    (other) =>
      other !== stretch &&
      Math.abs(other.top - top) < NEAR &&
      dot(other.normal, stretch.normal) > 0.9999 &&
      [other.from, other.to].some((at) => distance(along(other, at), point) < 6 * NEAR)
  );
}

/**
 * @param {object} stretch `wallStretches`', with its wall's drawn `top`
 * @param {{ wall: object, openings: object[], stretches: object[], own: (id: string) => boolean }}
 *   context `own`: whether an element is the one the view is about
 */
export function wallFace(stretch, { wall, openings, stretches, own }) {
  const { from, to, bottom, top, normal } = stretch;
  const unknown = wall.height === null;
  const shade = shadeOf(normal);
  const holes = holesIn(stretch, openings, top).map((hole) => ({
    ...hole,
    reaches: hole.head >= top - NEAR,
  }));
  const stripes = stripesIn(stretch, wall).filter(
    ({ beam }) => beam.bottom < top - NEAR && beam.top > bottom + NEAR
  );
  const across = stations(
    [...holes, ...stripes].flatMap((entry) => [entry.from, entry.to]),
    from,
    to
  );
  const levels = stations(
    [
      ...holes.flatMap((hole) => [hole.sill, hole.head]),
      ...stripes.flatMap(({ beam }) => [beam.bottom, beam.top]),
    ],
    bottom,
    top
  );
  const surfaces = new Map();
  for (const [column, left] of across.slice(0, -1).entries())
    for (const [row, low] of levels.slice(0, -1).entries()) {
      const [right, high] = [across[column + 1], levels[row + 1]];
      const [t, z] = [(left + right) / 2, (low + high) / 2];
      if (holes.some((hole) => hole.from < t && hole.to > t && hole.sill < z && hole.head > z))
        continue;
      const stripe = stripes.find(
        (entry) => entry.from < t && entry.to > t && entry.beam.bottom < z && entry.beam.top > z
      );
      const tone = stripe ? 'band' : 'wall';
      const isOwn = own(wall.id) || Boolean(stripe && own(stripe.beam.id));
      const key = `${tone}:${isOwn}`;
      if (!surfaces.has(key))
        surfaces.set(key, { tone, own: isOwn, shade, unknown, positions: [] });
      surfaces
        .get(key)
        .positions.push(...upright(along(stretch, left), along(stretch, right), low, high, normal));
    }

  const upTo = (end) => line(along(stretch, end), bottom, along(stretch, end), top);
  const edges = [
    ...levelLine(stretch, bottom, holes),
    ...levelLine(stretch, top, holes, { dashed: unknown }),
    ...[from, to].flatMap((end) => (runsOn(stretch, end, top, stretches) ? [] : upTo(end))),
  ];
  const thin = stripes.flatMap(({ beam, ...span }) => [
    ...[beam.bottom, beam.top]
      .filter((level) => level > bottom + NEAR && level < top - NEAR)
      .flatMap((level) => levelLine(stretch, level, holes, span)),
    ...[span.from, span.to]
      .filter((end) => end > from + NEAR && end < to - NEAR && !beam.band)
      .flatMap((end) =>
        line(along(stretch, end), beam.bottom, along(stretch, end), Math.min(beam.top, top))
      ),
  ]);
  const outlines = holes.map((hole) => {
    const [a, b] = [along(stretch, hole.from), along(stretch, hole.to)];
    return {
      own: own(hole.opening.id),
      positions: [
        ...line(a, Math.max(hole.sill, bottom), a, hole.head),
        ...line(b, Math.max(hole.sill, bottom), b, hole.head),
        ...(hole.sill > bottom + NEAR ? line(a, hole.sill, b, hole.sill) : []),
        ...(hole.reaches ? [] : line(a, hole.head, b, hole.head)),
      ],
    };
  });
  return {
    surfaces: [...surfaces.values()],
    edges,
    thin,
    outlines,
    openingIds: holes.map((hole) => hole.opening.id),
  };
}
