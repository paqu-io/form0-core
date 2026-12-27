import { ADD_COMMANDS } from './add-definitions.js';
import {
  ANCHOR,
  ATTACH,
  BY_OR_TO,
  FLOOR,
  RECTANGLE,
  SEEN_FROM,
  SHARED_WALL,
  WALL,
  id,
  size,
  values,
} from './argument-definitions.js';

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
 * command takes one, and only one. `reads`: a command that leaves the plan as it is.
 */

export const BUILDING_PLAN_COMMANDS = Object.freeze([
  {
    name: 'inspect',
    reads: true,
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
    name: 'draw',
    reads: true,
    description:
      'Draws a floor or a room from above, or a wall from inside its room, in characters, each element with its mark: - and | walls, + corners, D doors, = windows, % free walls, @ columns, ~ beams. On the front of a wall, doors and windows are boxes. To see where things are; inspect has the exact measures.',
    arguments: [
      id(
        'element',
        'The floor, the room or the wall; not needed for the floor when the plan has only one.'
      ),
    ],
  },
  ...ADD_COMMANDS,
  {
    name: 'move',
    description: 'Moves a room with everything in it, a column, a beam or a free wall.',
    arguments: [
      id('element', 'The room, the column, the beam or the free wall.', { required: true }),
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
    name: 'move_end',
    description:
      'Moves one end of a beam or a free wall; the other stays. Where a free wall is split, it bends there.',
    arguments: [
      id('element', 'The beam or the free wall.', { required: true }),
      {
        name: 'end',
        type: 'oneOf',
        choices: ['start', 'end'],
        required: true,
        description: 'Which one, as inspect gives them.',
      },
      ...BY_OR_TO,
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
    name: 'move_corner',
    description:
      "Moves a corner of a room, with the two walls that meet there. Where a room's wall is split, it bends there.",
    arguments: [
      id('wall', 'One of the two walls, as the room sees it.', { required: true }),
      {
        name: 'end',
        type: 'oneOf',
        choices: ['left', 'right'],
        required: true,
        description: 'The end of it that is the corner, seen from the room.',
      },
      ...BY_OR_TO,
    ],
    either: ['by', 'to'],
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
      id('element', 'The element: a floor, a room, a wall, anything in a room, or a row.', {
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
    description:
      "Gives a wall a length: the wall next to it, at the end that doesn't stay, moves. Or a beam or a free wall, whose other end stays.",
    arguments: [
      id('element', 'The wall, as the room it is seen from sees it, or the beam.', {
        required: true,
      }),
      size('length', "A room's wall's is inside the room, from corner to corner.", {
        required: true,
      }),
      {
        name: 'keep',
        type: 'oneOf',
        choices: ['left', 'right', 'start', 'end'],
        description:
          "The end that stays: a wall's left or right, seen from the room; a beam's or a free wall's start or end. The first of the two, if the other can move.",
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
      "Moves a door or a window to a distance from its wall's end or from another one, or a column, a beam or a free wall to a distance from a wall of the room.",
    arguments: [
      id('element', 'What moves: the door, window, column, beam or free wall.', { required: true }),
      id(
        'from',
        "What stays: left or right, the end of its wall seen from the room, or start or end on a free wall; or another door's or window's id. For a column, a beam or a free wall, the id of a wall of its room.",
        { required: true, words: ['left', 'right', 'start', 'end'] }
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
        description:
          "The point, from the wall's left end seen from its room, or a free wall's start.",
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
      'Removes a floor or a room with everything in it, a free wall with what is on it, or a door, a window, a column, a beam or a row. A wall shared with a neighbour stays, as the neighbour’s.',
    arguments: [id('element', 'What to remove.', { required: true })],
  },
  {
    name: 'undo',
    description:
      "Takes back the last change to what is drawn. Answers to the author's questions and rows of the author's lists stay as they are.",
    arguments: [],
  },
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
