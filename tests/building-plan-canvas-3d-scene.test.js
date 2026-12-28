import assert from 'node:assert/strict';
import test from 'node:test';

import { buildingPlan3dCamera } from '../src/index.js';
import { planScene } from '../src/building-plan/canvas/index.js';
import { cameraMatrix } from '../src/building-plan/canvas/internals.js';
import { show } from './fixtures/building-plan-canvas-shown.js';

// 3D's own renderer, on a context that only keeps what it is told, and its camera against core's.

const BASE = {
  ink: [0, 0, 0],
  card: [255, 255, 255],
  ground: [250, 250, 250],
  accent: [0, 0, 255],
};

/** `{ gl, calls }`: every call, by its name; constants are their names. */
function context({ fails = null } = {}) {
  const calls = [];
  const gl = new Proxy(
    { drawingBufferWidth: 780, drawingBufferHeight: 1300 },
    {
      get(target, name) {
        if (name in target) return target[name];
        if (/^[A-Z0-9_]+$/.test(name)) return name;
        return (...given) => {
          calls.push([name, ...given]);
          if (name === 'getShaderParameter' || name === 'getProgramParameter')
            return given[1] !== fails;
          if (name === 'getShaderInfoLog') return 'no such thing';
          return { made: name, at: calls.length };
        };
      },
    }
  );
  const named = (name) => calls.filter(([called]) => called === name);
  return { gl, calls, named };
}

const view3d = () => {
  const { view, controller } = show();
  return controller.view3d({ roomId: view.rooms[0].id });
};

test('it sends the shapes once, and each picture only the camera and what shows', () => {
  const { gl, calls, named } = context();
  const scene = planScene(gl, { pixelRatio: 2 });
  const data = view3d();
  scene.draw({}, undefined);
  assert.equal(named('drawArrays').length, 0, 'nothing to draw yet');
  scene.setView(data, BASE);
  const corners = data.parts
    .flatMap((part) => part.surfaces)
    .reduce((n, s) => n + s.positions.length / 3, 0);
  const ends = data.parts
    .flatMap((part) => part.lines)
    .reduce((n, line) => n + line.positions.length / 3, 0);
  const [faces, lines] = named('bufferData').map(([, , numbers]) => numbers);
  assert.equal(faces.length, corners * 9);
  assert.equal(lines.length, ends * 3 * 11);
  assert.ok([...faces, ...lines].every(Number.isFinite));
  calls.length = 0;
  const camera = buildingPlan3dCamera.fit(data.bounds, 0.6, data.start);
  scene.draw(camera);
  assert.deepEqual(
    named('drawArrays').map(([, , , count]) => count),
    [corners, ends * 3, corners],
    'what is solid, the lines, what is seen through'
  );
  assert.equal(named('bufferData').length, 0);
  assert.equal(named('endFrameEXP').length, 1);
  scene.dispose();
  assert.equal(named('deleteBuffer').length, 2);
});

test('a context that can’t draw it says so at once', () => {
  assert.throws(() => planScene(context({ fails: 'COMPILE_STATUS' }).gl), /no such thing/);
});

test('its camera is core’s, in the part of the screen it is fitted to', () => {
  const { bounds, start } = view3d();
  const [width, height] = [390, 650];
  for (const box of [
    { top: 0, height },
    { top: 60, height: 240 },
    { top: 60, height: 540 },
  ]) {
    const camera = buildingPlan3dCamera.fit(bounds, width / box.height, start);
    const frame = { top: box.top / height, share: box.height / height };
    const m = cameraMatrix(camera, bounds, width / height, frame);
    for (const point of [bounds.min, bounds.max, camera.target]) {
      const [x, y, z, w] = [0, 1, 2, 3].map((row) =>
        [...point, 1].reduce((sum, value, column) => sum + m[column * 4 + row] * value, 0)
      );
      const at = buildingPlan3dCamera.projected(camera, point, width, box.height);
      assert.ok(Math.abs(((x / w + 1) / 2) * width - at.x) < 0.01);
      assert.ok(Math.abs(((1 - y / w) / 2) * height - (at.y + box.top)) < 0.01);
      assert.ok(Math.abs(z / w) < 1, 'between the nearest and the furthest');
    }
  }
});
