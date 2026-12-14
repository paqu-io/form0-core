import test from 'node:test';
import assert from 'node:assert/strict';
import { sameCapAnswers } from '../src/building-plan/derive/caps.js';
import { derivedSession, plastered, room } from './helpers/derived-session.js';

// A stretch of a room's line left wholly inside other walls is a cap (F4, C2): no wall of its own,
// unless its answers differ from its neighbour's. A side that left its room does not count (it
// starts from its defaults, `side-resets.js`), and sides are compared room by room.

/**
 * The survey's layout (2026-12-14): A (the Living room) with K (the Kitchen) on its right, the
 * Bedroom and B (the Bathroom) under them; the K|B wall's sides answered (B 0.035, K 0.015). A
 * widened by 0.5 pushes K: the strip of B's line it now faces is a wall of its own (W7.1). Narrowed
 * back outside an entry, K stays and the wall between A and K widens: the strip lies under its end.
 */
function survey() {
  const f = derivedSession({ exterior: 0.3, interior: 0.12 });
  const add = (rectangle) => f.apply({ type: 'create_room', rectangle }).created.id;
  const kitchen = add({ x: 5.12, y: 0, width: 3, height: 3 });
  add({ x: 0, y: 3.12, width: 4.5, height: 3.5 });
  const bathroom = add({ x: 4.62, y: 3.12, width: 3.5, height: 3.5 });
  const walls = () => f.floor().walls;
  const facing = (...ids) =>
    walls().filter((wall) => ids.every((id) => wall.sides.some((side) => side.roomId === id)));
  const answer = (roomId, wall, thickness) => {
    const faceId = room(f.floor(), roomId).faces.find((face) => face.wallId === wall.id).id;
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster', value: plastered });
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster_thickness', value: thickness });
  };
  const [kb] = facing(kitchen, bathroom);
  answer(bathroom, kb, 0.035);
  answer(kitchen, kb, 0.015);
  const right = () =>
    room(f.floor(), f.roomA).faces.find((face) => {
      const { start, end } = walls().find((wall) => wall.id === face.wallId).segments[0];
      return Math.abs(start.x - end.x) < 1e-9 && start.x > 4;
    });
  const resize = (distance) => f.apply({ type: 'resize_face', faceId: right().id, distance });
  // The narrowing back, its result as it comes (a question when it buries a wall, point 2).
  const narrow = () =>
    f.session.apply({
      floorId: f.floorId,
      type: 'resize_face',
      faceId: right().id,
      distance: -0.5,
    });
  resize(0.5);
  const minX = (wall) => Math.min(wall.segments[0].start.x, wall.segments[0].end.x);
  const strip = facing(f.roomA, bathroom).find((wall) => minX(wall) > 5.05);
  assert.ok(strip, 'the strip of the K|B wall now faces A');
  // B's walls on its top line past A's corner (x 5): K|B's, and the strip if it stays a wall.
  const onTop = ({ segments: [{ start, end }] }) =>
    start.y === end.y && Math.abs(start.y - 3) < 0.2;
  const pastCorner = () => facing(bathroom).filter((wall) => onTop(wall) && minX(wall) > 4.99);
  return { ...f, kitchen, bathroom, kb, strip, answer, resize, narrow, pastCorner };
}

const sideOf = (wall, roomId) => wall.sides.find((side) => side.roomId === roomId);

test('a strip under a widened wall end is no wall when only the side that left its room was answered', () => {
  // The user's hand test: W7.1's Living side Wallpaper, the room narrowed back outside its entry.
  // That side would start from its defaults; it kept W7.1 a wall inside W2, its far side "Exterior".
  const f = survey();
  f.answer(f.roomA, f.strip, 0.02);
  f.resize(-0.5);
  assert.deepEqual(
    f.pastCorner().map((wall) => wall.id),
    [f.kb.id]
  );
  assert.equal(
    sideOf(
      f.floor().walls.find((wall) => wall.id === f.kb.id),
      f.bathroom
    ).overrides.wall_plaster_thickness,
    0.035
  );
});

test("a strip's own answer is compared with its neighbour's side towards the same room", () => {
  // The Bathroom's side of W7.1 0.015: the same as the Kitchen's side of W7, not the Bathroom's.
  // Sides matched by answers alone made it a cap and dropped the Bathroom's 0.015 silently; now
  // the narrowing asks first (point 2).
  const f = survey();
  f.answer(f.bathroom, f.strip, 0.015);
  assert.equal(f.narrow().status, 'pending');
});

test('an edit that buries a wall with answers of its own asks first, the canvas showing it gone', () => {
  // Point 2 (2026-12-14): W7.1, the Bathroom's 0.015 on it, under W2's widened end.
  const f = survey();
  f.answer(f.bathroom, f.strip, 0.015);
  const asked = f.narrow();
  assert.equal(asked.status, 'pending');
  const question = asked.uiOperations[0].params;
  assert.equal(question.title, 'W7.1 inside W2');
  assert.equal(
    question.message,
    "After this edit, W7.1 lies inside W2 and is no longer a wall of its own. Its own answers go with it: Plaster thickness on Room 4's side: 15 mm."
  );
  assert.deepEqual(
    question.buttons.map(({ id, label }) => [id, label]),
    [
      ['remove-buried', 'W7.1 removed, with its 15 mm'],
      ['cancel', 'Keep the previous layout'],
    ]
  );
  // The plan behind the question is the one before the edit.
  assert.ok(f.floor().walls.some((wall) => wall.id === f.strip.id));

  const removed = f.session.resolveUIRequest(question.requestId, { value: 'remove-buried' });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  assert.deepEqual(f.session.validate(), []);
  assert.deepEqual(
    f.pastCorner().map((wall) => wall.id),
    [f.kb.id]
  );
});

test('a buried wall question kept: the previous layout, its answers on it', () => {
  const f = survey();
  f.answer(f.bathroom, f.strip, 0.015);
  const before = f.session.getSnapshot();
  const asked = f.narrow();
  const kept = f.session.resolveUIRequest(asked.uiOperations[0].params.requestId, {
    value: 'cancel',
  });
  assert.equal(kept.status, 'unchanged');
  assert.deepEqual(f.session.getSnapshot(), before);
  const strip = f.floor().walls.find((wall) => wall.id === f.strip.id);
  assert.equal(sideOf(strip, f.bathroom).overrides.wall_plaster_thickness, 0.015);
});

test("a cap's answer test leaves out a side that left its room, its records too", () => {
  const rooms = new Map([
    ['s-b', 'bath'],
    ['s-a', 'living'],
    ['t-b', 'bath'],
    ['t-k', 'kitchen'],
  ]);
  const facing = { roomId: 'bath', roomOf: (_, side) => rooms.get(side.id) };
  const source = {
    sides: [
      { id: 't-b', overrides: { finish: 'tiles' } },
      { id: 't-k', overrides: { finish: 'paint' } },
    ],
  };
  const stretch = (bath, living) => ({
    sides: [
      { id: 's-b', ...bath },
      { id: 's-a', ...living },
    ],
  });
  const rows = { repeatable: { notes: [{ id: 'n1' }] } };
  const tiles = { overrides: { finish: 'tiles' } };
  assert.equal(sameCapAnswers(stretch(tiles, rows), source, facing), true);
  assert.equal(sameCapAnswers(stretch(tiles, rows), source), false, 'without rooms: as before');
  assert.equal(sameCapAnswers(stretch(rows, {}), source, facing), false, "the room's own rows");
  const paint = { overrides: { finish: 'paint' } };
  assert.equal(sameCapAnswers(stretch(paint, {}), source, facing), false);
  assert.equal(sameCapAnswers(stretch(paint, {}), source), true, 'without rooms: any side');
});
