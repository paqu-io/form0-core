import { distanceTo, far } from '../helpers/room-layouts.js';
import { lengthOf } from './plan-state.js';

// What looks wrong in itself after one drag, without an earlier result to compare with. A stored
// result may already hold some of it: what counts in a report is what wasn't there.

const place = ({ x, y }) => `${+x.toFixed(3)},${+y.toFixed(3)}`;
const metres = (value) => `${+value.toFixed(value < 0.01 ? 5 : 3)} m`;
const cornersOf = ({ sides }) => sides.map((side) => side.a);
const nearest = (point, list) => Math.min(Infinity, ...list.map((entry) => far(point, entry)));
const middle = ({ a, b }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const toSides = (point, sides) =>
  Math.min(Infinity, ...sides.map(({ a, b }) => distanceTo(point, a, b)));

const answersIn = ({ rooms }) =>
  new Set(rooms.flatMap(({ sides }) => sides.flatMap(({ answers }) => answers.split('/'))));

/** The two sides a dragged corner turns, each up to the next real corner. */
function turningSides(room, at) {
  const corners = cornersOf(room);
  const index = corners.findIndex((corner) => far(corner, at) < 1e-4);
  if (index < 0) return [];
  return [1, -1].map((step) => {
    let i = index;
    do i = (i + step + corners.length) % corners.length;
    while (corners[i].kind && i !== index);
    return { a: at, b: corners[i] };
  });
}

/**
 * @returns {Array<{ what: string, text: string }>} `what` stays the same when only the measures
 *   change
 */
export function looksWrong(before, after, drag, names) {
  const found = [];
  const say = (what, detail = '') => found.push({ what, text: `${what}${detail}` });
  const at = { x: drag.at[0], y: drag.at[1] };
  const { distance } = drag;
  const thickest = Math.max(
    ...before.rooms.flatMap(({ sides }) => sides.map((side) => side.thickness))
  );
  const near = 1.6 * thickest + distance;
  const limit = 1.6 * thickest + 1.5 * distance;
  const own = before.rooms[drag.room];
  const touched =
    drag.kind === 'corner' ? [{ a: at, b: at }] : own.sides.filter((s) => s.wall === drag.wall);
  const turning = drag.kind === 'corner' ? turningSides(own, at) : [];
  const goesAlong = (point) => toSides(point, turning) < near;

  before.rooms.forEach((room, i) => {
    const [name, now] = [names[i], after.rooms[i]];
    const [corners, cornersNow] = [cornersOf(room), cornersOf(now)];
    for (const corner of corners.filter(({ kind }) => !kind)) {
      if (toSides(corner, touched) <= near) continue;
      const off = nearest(corner, cornersNow);
      if (off <= (goesAlong(corner) ? distance * 1.02 : 1e-5)) continue;
      const gone = toSides(corner, now.sides) <= 1e-5;
      say(`${name}'s corner ${place(corner)} ${gone ? 'is gone' : 'moved'}`, `, ${metres(off)}`);
    }
    for (const corner of cornersNow) {
      const off = nearest(corner, corners);
      if (off > limit) say(`a corner of ${name} far from any before`, `: ${place(corner)}`);
    }
    for (const corner of corners)
      if (nearest(corner, cornersNow) > limit)
        say(`${name}'s corner ${place(corner)} has none near it now`);
    const shared = ({ sides }, other) =>
      sides.filter((s) => s.beyond === other).reduce((sum, side) => sum + lengthOf(side), 0);
    for (let other = i + 1; other < before.rooms.length; other++) {
      const [was, is] = [shared(room, other), shared(now, other)];
      const both = `${name} and ${names[other]}`;
      if (was > 0.05 && is === 0) say(`${both} share no wall any more`, `, ${metres(was)} before`);
      else if (Math.abs(was - is) > limit)
        say(
          `${both} share much ${is < was ? 'less' : 'more'}`,
          `: ${metres(was)}, now ${metres(is)}`
        );
    }
    for (const side of room.sides) {
      if (side.cap || side.wall === drag.wall || lengthOf(side) <= 0.02) continue;
      const here = now.sides.find((s) => !s.cap && distanceTo(middle(side), s.a, s.b) < 1e-5);
      if (here && Math.abs(here.thickness - side.thickness) > 1e-5)
        say(`${name}'s ${side.wall} has another thickness`, `: ${here.thickness}`);
    }
    const small = ({ sides }) =>
      sides.filter((side) => !side.cap && lengthOf(side) < Math.min(0.05, distance * 0.6));
    const had = small(room);
    for (const side of small(now)) {
      const isOld = had.some(
        (old) =>
          far(old.a, side.a) < distance * 1.5 || Math.abs(lengthOf(old) - lengthOf(side)) < 1e-3
      );
      if (!isOld) say(`${name}'s ${side.wall} is very short`, `: ${metres(lengthOf(side))}`);
    }
  });

  const answers = answersIn(after);
  for (const answer of answersIn(before))
    if (!answers.has(answer) && answer) say(`the answer ${answer} is on no wall any more`);

  for (const door of before.placed) {
    const now = after.placed.find(({ name }) => name === door.name);
    if (!now) {
      say(`${door.name} is gone`);
      continue;
    }
    const off = far(door.at, now.at);
    const mayMove = goesAlong(door.at) || door.wall === drag.wall;
    if (off > distance + 0.02 || (off > 1e-4 && !mayMove))
      say(`${door.name} moved`, `, ${metres(off)}`);
  }
  return found;
}
