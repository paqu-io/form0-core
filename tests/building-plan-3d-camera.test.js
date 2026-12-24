import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, buildingPlan3dCamera as cam } from '../src/index.js';
import { buildingPlan3dCamera as portable } from '../src/building-plan/browser.js';
import { writeBuildingPlanRecord } from '../src/index.js';
import { example } from './helpers/building-plan-bands.js';

// The 3D view's camera (3D-1, 2026-12-24): plain numbers, so a mouse and two fingers do the same.

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const BOUNDS = { min: [-0.2, 0, -0.2], max: [8.2, 2.7, 6.4] };
const [WIDTH, HEIGHT] = [1200, 700];
const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((corner) =>
  [0, 1, 2].map((axis) => ((corner >> axis) & 1 ? BOUNDS.max : BOUNDS.min)[axis])
);
const seen = (camera, point) => cam.projected(camera, point, WIDTH, HEIGHT);
const fitted = (angle) => cam.fit(BOUNDS, WIDTH / HEIGHT, angle);

test('fit: everything in view from any angle, in the middle, touching its margin', () => {
  for (let turn = 0; turn < 360; turn += 45)
    for (const tilt of [8, 30, 48, 89.9]) {
      const points = corners.map((corner) => seen(fitted({ turn, tilt }), corner));
      const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
      const [left, right] = [Math.min(...xs), WIDTH - Math.max(...xs)];
      const [top, bottom] = [Math.min(...ys), HEIGHT - Math.max(...ys)];
      near(left, right, 1);
      near(top, bottom, 1);
      near(Math.min(left / (WIDTH / 2), top / (HEIGHT / 2)), 0.1, 0.005);
    }
  near(cam.zoomOf(fitted()), 1);
});

test('it opens from the plan’s bottom: left stays left, further up the plan further up', () => {
  const camera = fitted();
  const at = (x, y) => seen(camera, [x, 0, y]);
  assert.ok(at(0, 3).x < at(8, 3).x);
  assert.ok(at(4, 0).y < at(4, 6).y);
  assert.ok(seen(camera, [4, 2.7, 3]).y < at(4, 3).y);
});

test('a drag to the right turns the plan with it; the tilt stays above the floor', () => {
  const camera = fitted({ turn: 0, tilt: 45 });
  const front = [4, 0, 6.4];
  assert.ok(seen(cam.turned(camera, 40, 0, HEIGHT), front).x > seen(camera, front).x);
  near(cam.turned(camera, HEIGHT, 0, HEIGHT).turn, -180);
  near(cam.turned(camera, 0, -5000, HEIGHT).tilt, 8);
  near(cam.turned(camera, 0, 5000, HEIGHT).tilt, 89.9);
  assert.ok(cam.eye(cam.turned(camera, 0, -5000, HEIGHT))[1] > 0);
});

test('a pan moves what is at the pointer’s depth along with it', () => {
  const camera = fitted();
  const before = seen(camera, camera.target);
  const after = seen(cam.panned(camera, 30, -20, HEIGHT), camera.target);
  near(after.x - before.x, 30);
  near(after.y - before.y, -20);
});

test('a zoom keeps the point under the pointer, within its limits', () => {
  const camera = fitted();
  const [x, y] = [180, -90];
  // The point at the target's depth there.
  const moved = cam.panned(camera, -x, -y, HEIGHT).target;
  const at = seen(cam.zoomed(camera, 1.7, HEIGHT, x, y), moved);
  near(at.x, WIDTH / 2 + x);
  near(at.y, HEIGHT / 2 + y);
  near(cam.zoomOf(cam.zoomed(camera, 1.7, HEIGHT)), 1.7);
  near(cam.zoomOf(cam.zoomed(camera, 100, HEIGHT)), 8);
  near(cam.zoomOf(cam.zoomed(camera, 0.01, HEIGHT)), 0.5);
  assert.deepEqual(
    cam.zoomed(cam.zoomed(camera, 100, HEIGHT), 2, HEIGHT, x, y).target,
    cam.zoomed(camera, 100, HEIGHT).target
  );
});

test('a point behind the camera has no place; the depths hold every corner', () => {
  const camera = fitted();
  const eye = cam.eye(camera);
  const { back } = cam.axes(camera);
  assert.equal(
    seen(
      camera,
      eye.map((value, axis) => value + back[axis])
    ),
    null
  );
  for (const zoom of [0.5, 1, 8]) {
    const now = cam.zoomed(camera, zoom, HEIGHT);
    const { near: from, far } = cam.depths(now, BOUNDS);
    const depth = (corner) =>
      now.distance - corner.reduce((s, v, i) => s + (v - now.target[i]) * back[i], 0);
    assert.ok(from > 0 && from < 0.2);
    for (const corner of corners) assert.ok(depth(corner) < far);
  }
});

test('the canvas controller gives the shown floor’s view, a room’s and an element’s', () => {
  const t = example();
  let record = writeBuildingPlanRecord({ meta: t.f.meta, plan: t.session.getSnapshot() });
  const controller = new BuildingPlanCanvasController({
    meta: t.f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  assert.equal(portable, cam);
  const snapshot = controller.getSnapshot();
  const [bedroom] = snapshot.rooms;
  assert.deepEqual(
    controller.view3d().roomIds,
    snapshot.rooms.map((room) => room.id)
  );
  // The canvas's own subject ids: a door shows on both its rooms' walls under one.
  const door = snapshot.doors.find((entry) => entry.roomId === bedroom.id);
  const view = controller.view3d({
    roomId: bedroom.id,
    element: { collection: 'doors', id: door.id },
  });
  assert.deepEqual(view.roomIds, [bedroom.id]);
  assert.deepEqual(
    view.labels.filter((label) => label.kind === 'subject').map((label) => label.text),
    [door.displayLabel]
  );
  assert.equal(controller.view3d({ roomId: 'gone' }), null);
  controller.dispose();
});
