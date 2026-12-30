import { isCutAtOpenings, openingsInBands } from './band-openings.js';
import { bandOf } from './band-rows.js';
import { buildingPlanQuestionWords } from './question-words.js';
import { cleanLength as clean } from './geometry.js';

/**
 * The question a band edit asks when it runs bands into openings (bands unit 4b, decided
 * 2026-11-25): the floor's band answers and values, a wall's band answer, a band row's underside
 * or depth, a wall's height or the ring beam's depth. Only clashes the edit makes ask, and only
 * where the band moved: an opening the edit placed or moved itself never asks (raised into a
 * lintel or sill band it pushes the band; into the ring beam it is a problem to fix, 4a). Other
 * problems (bands overlapping, a band beyond its wall) don't ask. "Fit the openings" shrinks
 * them, their other edge staying: a head down to the underside of the lowest band above it, a
 * window's sill up to the sill band's top; one that would keep no height is left as it is. Kept,
 * they are a problem to fix; a sill band is cut at them instead (2026-12-29), so its button says
 * "Cut the band". Doors go through sill bands: those don't ask.
 */

const EPS = 1e-6;
const placement = (opening) =>
  JSON.stringify([
    opening?.segmentId,
    opening?.offset,
    opening?.width,
    opening?.height,
    opening?.sillHeight,
  ]);
const openingsOf = (wall) => [...(wall?.doors || []), ...(wall?.windows || [])];
const keyOf = (opening, band) => `${opening.id}|${bandOf(band)}`;

/** A floor's openings in its bands, each with its wall; a door in a sill band is no clash. */
const clashesOf = (floor) =>
  (floor?.walls || []).flatMap((wall) =>
    openingsInBands(wall)
      .filter(({ opening, beam }) => opening.type !== 'door' || !isCutAtOpenings(beam))
      .map(({ opening, beam }) => ({ wall, opening, band: beam }))
  );

/**
 * The clashes between openings and bands the edit made by moving or adding bands.
 * @param {object} before the plan before the edit
 * @param {object} after the edit's candidate plan
 * @returns {Array<{ floorId: string, wall: object, opening: object, band: object }>}
 */
export function newBandClashes(before, after) {
  const clashes = [];
  for (const floor of after?.floors || []) {
    const previous = before?.floors?.find((entry) => entry.id === floor.id);
    const known = new Set(clashesOf(previous).map(({ opening, band }) => keyOf(opening, band)));
    const openings = new Map(
      (previous?.walls || []).flatMap(openingsOf).map((opening) => [opening.id, opening])
    );
    for (const { wall, opening, band } of clashesOf(floor)) {
      if (known.has(keyOf(opening, band))) continue;
      // Placed or moved by the edit itself: the opening ran into the band, not the other way.
      const was = openings.get(opening.id);
      if (!was || placement(was) !== placement(opening)) continue;
      clashes.push({ floorId: floor.id, wall, opening, band });
    }
  }
  return clashes;
}

/**
 * An opening's sill and head once fitted to the bands it clashes with, or null if no height is left.
 * New openings take the same rule (unit 5, `opening-heights.js`).
 */
export function fitToBands(opening, bands) {
  let sill = opening.sillHeight || 0;
  let head = sill + opening.height;
  for (const band of bands) {
    if (bandOf(band) === 'sill') sill = Math.max(sill, band.underside + band.depth);
    else head = Math.min(head, band.underside);
  }
  return head - sill > EPS ? { sill, head } : null;
}

/** Clashes grouped by opening: the opening, its wall and the bands it runs into. */
function byOpening(clashes) {
  const groups = new Map();
  for (const clash of clashes) {
    const group = groups.get(clash.opening.id) || { ...clash, bands: [] };
    group.bands.push(clash.band);
    groups.set(clash.opening.id, group);
  }
  return [...groups.values()];
}

const SHOWN = 4;

/**
 * The question's title, message and buttons, in the plan's language (G33, `options`:
 * `{ locale }`).
 * @param {ReturnType<typeof newBandClashes>} clashes
 */
export function bandClashQuestion(clashes, options = {}) {
  const words = buildingPlanQuestionWords(options);
  const { say, list } = words;
  const groups = byOpening(clashes);
  const bands = list([...new Set(clashes.map(({ band }) => words.opening(band)))]);
  const named = (group) =>
    `${words.opening(group.opening)} (${group.wall.values?.wall_label || group.wall.autoLabel})`;
  const shown = groups.slice(0, SHOWN).map(named);
  const more = groups.length - shown.length;
  const openings = list(more ? [...shown, say('{count} more', { count: more })] : shown);
  const stuck = groups.filter((group) => !fitToBands(group.opening, group.bands)).map(named);
  const names = list(stuck);
  const cut = clashes.every(({ band }) => isCutAtOpenings(band));
  return {
    // The openings the message names, for the canvas (G34).
    named: groups.slice(0, SHOWN).map(({ opening }) => ({
      kind: opening.type === 'window' ? 'window' : 'door',
      id: opening.id,
      label: words.opening(opening),
      state: 'kept',
    })),
    title: say('Openings in the way'),
    message: [
      groups.length === 1
        ? say('This edit runs {bands} into 1 opening: {openings}.', { bands, openings })
        : say('This edit runs {bands} into {count} openings: {openings}.', {
            bands,
            count: groups.length,
            openings,
          }),
      stuck.length === 1
        ? say('{names} would keep no height: fitting leaves it as it is.', { names })
        : '',
      stuck.length > 1
        ? say('{names} would keep no height: fitting leaves them as they are.', { names })
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    buttons: [
      { id: 'fit', label: say('Fit the openings') },
      { id: 'keep', label: cut ? say('Cut the band') : say("Keep them, I'll fix them") },
      { id: 'cancel', label: say('Cancel') },
    ],
  };
}

/**
 * "Fit the openings": each opening shrinks to clear the bands it runs into (changed in place).
 * @param {ReturnType<typeof newBandClashes>} clashes
 */
export function fitOpenings(clashes) {
  for (const group of byOpening(clashes)) {
    const fit = fitToBands(group.opening, group.bands);
    if (!fit) continue;
    if (group.opening.type === 'window') group.opening.sillHeight = clean(fit.sill);
    group.opening.height = clean(fit.head - fit.sill);
  }
}
