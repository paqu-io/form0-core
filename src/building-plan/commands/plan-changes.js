import { cleanLength as clean } from '../geometry.js';
import { equalValue } from '../model.js';
import { WALL_CHILDREN, wallChildren } from '../wall-children.js';
import { plainAnswer } from './element-fields.js';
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
    const physical = new Map(floor.walls.map((wall) => [wall.id, wall]));
    const wallsByFace = new Map(
      floor.rooms.flatMap((room) => room.faces.map((face) => [face.id, physical.get(face.wallId)]))
    );
    const { rows = [], ...drawn } = lists;
    for (const { id: rowId, list, answers } of rows)
      found.set(rowId, { kind: 'row', list, shown: {}, answers });
    for (const [list, kind] of Object.entries(VIEW_KINDS))
      for (const { id: elementId, ...shown } of drawn[list] ?? [])
        found.set(elementId, {
          kind: shown.free ? 'free_wall' : kind,
          name: shown.name,
          room: shown.room,
          shown,
          answers: answersOf(floor, kind, elementId),
          ...(kind === 'wall'
            ? {
                thicknessContext: {
                  floor: floor.id,
                  exposure: wallsByFace.get(elementId)?.exposure,
                  source: wallsByFace.get(elementId)?.provenance?.wall_thickness,
                },
              }
            : {}),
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
    // One nobody labelled has core's own label in its row, until that is emptied.
    const { wall_label: label = wall.autoLabel, ...own } = answers(wall);
    return {
      wall_label: label,
      ...own,
      ...answers(side),
      ...Object.fromEntries(outsideAnswers),
    };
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

const plain = (value) => (typeof value === 'number' ? clean(value) : plainAnswer(value));

/** Less than a millionth apart is rounding: a wall turned at one end has the other where it was. */
const NEAR = 1e-6;

function isSame(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < NEAR;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return equalValue(a, b);
  const names = Object.keys(a);
  return (
    names.length === Object.keys(b).length &&
    names.every((name) => Object.hasOwn(b, name) && isSame(a[name], b[name]))
  );
}

/** What is not the same in `a` and `b`, by name, before and after. */
const differ = (a = {}, b = {}) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .map((field) => ({ field, from: plain(a[field]), to: plain(b[field]) }))
    .filter(({ from, to }) => !isSame(from, to));

/** Seen from the same rooms as before: how far from the left end of its wall, in each. */
function sideDifferences({ from, to }) {
  const same = from.length === to.length && from.every(({ id }, index) => id === to[index].id);
  if (!same) return [{ field: 'sides', from, to }];
  return to
    .map(({ wall, offset }, index) => ({
      field: 'offset',
      wall,
      from: from[index].offset,
      to: offset,
    }))
    .filter((side) => !isSame(side.from, side.to));
}

/** Only explain a default switch when provenance proves both floor providers, not equal values. */
function thicknessReason(before, after) {
  if (
    !before ||
    !after ||
    before.floor !== after.floor ||
    before.exposure === after.exposure ||
    !['interior', 'exterior'].includes(before.exposure) ||
    !['interior', 'exterior'].includes(after.exposure)
  )
    return null;
  const follows = (context, field) => {
    const source = context.source;
    return (
      source?.mode === 'inherit' &&
      source.scope === 'floor' &&
      source.providers?.length > 0 &&
      source.providers.every(
        (provider) => provider.id === context.floor && provider.field === field
      )
    );
  };
  const from = `floor_${before.exposure}_wall_thickness`;
  const to = `floor_${after.exposure}_wall_thickness`;
  if (!follows(before, from) || !follows(after, to)) return null;
  return {
    code: `wall_became_${after.exposure}`,
    source: { scope: 'floor', id: after.floor, field: to },
  };
}

function differences(before, after) {
  // A wall that gains or loses a neighbour has no outside any more, or a new one: `sharedWith`.
  const compared = (name) =>
    !name.endsWith('_outside') || (name in before.answers && name in after.answers);
  const reason = thicknessReason(before.thicknessContext, after.thicknessContext);
  const shown = differ(before.shown, after.shown).map((entry) =>
    entry.field === 'thickness' && reason ? { ...entry, reason } : entry
  );
  // A label emptied, or typed as the one the wall already goes by, leaves its name as it was.
  const isTold = (field) =>
    SHOWN_ANSWERS.has(field) &&
    (!field.endsWith('_label') || shown.some((entry) => entry.field === 'name'));
  return [
    ...shown.flatMap((entry) => (entry.field === 'sides' ? sideDifferences(entry) : [entry])),
    ...differ(before.answers, after.answers).filter(
      ({ field }) => !isTold(field) && compared(field)
    ),
  ];
}

const entry = (id, { kind, name, list, room }) => ({
  kind,
  id,
  ...(name ? { name } : {}),
  ...(list ? { list } : {}),
  ...(room ? { room } : {}),
});

/**
 * @param {object} before the plan before the edit
 * @param {object} after the plan after it
 * @param {(text: string) => string} t the plan's language
 * @returns {{ created: object[], changed: object[], removed: object[] }} `changed`'s `what`: each
 *   thing that differs, named as `inspect` shows it or by its field's name, before and after
 *   (`{ field, from, to }`; an offset with the `wall` it is along). An author's own row has its
 *   `list`, and one that is removed the `answers` it had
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
    removed: [...old]
      .filter(([id]) => !now.has(id))
      .map(([id, element]) => ({
        ...entry(id, element),
        ...(element.kind === 'row' ? { answers: element.answers } : {}),
      })),
  };
}
