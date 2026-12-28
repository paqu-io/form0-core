import { BAND_KINDS } from '../schema/building-plan-floors.js';
import { NEW_BEAM_DEPTH } from './beam-defaults.js';
import { cleanLength as clean, distance } from './geometry.js';

/**
 * Band rows (bands unit 2, decided 2026-11-24, B): a wall whose ring beam, lintel band or sill band
 * answer is Yes has one row of that band in its Beams list per segment, kept by the engine after
 * every edit, the way a room's outline keeps its wall rows. A band row spans its whole segment;
 * its underside and depth are the floor's and its width the wall's thickness, unless the row sets
 * its own (`ownValues`, unit 3: typed in its row, or pushed by an opening; Reset returns it); the
 * ring beam's top is its wall's top. A No removes the row; removing the row sets the wall's
 * answer to No (`opening-operations.js`). Its `wall_beam_band` tells it from a beam added by hand.
 */

export const BAND_FIELD = 'wall_beam_band';
/** Until the floor's underside is typed: a new window's head (0.9 + 1.2) and its sill. */
const LINTEL_UNDERSIDE = 2.1;
const SILL_TOP = 0.9;
/**
 * Until the floor's depth is typed: lintel and sill bands 150 mm (decided 2026-11-26); the ring
 * beam as a beam added by hand.
 */
const BAND_DEPTH = 0.15;

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/** What a band row may set itself, and where it comes from otherwise. */
export const BAND_OWN_VALUES = Object.freeze({
  underside: 'floor',
  depth: 'floor',
  width: 'physical_wall',
});

/** The wall beam field of each value a band row may set itself. */
export const BAND_VALUE_FIELDS = Object.freeze({
  underside: 'wall_beam_underside',
  depth: 'wall_beam_depth',
  width: 'wall_beam_width',
});

/**
 * A retiring wall's band rows' own values, as the removed wall's question lists them (G36,
 * 2026-12-16: a band goes with its wall; what its row set itself is the wall's own answer).
 * `subject`: the wall as the derived core carries it, a beam's width as `crossWidth`.
 * @returns {Array<{ scope: 'wall', band: string, key: string, property: string, value: number }>}
 */
export function heldBandValues(subject) {
  return (subject.openings || []).flatMap((entry) => {
    const band = bandKind(bandOf(entry));
    return band
      ? (entry.ownValues || []).map((key) => ({
          scope: 'wall',
          band: band.title,
          key,
          property: BAND_VALUE_FIELDS[key],
          value: key === 'width' ? entry.crossWidth : entry[key],
        }))
      : [];
  });
}

/** Whether a band row sets this value itself. */
export function ownsValue(row, key) {
  return Array.isArray(row?.ownValues) && row.ownValues.includes(key);
}

/** A band row's own values with `key` added or taken out. */
export function withOwnValue(row, key, owned) {
  const rest = (row.ownValues || []).filter((entry) => entry !== key);
  row.ownValues = owned ? [...rest, key] : rest;
  if (!row.ownValues.length) delete row.ownValues;
}

/** A wall beam's band kind (ring, lintel, sill), or null for a beam added by hand. */
export function bandOf(beam) {
  return beam?.values?.[BAND_FIELD]?.choice?.[0]?.value ?? null;
}

/** The band entry (`BAND_KINDS`) for a kind. */
export function bandKind(kind) {
  return BAND_KINDS.find((entry) => entry.kind === kind) || null;
}

/** A kind as the hidden field's choice value, or null for a beam added by hand. */
export function bandValue(kind) {
  const band = bandKind(kind);
  return band ? { choice: [{ value: band.kind, label: band.title }], other: [] } : null;
}

/** The wall's answer for a band ('yes', 'no' or null). */
function answerOf(wall, band) {
  return wall.properties?.[band.wall]?.choice?.[0]?.value ?? null;
}

/** A band row's size and height: its own values, else the floor's and the wall's. */
function bandSize(floor, wall, band, row) {
  const value = (suffix) => floor.values?.[`${band.floor}_${suffix}`];
  const own = (key, inherited) => (ownsValue(row, key) ? row[key] : inherited);
  const fallback = band.kind === 'ring' ? NEW_BEAM_DEPTH : BAND_DEPTH;
  const depth = own('depth', finite(value('depth')) ? value('depth') : fallback);
  const width = own('width', wall.properties?.wall_thickness ?? null);
  if (band.kind === 'ring') {
    const height = wall.properties?.wall_height;
    return { depth, width, underside: finite(height) ? clean(height - depth) : null };
  }
  const typed = value('underside');
  const inherited = finite(typed)
    ? typed
    : band.kind === 'lintel'
      ? LINTEL_UNDERSIDE
      : clean(SILL_TOP - depth);
  return { depth, width, underside: own('underside', inherited) };
}

/**
 * Keep every wall's band rows in step with its answers and the floor's values.
 *
 * @param {object} floor the stored floor (changed in place)
 * @param {() => string} createId
 * @returns {boolean} whether a band was added, taken away or sized anew (its length aside, always
 *   its wall's)
 */
export function keepBandRows(floor, createId) {
  let changed = false;
  for (const wall of floor?.walls || []) {
    const beams = wall.beams || [];
    const kept = new Set();
    const added = [];
    for (const segment of wall.segments)
      for (const band of BAND_KINDS) {
        if (answerOf(wall, band) !== 'yes') continue;
        let row = beams.find(
          (beam) => bandOf(beam) === band.kind && beam.segmentId === segment.id && !kept.has(beam)
        );
        if (!row) {
          row = {
            id: createId(),
            type: 'beam',
            segmentId: segment.id,
            values: { [BAND_FIELD]: bandValue(band.kind) },
          };
          added.push(row);
        }
        kept.add(row);
        const size = bandSize(floor, wall, band, row);
        changed ||= Object.keys(size).some((name) => row[name] !== size[name]);
        Object.assign(row, {
          offset: 0,
          length: clean(distance(segment.start, segment.end)),
          ...size,
        });
      }
    // A second row of one band on a segment (a Rejoin of parts that differed) goes with the rest.
    wall.beams = [...beams.filter((beam) => !bandOf(beam) || kept.has(beam)), ...added];
    changed ||= added.length > 0 || wall.beams.length !== beams.length;
  }
  return changed;
}
