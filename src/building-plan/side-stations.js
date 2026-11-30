import { GEOMETRY_EPSILON, dot, subtract } from './geometry.js';

/**
 * A room side's stations (step 4, 4a, 2026-11-30): where its chain of lengths breaks, in order
 * along the side, each with what is there, by id: the side's corners (room vertices), its rows'
 * split points (the vertex where one row's stretch meets the next) and its openings' edges (the
 * start is the edge nearer the side's start). Things at one point share a station. A host builds a
 * typed length's `set_length` from two stations (`length-commands.js`) without any geometry.
 */

/**
 * @typedef {{ kind: 'corner' | 'split', vertexId: string }
 *   | { kind: 'opening', openingId: string, edge: 'start' | 'end' }} LengthRef
 */

/**
 * @param {{ start: object, end: object, tangent: object }} frame the side, in plan units
 * @param {{ startId: string, endId: string, splits: Array<{ point: object, vertexId: string }>,
 *   openings: Array<{ subjectId: string, from: object, to: object }> }} parts
 * @returns {Array<{ at: object, refs: LengthRef[] }>} `at` in the frame's units
 */
export function buildingPlanSideStations(frame, { startId, endId, splits, openings }) {
  const along = (point) => dot(subtract(point, frame.start), frame.tangent);
  const marks = [
    { at: frame.start, ref: { kind: 'corner', vertexId: startId } },
    ...openings.flatMap((opening) => [
      { at: opening.from, ref: { kind: 'opening', openingId: opening.subjectId, edge: 'start' } },
      { at: opening.to, ref: { kind: 'opening', openingId: opening.subjectId, edge: 'end' } },
    ]),
    ...splits.map((split) => ({
      at: split.point,
      ref: { kind: 'split', vertexId: split.vertexId },
    })),
    { at: frame.end, ref: { kind: 'corner', vertexId: endId } },
  ].map((mark) => ({ ...mark, along: along(mark.at) }));
  // A stable sort keeps the order above among things at one point.
  marks.sort((a, b) => a.along - b.along);
  const stations = [];
  for (const mark of marks) {
    const last = stations.at(-1);
    if (last && mark.along - last.along <= GEOMETRY_EPSILON) last.refs.push(mark.ref);
    else stations.push({ at: { x: mark.at.x, y: mark.at.y }, along: mark.along, refs: [mark.ref] });
  }
  return stations.map(({ at, refs }) => ({ at, refs }));
}
