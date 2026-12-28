import {
  ATTACH,
  CORNERS,
  FLOOR,
  OPENING,
  RECTANGLE,
  WALL,
  id,
  size,
  values,
} from './argument-definitions.js';

/** The commands that add an element to the plan (`definitions.js`). */
export const ADD_COMMANDS = [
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
      values(
        "The room's answers, such as room_name. What follows the floor, such as room_elevation, is set afterwards, if it differs."
      ),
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
    name: 'add_free_wall',
    description: 'Adds a wall inside a room, from one point to another.',
    arguments: [
      id('room', 'The room.', { required: true }),
      { name: 'start', type: 'point', required: true, description: 'One end of its middle line.' },
      { name: 'end', type: 'point', required: true, description: 'The other end.' },
    ],
  },
  {
    name: 'add_beam',
    description: 'Adds a beam across a room, from one point to another.',
    arguments: [
      id('room', 'The room.', { required: true }),
      { name: 'start', type: 'point', required: true, description: 'One end of its middle line.' },
      { name: 'end', type: 'point', required: true, description: 'The other end.' },
      size('width', '0.15 m if not given.'),
      size('depth', "Its height; 0.3 m if not given. Its top is at the room's clear height."),
    ],
  },
  {
    name: 'add_wall_beam',
    description: 'Adds a beam along a wall: all of it, unless told otherwise.',
    arguments: [
      WALL,
      {
        name: 'offset',
        type: 'length',
        min: 0,
        description:
          "From the wall's left end, seen from its room, or a free wall's start; 0 if not given.",
      },
      size('length', 'Along the wall; up to its other end if not given.'),
      size('width', "Across the wall; the wall's thickness if not given."),
      size('depth', 'Its height; 0.3 m if not given.'),
      {
        name: 'underside',
        type: 'length',
        min: 0,
        description:
          "Its underside's height above the floor. With its top at the wall's if not given.",
      },
    ],
  },
  {
    name: 'add_row',
    description:
      "Adds a row to a list the form's author added to the plan, such as the defects of a room. It is there at once.",
    arguments: [
      { name: 'list', type: 'text', required: true, description: "The list's name." },
      id('element', 'The element the list is of, or the row it is in.', { required: true }),
      values("The row's answers."),
    ],
  },
];
