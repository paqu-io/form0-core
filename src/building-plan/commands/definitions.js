/**
 * The plan's commands (2026-12-26): what a person types in the CLI, or an AI calls, to read a
 * building plan and draw it. One list, so a host's help, its completion and an AI's tools say the
 * same. Each has its arguments as data; turning a typed line into them is the host's work.
 *
 * Lengths are metres and y points down, as in the plan; one can also be given as a text with its
 * unit ("420 cm", "12 ft 6 in"), read by `lengths.js`. Elements go by the canvas's ids: a wall is
 * a wall as one room sees it, so a wall two rooms share has two ids. A door or window goes by its
 * own id, with the `room` it is seen from where that makes a difference; the canvas's id for it,
 * `<wall>:<opening>`, says both, but only until the wall changes.
 *
 * Argument types: `id` (`words` it may be instead), `length` (`min`, `above`), `point` ({ x, y }),
 * `rectangle` ({ x, y, width, height }), `corners` (three `point`s or more), `yesNo`, `text`,
 * `oneOf` (`choices`), `values` (answers by their field's name). `either`: arguments of which a
 * command takes one, and only one.
 */

const id = (name, description, more = {}) => ({ name, type: 'id', description, ...more });
const size = (name, description, more = {}) => ({
  name,
  type: 'length',
  above: 0,
  description,
  ...more,
});
const values = (description) => ({ name: 'values', type: 'values', description });
const FLOOR = id('floor', 'The floor; not needed when the plan has only one.');
const WALL = id('wall', 'The wall, as the room it is seen from sees it.', { required: true });
const SEEN_FROM = id(
  'room',
  'For what is on a wall two rooms share: the room it is seen from. Its offset and the way it opens depend on it.'
);
const RECTANGLE = {
  name: 'rectangle',
  type: 'rectangle',
  description: "The room's inside, from its top left corner.",
};
const CORNERS = {
  name: 'corners',
  type: 'corners',
  description:
    "For a room that isn't a rectangle, instead of rectangle: the corners of its inside, in order, either way round.",
};
const ATTACH = {
  name: 'attach',
  type: 'yesNo',
  description: 'Seat the room against a neighbour within 0.25 m. Otherwise it goes exactly there.',
};
const ANCHOR = {
  name: 'anchor',
  type: 'oneOf',
  choices: ['room_face', 'midline'],
  description: "What stays when a wall's thickness changes; the side in this room if not given.",
};
const SHARED_WALL = {
  name: 'shared_wall',
  type: 'oneOf',
  choices: ['widen', 'move_wall'],
  description:
    "What a wall shared with a neighbour does when it goes away from it: gets thicker (widen), or moves whole and the neighbour grows (move_wall). The form's own setting if not given.",
};
const OPENING = [
  WALL,
  {
    name: 'offset',
    type: 'length',
    min: 0,
    description: "From the wall's left end, seen from its room. In the middle if not given.",
  },
];

export const BUILDING_PLAN_COMMANDS = Object.freeze([
  {
    name: 'inspect',
    description:
      'Reads the plan, as little or as much of it as asked. An edit answers with what it changed, and counts elements that changed alike.',
    arguments: [
      {
        name: 'what',
        type: 'oneOf',
        choices: ['outline', 'plan', 'floors', 'element', 'fields', 'problems', 'last'],
        description:
          "outline: a floor's rooms, and how many of the rest. plan: a floor with every element. floors: all the floors. element: one element, with what is in it. fields: what set takes on it, with its answers. problems: what to fix before the plan is saved, on all floors, or on the floor or the element given. last: all that the last command touched, one by one. If not given, the element given, else the outline.",
      },
      FLOOR,
      id('element', 'The element to read.'),
      id(
        'room',
        'With fields: the room a door or a window is seen from, on a wall two rooms share.'
      ),
    ],
  },
  {
    name: 'add_floor',
    description: 'Adds a floor.',
    arguments: [values("The floor's answers, such as floor_name and floor_elevation.")],
  },
  {
    name: 'add_room',
    description: 'Adds a room, with its walls: a rectangle, or any shape by its corners.',
    arguments: [
      FLOOR,
      RECTANGLE,
      CORNERS,
      ATTACH,
      values("The room's answers, such as room_name."),
    ],
    either: ['rectangle', 'corners'],
  },
  {
    name: 'add_door',
    description: "Adds a door to a wall, opening into the wall's room.",
    arguments: [
      ...OPENING,
      size('width', '0.9 m if not given.'),
      size('height', "2 m, or up to the wall's lintel band, if not given."),
    ],
  },
  {
    name: 'add_window',
    description: "Adds a window to a wall, opening into the wall's room.",
    arguments: [
      ...OPENING,
      size('width', '1.2 m if not given.'),
      size('height', "1.2 m, or as the wall's bands allow, if not given."),
      {
        name: 'sill',
        type: 'length',
        min: 0,
        description: "The sill's height above the floor; 0.9 m if not given.",
      },
    ],
  },
  {
    name: 'add_column',
    description: 'Adds a column to a room: by its centre, or flush against a wall.',
    arguments: [
      id('room', 'The room, with at.'),
      { name: 'at', type: 'point', description: "The column's centre." },
      id('wall', 'Instead of room and at: the wall it stands against, inside its room.'),
      {
        name: 'offset',
        type: 'length',
        min: 0,
        description:
          "With wall: from the wall's left end to the column, seen from the room. In the middle if not given.",
      },
      size('width', 'Along x; 0.3 m if not given.'),
      size('depth', 'Along y; 0.3 m if not given.'),
    ],
    either: ['at', 'wall'],
  },
  {
    name: 'move',
    description: 'Moves a room with everything in it, or a column.',
    arguments: [
      id('element', 'The room or the column.', { required: true }),
      { name: 'by', type: 'point', description: 'How far, along x and y.' },
      { name: 'to', type: 'point', description: 'With a column, instead of by: its new centre.' },
      {
        ...ATTACH,
        description:
          'With a room: seat it against a neighbour within 0.25 m. Otherwise it goes exactly there.',
      },
    ],
    either: ['by', 'to'],
  },
  {
    name: 'move_wall',
    description: "Moves one of a room's walls, which makes the room larger or smaller.",
    arguments: [
      WALL,
      {
        name: 'by',
        type: 'length',
        required: true,
        description: 'How far: out of the room when positive, into it when negative.',
      },
      SHARED_WALL,
    ],
  },
  {
    name: 'resize_room',
    description: 'Gives a room a new place and size.',
    arguments: [id('room', 'The room.', { required: true }), { ...RECTANGLE, required: true }],
  },
  {
    name: 'set',
    description: "Answers an element's fields, all in one edit: a room's name, a wall's thickness.",
    arguments: [
      id('element', 'The element: a floor, a room, a wall or anything in a room.', {
        required: true,
      }),
      { ...values('Each answer by the name of its field, from inspect fields.'), required: true },
      ANCHOR,
      SEEN_FROM,
    ],
  },
  {
    name: 'reset',
    description:
      "Takes back an element's own answer, so it follows the floor's or the room's again.",
    arguments: [
      id('element', 'The element.', { required: true }),
      { name: 'field', type: 'text', required: true, description: 'The name of the field.' },
      ANCHOR,
    ],
  },
  {
    name: 'set_length',
    description: "Gives a wall a length: the wall next to it, at the end that doesn't stay, moves.",
    arguments: [
      WALL,
      size('length', 'Inside the room, from corner to corner.', { required: true }),
      {
        name: 'keep',
        type: 'oneOf',
        choices: ['left', 'right'],
        description: 'The end that stays, seen from the room. The left one, if the other can move.',
      },
      {
        name: 'whole_side',
        type: 'yesNo',
        description:
          'For a wall that is only a part of its side of the room: the length is the whole side’s.',
      },
      SHARED_WALL,
    ],
  },
  {
    name: 'set_distance',
    description:
      "Moves a door or a window to a distance from its wall's end or from another one, or a column to a distance from a wall.",
    arguments: [
      id('element', 'The door, window or column, which moves.', { required: true }),
      id(
        'from',
        "What stays: left or right, the end of its wall seen from the room; or another door's or window's id. For a column, the id of a wall of its room.",
        { required: true, words: ['left', 'right'] }
      ),
      { name: 'length', type: 'length', min: 0, required: true, description: 'Between the two.' },
      SEEN_FROM,
    ],
  },
  {
    name: 'split_wall',
    description: 'Splits a wall in two at a point.',
    arguments: [
      WALL,
      {
        name: 'offset',
        type: 'length',
        above: 0,
        required: true,
        description: "The point, from the wall's left end seen from its room.",
      },
    ],
  },
  {
    name: 'rejoin_wall',
    description: 'Joins again the two parts of a wall that was split.',
    arguments: [id('cut', 'The split, from what inspect gives.', { required: true })],
  },
  {
    name: 'remove',
    description:
      'Removes a floor or a room with everything in it, or a door, a window, a column or a beam on a wall. A wall shared with a neighbour stays, as the neighbour’s.',
    arguments: [id('element', 'What to remove.', { required: true })],
  },
  { name: 'undo', description: 'Takes back the last edit.', arguments: [] },
  { name: 'redo', description: 'Makes again the last edit taken back.', arguments: [] },
  {
    name: 'answer',
    description: 'Answers the question an edit asked. The edit is only made then.',
    arguments: [
      id('question', "The question's id.", { required: true }),
      { name: 'choice', type: 'text', required: true, description: 'The id of the choice.' },
      { name: 'text', type: 'text', description: 'What to write, when the question asks for it.' },
    ],
  },
]);

/** @param {unknown} name @returns {(typeof BUILDING_PLAN_COMMANDS)[number] | null} */
export const planCommand = (name) =>
  BUILDING_PLAN_COMMANDS.find((entry) => entry.name === name) ?? null;
