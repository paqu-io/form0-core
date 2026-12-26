import { equalValue } from '../model.js';
import { WALL_CHILDREN, wallChildren } from '../wall-children.js';
import { VIEW_KINDS, floorView } from './plan-view.js';

/**
 * What an edit did, by element (2026-12-26): what it made, changed and removed, each with its kind,
 * id and name. Core's own `changes` are paths into the stored plan, dozens for one moved room; and
 * an edit can do more than was asked (a shortened shared wall becomes two, a removed room takes its
 * walls and their doors), which "applied" alone would hide.
 */

/** Every element of the plan by its id: how it is shown, and the answers it keeps. */
function elements(plan, t) {
  const found = new Map();
  plan.floors.forEach((floor, index) => {
    const { id, name, elevation, clearHeight, ...lists } = floorView(floor, index, t);
    found.set(id, {
      kind: 'floor',
      name,
      shown: { name, elevation, clearHeight },
      answers: floor.values,
    });
    for (const [list, kind] of Object.entries(VIEW_KINDS))
      for (const { id: elementId, ...shown } of lists[list])
        found.set(elementId, {
          kind,
          name: shown.name,
          room: shown.room,
          shown,
          answers: answersOf(floor, kind, elementId),
        });
  });
  return found;
}

function answersOf(floor, kind, id) {
  const answers = (subject) => ({ ...subject?.values, ...subject?.properties });
  if (kind === 'room') return answers(floor.rooms.find((room) => room.id === id));
  if (kind === 'wall') {
    const face = floor.rooms.flatMap((room) => room.faces).find((entry) => entry.id === id);
    const wall = floor.walls.find((entry) => entry.id === face.wallId);
    const side = (wall.sides || []).find((entry) => entry.id === face.sideId);
    // What is outside an exterior wall is answered on it too, under names of its own.
    const outside = (wall.sides || []).find(({ roomId }) => !roomId);
    const outsideAnswers = Object.entries(answers(outside)).map(([name, value]) => [
      `${name}_outside`,
      value,
    ]);
    return { ...answers(wall), ...answers(side), ...Object.fromEntries(outsideAnswers) };
  }
  return answers(
    floor.walls
      .flatMap(wallChildren)
      .concat(floor.rooms.flatMap((room) => [...room.columns, ...room.beams]))
      .find((entry) => entry.id === id)
  );
}

/** Answers `shown` already gives in its own words. */
const SHOWN_ANSWERS = new Set([
  'floor_name',
  'floor_elevation',
  'floor_structural_clear_height',
  'room_name',
  'wall_label',
  'wall_thickness',
  'wall_height',
  'door_label',
  'window_label',
  'wall_beam_label',
  ...WALL_CHILDREN.flatMap(({ fields }) => fields.map(([name]) => name)),
  'column_label',
  'column_width',
  'column_depth',
  'beam_label',
  'beam_length',
  'beam_width',
  'beam_depth',
]);

function differences(before, after) {
  const differ = (a = {}, b = {}) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
      (key) => !equalValue(a[key] ?? null, b[key] ?? null)
    );
  // A wall that gains or loses a neighbour has no outside any more, or a new one: `sharedWith`.
  const compared = (name) =>
    !name.endsWith('_outside') || (name in before.answers && name in after.answers);
  return [
    ...differ(before.shown, after.shown),
    ...differ(before.answers, after.answers).filter(
      (name) => !SHOWN_ANSWERS.has(name) && compared(name)
    ),
  ];
}

const entry = (id, { kind, name, room }) => ({
  kind,
  id,
  ...(name ? { name } : {}),
  ...(room ? { room } : {}),
});

/**
 * @param {object} before the plan before the edit
 * @param {object} after the plan after it
 * @param {(text: string) => string} t the plan's language
 * @returns {{ created: object[], changed: object[], removed: object[] }} `changed`'s `what` names
 *   what differs, as `inspect` shows it or by its field's name
 */
export function planChanges(before, after, t) {
  const old = elements(before, t);
  const now = elements(after, t);
  const changed = [];
  for (const [id, element] of now) {
    const what = old.has(id) ? differences(old.get(id), element) : [];
    if (what.length) changed.push({ ...entry(id, element), what });
  }
  return {
    created: [...now].filter(([id]) => !old.has(id)).map(([id, element]) => entry(id, element)),
    changed,
    removed: [...old].filter(([id]) => !now.has(id)).map(([id, element]) => entry(id, element)),
  };
}
