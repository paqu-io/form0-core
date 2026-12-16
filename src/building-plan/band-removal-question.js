import { BAND_VALUE_FIELDS, bandKind, bandOf } from './band-rows.js';
import { copyBuildingPlanData as copy, own } from './model.js';
import { buildingPlanQuestionWords } from './question-words.js';

/**
 * A No that removes band rows with values of their own asks first (bands unit 4c, decided
 * 2026-11-25): a wall's answer set to No (or reset to the floor's No), or the floor's answer set to
 * No, would drop rows whose underside, depth or width the row set itself (typed, or pushed by an
 * opening). Remove them, or Cancel; on the floor's No (every such wall following the floor),
 * also keep those walls' bands: each gets its own Yes and keeps its row. Removing a row from a
 * wall's Beams list confirms as the list does and doesn't ask.
 */

const YES = Object.freeze({ choice: [{ value: 'yes', label: 'Yes' }], other: [] });

const answerOf = (wall, band) => wall?.properties?.[band.wall]?.choice?.[0]?.value ?? null;

/**
 * The band rows with values of their own the edit removes by a No.
 * @returns {Array<{ wall: object, row: object, band: object, inherited: boolean }>} `wall` is the
 *   candidate's; `inherited`: the wall follows the floor's answer
 */
export function removedOwnBands(before, after, operation) {
  if (operation?.type === 'remove_opening') return [];
  const removed = [];
  for (const floor of after?.floors || []) {
    const previous = before?.floors?.find((entry) => entry.id === floor.id);
    for (const wall of floor.walls) {
      const was = previous?.walls.find((entry) => entry.id === wall.id);
      for (const row of was?.beams || []) {
        const band = bandKind(bandOf(row));
        if (!band || !row.ownValues?.length || answerOf(wall, band) === 'yes') continue;
        if ((wall.beams || []).some((entry) => bandOf(entry) === band.kind)) continue;
        removed.push({ wall, row, band, inherited: !own(wall.overrides || {}, band.wall) });
      }
    }
  }
  return removed;
}

/** "underside 2.6 m, width 150 mm": the values a row set itself, as their fields show them. */
function ownValuesText(row, words) {
  const { say } = words;
  return row.ownValues
    .map((key) => {
      const value = words.value(row[key], BAND_VALUE_FIELDS[key]);
      if (key === 'underside') return say('underside {value}', { value });
      if (key === 'depth') return say('depth {value}', { value });
      return say('width {value}', { value });
    })
    .join(', ');
}

/**
 * The question's title, message and buttons, in the plan's language and units (G33,
 * `options`: `{ locale, measurementSystem }`).
 */
export function bandRemovalQuestion(removed, options = {}) {
  const words = buildingPlanQuestionWords(options);
  const { say } = words;
  const labelOf = (wall) => wall.values?.wall_label || wall.autoLabel;
  const who = ({ wall, row }) =>
    say("{wall}'s {band}", { wall: labelOf(wall), band: words.opening(row) });
  const one = removed.length === 1;
  return {
    // The walls whose band goes, for the canvas (G34).
    named: removed.map(({ wall }) => ({
      kind: 'wall',
      id: wall.id,
      label: labelOf(wall),
      state: 'kept',
    })),
    title: say('Bands with values of their own'),
    message: one
      ? say('{band} has values of its own ({values}). Remove it?', {
          band: who(removed[0]),
          values: ownValuesText(removed[0].row, words),
        })
      : say('These bands have values of their own: {list}. Remove them?', {
          list: words.series(
            removed.map((entry) => `${who(entry)} (${ownValuesText(entry.row, words)})`)
          ),
        }),
    buttons: [
      { id: 'remove', label: one ? say('Remove it') : say('Remove them') },
      ...(removed.every((entry) => entry.inherited)
        ? [
            {
              id: 'keep-bands',
              label: one ? say("Keep this wall's band") : say("Keep those walls' bands"),
            },
          ]
        : []),
      { id: 'cancel', label: say('Cancel') },
    ],
  };
}

/** "Keep those walls' bands": each wall answers Yes itself and keeps its row (changed in place). */
export function keepOwnBands(removed) {
  for (const { wall, row, band } of removed) {
    wall.overrides = { ...(wall.overrides || {}), [band.wall]: copy(YES) };
    wall.properties = { ...(wall.properties || {}), [band.wall]: copy(YES) };
    (wall.beams ||= []).push(copy(row));
  }
}
