/** The arguments the commands' definitions share (`definitions.js`). */

export const id = (name, description, more = {}) => ({ name, type: 'id', description, ...more });
export const size = (name, description, more = {}) => ({
  name,
  type: 'length',
  above: 0,
  description,
  ...more,
});
export const values = (description) => ({ name: 'values', type: 'values', description });
export const FLOOR = id('floor', 'The floor; not needed when the plan has only one.');
export const WALL = id('wall', 'The wall, as the room it is seen from sees it.', {
  required: true,
});
export const SEEN_FROM = id(
  'room',
  'For what is on a wall two rooms share: the room it is seen from. Its offset and the way it opens depend on it.'
);
export const RECTANGLE = {
  name: 'rectangle',
  type: 'rectangle',
  description: "The room's inside, from its top left corner.",
};
export const CORNERS = {
  name: 'corners',
  type: 'corners',
  description:
    "For a room that isn't a rectangle, instead of rectangle: the corners of its inside, in order, either way round.",
};
export const ATTACH = {
  name: 'attach',
  type: 'yesNo',
  description: 'Seat the room against a neighbour within 0.25 m. Otherwise it goes exactly there.',
};
export const ANCHOR = {
  name: 'anchor',
  type: 'oneOf',
  choices: ['room_face', 'midline'],
  description: "What stays when a wall's thickness changes; the side in this room if not given.",
};
export const SHARED_WALL = {
  name: 'shared_wall',
  type: 'oneOf',
  choices: ['widen', 'move_wall'],
  description:
    "What a wall shared with a neighbour does when it goes away from it: gets thicker (widen), or moves whole and the neighbour grows (move_wall). The form's own setting if not given.",
};
export const OPENING = [
  WALL,
  {
    name: 'offset',
    type: 'length',
    min: 0,
    description:
      "From the wall's left end, seen from its room, or a free wall's start. In the middle if not given.",
  },
];
export const BY_OR_TO = [
  { name: 'by', type: 'point', description: 'How far, along x and y.' },
  { name: 'to', type: 'point', description: 'Instead of by: its new place.' },
];
