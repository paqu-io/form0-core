import { bandOf } from './band-rows.js';

/**
 * Doors and windows that reach into a band (ring beam, lintel or sill band) on their wall's segment:
 * overlapping it along the wall and in height; touching isn't reaching in, unknown heights aren't
 * judged. What becomes of it is the band's: a sill band is cut at the opening, doors and windows
 * alike, its row still the length of its wall (decided 2026-12-29, as the IFC export cuts it); a
 * lintel band or the ring beam is a problem to fix (`plan-problems.js`). A band edit that runs one
 * into openings asks about both (`band-clash-question.js`).
 */

const EPS = 1e-6;
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
export const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;

/** Whether a band is cut where an opening reaches into it. */
export const isCutAtOpenings = (beam) => bandOf(beam) === 'sill';

/** A band's place in height, or null while unknown. */
export function bandSpan(beam) {
  if (!bandOf(beam) || !finite(beam.underside) || !finite(beam.depth)) return null;
  return { beam, bottom: beam.underside, top: beam.underside + beam.depth };
}

/** Whether two wall children on one segment overlap along it. */
export function alongWall(a, aLength, b, bLength) {
  return (
    a.segmentId === b.segmentId &&
    overlap(a.offset, a.offset + aLength, b.offset, b.offset + bLength)
  );
}

/**
 * A wall's openings with each band they reach into.
 * @param {object} wall
 * @param {Array<{ beam: object, bottom: number, top: number }>} [bands] its `bandSpan`s
 * @returns {Array<{ opening: object, beam: object, sill: number, head: number, bottom: number,
 *   top: number }>} heights from the floor: the opening's sill and head, the band's bottom and top
 */
export function openingsInBands(wall, bands = (wall.beams || []).map(bandSpan).filter(Boolean)) {
  if (!bands.length) return [];
  return [...(wall.doors || []), ...(wall.windows || [])]
    .filter((opening) => finite(opening.height))
    .flatMap((opening) => {
      const sill = opening.sillHeight || 0;
      const head = sill + opening.height;
      return bands
        .filter(
          ({ beam, bottom, top }) =>
            alongWall(opening, opening.width, beam, beam.length) && overlap(sill, head, bottom, top)
        )
        .map((band) => ({ opening, ...band, sill, head }));
    });
}

/**
 * Where openings take a band's whole height away, along its segment: nothing of it is left there.
 * @returns {Array<[number, number]>} from and to, metres along the segment
 */
export function bandCutsThrough(wall, beam) {
  const span = isCutAtOpenings(beam) && bandSpan(beam);
  if (!span) return [];
  return openingsInBands(wall, [span])
    .filter(({ sill, head, bottom, top }) => sill <= bottom + EPS && head >= top - EPS)
    .map(({ opening }) => [opening.offset, opening.offset + opening.width])
    .sort((a, b) => a[0] - b[0]);
}
