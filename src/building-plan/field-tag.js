import { sayRoomName } from './room-names.js';

/**
 * A plan field's tag, source and note, from its field state (G35, 2026-12-15; moved from the web,
 * mobile and CLI renderers, which had drifted apart). The tag after the label says where the
 * field sits, in pairs: Room side / Exterior side; This side / Other side on a free wall (both
 * its sides face its room); Whole wall / Shared wall. Inside the field, only what isn't obvious:
 * the inherited source, an empty one included, or Reset; a value set on the row with nothing to
 * return to shows nothing, as an ordinary field. Words in English, translated by `t`
 * (`presentation-tag-texts.js`).
 */

const TAG_WORDS = Object.freeze({
  room: 'Room side',
  exterior: 'Exterior side',
  this: 'This side',
  other: 'Other side',
  whole: 'Whole wall',
  shared: 'Shared wall',
});

// By core's inherit scope. A value following its wall (a door's field, a band's width) follows
// the wall's default, set on the whole wall or on a side.
const SOURCE_WORDS = Object.freeze({
  floor: 'Floor default',
  room: 'Room default',
  physical_wall: 'Wall default',
  wall_face: 'Wall default',
  schema: 'Form default',
});

const NOTE_ONE = 'This wall stands between both rooms, so a value set here applies to {rooms} too.';
const NOTE_OTHER =
  'This wall stands between these rooms, so a value set here applies to {rooms} too.';

const fill = (text, params) =>
  text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));

/**
 * Where the field sits, as a key of `TAG_WORDS`, or null.
 * @param {object | null} state core's field state
 * @returns {keyof typeof TAG_WORDS | null}
 */
export function buildingPlanFieldTagKey(state) {
  // A band row's value shows where it comes from without a position tag (bands unit 3).
  if (!state || state.untagged) return null;
  // A far side facing the same room: a free wall's other side.
  if (state.opposite) return 'other';
  if (state.outside) return 'exterior';
  if (!state.source) return null;
  if (state.scope === 'physical_wall') {
    // Nothing shares a free wall: its own fields (its thickness) carry no tag.
    if (state.freeWall) return null;
    return state.sharedWith?.length ? 'shared' : 'whole';
  }
  if (state.scope !== 'wall_face') return null; // A room's own field sits on no side (2026-12-13).
  return state.freeWall ? 'this' : 'room';
}

/**
 * The tag, source and note in the plan's language.
 * @param {(text: string) => string} t the presentation's translation
 */
export function createFieldTagPresentation(t) {
  const listed = (names) =>
    names.length < 2
      ? names.join('')
      : fill(t('{first} and {last}'), {
          first: names.slice(0, -1).join(', '),
          last: names.at(-1),
        });
  return {
    /**
     * The tag after the field's label, or null.
     * @param {object | null} state core's field state
     * @returns {string | null}
     */
    fieldTag(state) {
      const key = buildingPlanFieldTagKey(state);
      return key ? t(TAG_WORDS[key]) : null;
    },
    /**
     * What shows inside the field: the inherited source, Reset, or nothing. A value the plan
     * refused shows neither; the host knows that.
     * @param {object | null} state core's field state
     * @param {{ readOnly?: boolean }} [options]
     * @returns {{ mode: 'inherit' | 'reset', label: string, description: string } | null}
     */
    fieldSource(state, { readOnly = false } = {}) {
      const source = state?.source;
      if (!source) return null;
      if (source.mode === 'inherit') {
        const label = SOURCE_WORDS[source.scope] ? t(SOURCE_WORDS[source.scope]) : source.scope;
        return {
          mode: 'inherit',
          label,
          description: fill(t('Inherited: {source}'), { source: label }),
        };
      }
      if (source.mode === 'override' && state.inheritable && !readOnly)
        return { mode: 'reset', label: t('Reset'), description: t('Reset to inheritance') };
      return null;
    },
    /**
     * The note a Shared wall tag opens: which rooms share the wall, and that a value set here
     * applies to them too. Null for any other field.
     * @param {object | null} state core's field state
     * @returns {{ title: string, body: string } | null}
     */
    fieldNote(state) {
      if (buildingPlanFieldTagKey(state) !== 'shared') return null;
      // Each room as its field shows it, told apart by position in the plan's language.
      const rooms = listed(
        state.sharedWith.map((entry) => (entry.room ? sayRoomName(entry.room, t) : entry.name))
      );
      return {
        title: fill(t('Shared with {rooms}'), { rooms }),
        body: fill(t(state.sharedWith.length === 1 ? NOTE_ONE : NOTE_OTHER), { rooms }),
      };
    },
  };
}
