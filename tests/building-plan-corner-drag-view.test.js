import assert from 'node:assert/strict';
import test from 'node:test';

import { cornerSides, heldCorner } from '../src/building-plan/canvas/corner-mark.js';
import {
  FINGER_RING_RADIUS,
  HANDLE_RADIUS,
  HELD_RING_RADIUS,
} from '../src/building-plan/canvas/draw/handles.js';
import { show } from './fixtures/building-plan-canvas-shown.js';

// A corner dragged is seen as one (decided 2026-12-28): a ring round it, the two walls it moves lit,
// not its room; and a finger takes a corner that is drawn without a tap first.

const at = (x, y) => ({ x, y });
const by = (point, dx, dy) => at(point.x + dx, point.y + dy);
const pointer = (pointerType) => (point) => ({ pointerId: 1, pointerType, button: 0, ...point });
const finger = pointer('touch');
const mouse = pointer('mouse');

/** The first room open, nothing selected; its corners on screen, and what a frame draws. */
function opened(options) {
  const { view, controller } = show(options);
  view.open({ roomId: view.rooms[0].id });
  view.clearSelection();
  Object.assign(view, { nextFrame: () => 1, cancelFrame() {} });
  const corners = view.corners.filter((corner) => corner.roomId === view.rooms[0].id);
  const edits = [];
  controller.updateCorner = async (...edit) => void edits.push(edit);
  // The circles drawn, by their radius in screen pixels, and the tints laid over a surface.
  const drawn = () => {
    const circles = [];
    const tints = [];
    const { ctx } = view;
    const state = { globalAlpha: 1 };
    view.ctx = new Proxy(ctx, {
      get(target, key) {
        if (key === 'arc') return (x, y, r) => circles.push({ x, y, radius: r * view.zoomLevel });
        if (key === 'fill') return () => tints.push(state.globalAlpha);
        return key in state ? state[key] : target[key];
      },
      set: (_, key, value) => ((state[key] = value), true),
    });
    view.render();
    view.ctx = ctx;
    const rings = (radius) => circles.filter((one) => Math.abs(one.radius - radius) < 1e-6);
    return { rings, tinted: tints.includes(0.1) };
  };
  const move = (event) => {
    view.pointerMove(event);
    view.flushPointerMove();
  };
  return { view, controller, corners, edits, drawn, move };
}

test("a corner's sides run to where the outline turns, over walls in line, the way it runs", () => {
  const room = [at(0, 0), at(2, 0), at(5, 0), at(5, 4), at(3, 4), at(0, 4)];
  assert.deepEqual(cornerSides(room, at(5, 0)), [
    [at(0, 0), at(2, 0), at(5, 0)],
    [at(5, 0), at(5, 4)],
  ]);
  assert.deepEqual(cornerSides(room, at(0, 0)), [
    [at(0, 4), at(0, 0)],
    [at(0, 0), at(2, 0), at(5, 0)],
  ]);
  // A split point in line with its wall: the wall either side of it.
  assert.deepEqual(cornerSides(room, at(2, 0)), [
    [at(0, 0), at(2, 0)],
    [at(2, 0), at(5, 0)],
  ]);
  assert.deepEqual(cornerSides([at(0, 0), at(1, 0)], at(0, 0)), []);
  assert.deepEqual(cornerSides(undefined, at(0, 0)), []);
});

test('a finger drags a corner that is drawn, with nothing selected; elsewhere it moves the view', async () => {
  const { view, corners, edits, move } = opened();
  const [corner] = corners;
  const from = view.worldToScreen(corner.point);
  const pan = { ...view.panOffset };
  view.pointerDown(finger(by(from, 10, 10)));
  move(finger(by(from, 30, 30)));
  assert.equal(view.touch.does, 'drag');
  assert.equal(view.cornerDragState.id, corner.id);
  assert.deepEqual(view.panOffset, pan);
  await view.pointerUp(finger(by(from, 30, 30)));
  assert.deepEqual(
    edits.map(([roomId, id]) => [roomId, id]),
    [[corner.roomId, corner.id]]
  );
  view.clearSelection();
  view.pointerDown(finger(by(from, 60, 60)));
  move(finger(by(from, 90, 90)));
  move(finger(by(from, 100, 90)));
  assert.equal(view.touch.does, 'view');
  await view.pointerUp(finger(by(from, 100, 90)));
  assert.equal(edits.length, 1);
  assert.notDeepEqual(view.panOffset, pan);
});

test('a tap on a corner drawn drags nothing, and a plan only to look at keeps its corners', async () => {
  const { view, corners, edits, move } = opened();
  const from = view.worldToScreen(corners[0].point);
  view.pointerDown(finger(from));
  await view.pointerUp(finger(from));
  assert.deepEqual(edits, []);
  view.clearSelection();
  view.readOnly = true;
  assert.deepEqual(view.shownCorners(), []);
  view.pointerDown(finger(from));
  move(finger(by(from, 30, 30)));
  assert.equal(view.touch.does, 'view');
});

test('what is selected goes before a corner beside it', () => {
  const { view, corners, move } = opened();
  const wall = view.walls.find((entry) => entry.roomId === corners[0].roomId && entry.isBoundary);
  view.select({ collection: 'walls', id: wall.id });
  const grip = view.worldToScreen(view.wallGrip().center);
  view.pointerDown(finger(grip));
  move(finger(by(grip, 20, 20)));
  assert.equal(view.wallDragState?.wallId, wall.id);
  assert.equal(view.cornerDragState, null);
});

for (const [name, event, radius] of [
  ['mouse', mouse, HELD_RING_RADIUS],
  ['finger', finger, FINGER_RING_RADIUS],
])
  test(`by a ${name}: a ring round the corner, its walls lit, its room not`, async () => {
    const { view, corners, drawn, move } = opened();
    const [corner] = corners;
    view.select({ collection: 'rooms', id: corner.roomId });
    const rest = drawn();
    assert.ok(rest.tinted, 'the room selected is tinted');
    assert.equal(rest.rings(radius).length, 0);
    assert.equal(heldCorner(view), null);

    const from = view.worldToScreen(corner.point);
    view.pointerDown(event(from));
    move(event(by(from, 20, 20)));
    move(event(by(from, 40, 40)));
    const held = heldCorner(view);
    const now = view.corners.find(
      (entry) => entry.id === corner.id && entry.roomId === corner.roomId
    );
    assert.notDeepEqual(now.point, corner.point, 'the corner has moved in the preview');
    assert.deepEqual(held.point, now.point);
    assert.equal(held.sides.length, 2);
    for (const side of held.sides)
      assert.ok(
        side.some(({ x, y }) => Math.hypot(x - now.point.x, y - now.point.y) < 1e-6),
        'each side starts at the corner'
      );
    const during = drawn();
    assert.equal(during.tinted, false);
    const [ring] = during.rings(radius);
    assert.ok(Math.hypot(ring.x - now.point.x, ring.y - now.point.y) < 1e-6);
    assert.ok(during.rings(HANDLE_RADIUS).length >= corners.length);

    await view.pointerUp(event(by(from, 40, 40)));
    assert.equal(heldCorner(view), null);
    assert.equal(drawn().rings(radius).length, 0);
  });

test("a free wall's split point dragged lights its two portions, whatever room they stand in", async () => {
  const { view, controller, corners, move } = opened();
  const { rect, id } = view.rooms[0];
  const g = controller.gridSize;
  const y = rect.y + rect.height / 2;
  await controller.createWall(id, [at(rect.x + g, y), at(rect.x + 4 * g, y)]);
  const portions = () => view.walls.filter((wall) => wall.roomId === id && !wall.isBoundary);
  await controller.splitWall(portions()[0].id, { offset: 1.5 });
  const bend = view.corners.find((corner) => corner.freeWall);
  assert.ok(view.shownCorners().length > corners.length);
  view.clearSelection();
  const from = view.worldToScreen(bend.point);
  view.pointerDown(finger(from));
  move(finger(by(from, 0, 20)));
  move(finger(by(from, 0, 40)));
  const held = heldCorner(view);
  assert.deepEqual(held.sides, []);
  assert.deepEqual(
    [...held.wallIds].sort(),
    portions()
      .map((wall) => wall.id)
      .sort()
  );
  const outlined = [];
  view.drawFreeWallOutline = (wall) => outlined.push(wall.id);
  view.render();
  assert.deepEqual(outlined.sort(), [...held.wallIds].sort());
});
