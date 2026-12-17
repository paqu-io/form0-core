import { bandEntryLabel } from './derive/band-join-values.js';
import { buildingPlanQuestionWords } from './question-words.js';
import { roomPart } from './room-names.js';

const nameText = (value) =>
  typeof value === 'string'
    ? value
    : (value?.other?.[0]?.label ?? value?.choice?.[0]?.label ?? value?.choice?.[0]?.value);

/** A room's position on its floor (1-based), for telling rooms with the same name apart. */
function roomNumber(snapshot, id) {
  for (const floor of snapshot.floors) {
    const index = floor.rooms.findIndex((room) => room.id === id);
    if (index >= 0) return index + 1;
  }
  return null;
}

/**
 * The other rooms a physical wall stands between, named as this question names them: a room's
 * name, with its position when two of the wall's rooms share a name (a shared wall shown as
 * shared, 2026-11-23: its entry's whole-wall fields name them). Without a room of its own (a
 * physical wall's own row), every room when there are two or more, else none.
 * @param {object} floor
 * @param {object} wall the physical wall
 * @param {string | null | undefined} roomId the entry's room
 * @returns {Array<{ roomId: string, name: string, room: ReturnType<typeof roomPart> }>} `name` in
 *   English; `room` what names it, for the Shared wall note in the plan's language
 */
export function sharedWallRooms(floor, wall, roomId) {
  const rooms = floor.rooms.filter(
    (room) =>
      wall.sides?.some((side) => side.roomId === room.id) ||
      room.faces.some((face) => face.wallId === wall.id)
  );
  const names = rooms.map(
    (room) => nameText(room.values?.room_name) || `Room ${floor.rooms.indexOf(room) + 1}`
  );
  const named = rooms.map((room, index) => ({
    roomId: room.id,
    name:
      names.filter((name) => name === names[index]).length > 1
        ? `${names[index]} (room ${floor.rooms.indexOf(room) + 1})`
        : names[index],
    // What names it, for the note in the plan's language (refusals unit): `name` is English.
    room: roomPart(room, floor.rooms, rooms),
  }));
  if (roomId) return named.filter((entry) => entry.roomId !== roomId);
  return named.length > 1 ? named : [];
}

/** A wall's name; its automatic label when the typed one is still being chosen. */
function wallName(snapshot, id, typed = true) {
  for (const floor of snapshot.floors)
    for (const wall of floor.walls)
      if (wall.id === id || (wall.sides || []).some((side) => side.id === id))
        return (typed && wall.values?.wall_label) || wall.autoLabel || null;
  return null;
}

/** The wall `id` names: itself, or the wall one of its sides is on. */
function wallId(snapshot, id) {
  for (const floor of snapshot.floors)
    for (const wall of floor.walls)
      if (wall.id === id || (wall.sides || []).some((side) => side.id === id)) return wall.id;
  return id;
}

/** What a difference is about, as a person reads it: the field, and the side for a surface. */
function entryLabel(entry, choice, snapshot, specifications, words) {
  if (entry.kind === 'band') return words.t(bandEntryLabel(entry));
  const field = words.field(
    specifications,
    entry.key,
    entry.key === 'wall_label' ? 'Wall label' : entry.key
  );
  if (entry.kind !== 'side') return field;
  let roomId = null;
  for (const floor of snapshot.floors)
    for (const wall of floor.walls)
      if (wall.id === choice.subjectId)
        roomId = wall.sides.find((side) => side.id === entry.sideId)?.roomId ?? null;
  return words.onSide(field, snapshot, roomId);
}

/**
 * Who each option stands for: a room (with its position when two rooms share a name), or a wall
 * for a rejoin. `rooms` are the room names alone; `names` add the wall when one room gives two
 * sets of values (two of its walls join one).
 */
function optionNames(choice, snapshot, words) {
  if (choice.origin === 'rejoin') {
    const names = choice.options.map(
      (option, index) => option.label || words.say('portion {number}', { number: index + 1 })
    );
    return { names, rooms: names };
  }
  const base = choice.options.map((option) => words.source(snapshot, option.id));
  const rooms = base.map((name, index) => {
    const { id } = choice.options[index];
    const clash = choice.options.some(
      (other, at) => at !== index && base[at] === name && other.id !== id
    );
    const number = clash ? roomNumber(snapshot, id) : null;
    return number ? words.say('{name} (room {number})', { name, number }) : name;
  });
  const names = rooms.map((name, index) => {
    const { id, label } = choice.options[index];
    const twin = choice.options.some((other, at) => at !== index && other.id === id);
    return label && twin ? `${name} (${label})` : name;
  });
  return { names, rooms };
}

/**
 * The question for values that walls give differently before an edit is accepted (see
 * `shared-value-choices.js`), in words a person reads: which wall, which rooms or portions, the
 * fields' labels and the values with units. One difference keeps the wording decided on
 * 2026-11-16; several are summarised in one question with one choice of whose values apply, and
 * a mixed result is edited on the wall afterwards. In the plan's language and units (G33,
 * `options`: `{ locale, measurementSystem }`).
 */
export function sharedValueQuestion(choice, snapshot, specifications, options = {}) {
  const words = buildingPlanQuestionWords(options);
  const { say, list } = words;
  const { names, rooms } = optionNames(choice, snapshot, words);
  const fields = choice.entries.map((entry) =>
    entryLabel(entry, choice, snapshot, specifications, words)
  );
  const format = (index, at) =>
    words.value(choice.options[index].values[at], choice.entries[at].key);
  const rejoin = choice.origin === 'rejoin';
  const labelChosen = choice.entries.some(
    (entry) => entry.kind === 'answer' && entry.key === 'wall_label'
  );
  const wall = wallName(snapshot, choice.subjectId, !labelChosen);
  const subject = wall ? say('Wall {label}', { label: wall }) : say('This wall');
  const sharedBy = list([...new Set(rooms)]);
  const cancel = { id: 'cancel', label: rejoin ? say('Cancel rejoin') : say('Cancel edit') };
  // The wall the values are for, for the canvas (G34).
  const named = wall
    ? [{ kind: 'wall', id: wallId(snapshot, choice.subjectId), label: wall, state: 'kept' }]
    : [];
  if (choice.entries.length === 1) {
    const field = fields[0];
    return {
      named,
      title: rejoin ? say('Rejoin: choose one value') : say('Shared wall: choose one value'),
      message: rejoin
        ? say(
            '{names} have different values for {field}. Choose the one the rejoined wall keeps; you can still change it on the wall later.',
            { names: list(names), field }
          )
        : say(
            '{subject} is shared by {rooms}, which give different values for {field}. Choose the one that applies to this wall; you can still change it on the wall later.',
            { subject, rooms: sharedBy, field }
          ),
      buttons: [
        ...names.map((name, index) => ({
          id: `candidate:${index}`,
          label: words.labelled(name, format(index, 0)),
        })),
        cancel,
      ],
    };
  }
  const differences = words.series(
    fields.map(
      (field, at) =>
        `${field} (${names.map((name, index) => `${name} ${format(index, at)}`).join(', ')})`
    )
  );
  return {
    named,
    title: rejoin
      ? say('Rejoin: choose which values to keep')
      : say('Shared wall: choose whose values apply'),
    message: rejoin
      ? say(
          '{names} have different values: {differences}. Choose which values the rejoined wall keeps; you can still change each one on the wall later.',
          { names: list(names), differences }
        )
      : say(
          '{subject} is shared by {rooms}, which give different values: {differences}. Choose whose values apply to this wall; you can still change each one on the wall later.',
          { subject, rooms: sharedBy, differences }
        ),
    buttons: [
      ...names.map((name, index) => ({
        id: `candidate:${index}`,
        label: say("{name}'s values", { name }),
      })),
      cancel,
    ],
  };
}
