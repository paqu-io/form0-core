import test from 'node:test';
import assert from 'node:assert/strict';
import { managedCanvas } from './helpers/managed-canvas.js';
import { plan } from './helpers/example-rounds.js';

// A corner at the end of a slanted wall, dragged sideways. The page held it level whatever the hand
// did, so it left the wall's line by 12 % of the distance, and the room beside it got a step. Now it
// slides along that wall, and goes level once the hand is clearly nearer to level.

const ZOOM = 5;
// c0: W3.1 rises to the right, from Room 2's raised corner to the Bedroom's bottom-right one.
const slope = (p) => {
  const { vertices } = p.floor().rooms[0];
  const at = vertices.findIndex((v) => v.x === 5 && v.y > 1);
  const [corner, next] = [vertices[at], vertices[(at + 1) % vertices.length]];
  return { corner, rise: (corner.y - next.y) / (corner.x - next.x) };
};

/** The Bedroom's editor open on a plan; `drag` goes there in 24 moves and says where the corner is. */
function page(name) {
  const p = plan(name, 'widen');
  const { corner, rise } = slope(p);
  // An open entry in the Bedroom: a corner dragged on is pulled to where it stood.
  const host = managedCanvas({ snapshot: p.session.getSnapshot() });
  host.open(0);
  const controller = host.controller();
  const g = controller.gridSize;
  const roomId = p.floor().rooms[0].id;
  const drag = (path, { zoom = ZOOM, bypass = false, from = corner } = {}) => {
    const view = controller.getSnapshot();
    const { id, point } = view.corners.find(
      (entry) =>
        entry.roomId === roomId &&
        Math.hypot(entry.point.x / g - from.x, entry.point.y / g - from.y) < 1e-3
    );
    controller.interaction.begin();
    const held = [];
    for (let i = 1; i <= 24; i++) {
      const [x, y] = path(i / 24);
      const to = { x: point.x + x * g, y: point.y + y * g };
      const options = { originalPoint: point, roomId, vertexId: id, zoom, bypass };
      held.push(controller.interaction.snapCorner(to, options));
    }
    const last = held.at(-1);
    const metres = ({ x, y }) => ({ x: x / g, y: y / g });
    return {
      at: metres(last),
      held: held.map(metres),
      drop: () => controller.updateCorner(roomId, id, last),
    };
  };
  const turns = (index) => {
    const { vertices } = controller.getSnapshot().rooms[index];
    return vertices.filter((v, i) => {
      const [a, b] = [vertices.at(i - 1), vertices[(i + 1) % vertices.length]];
      const cross = (v.x - a.x) * (b.y - a.y) - (v.y - a.y) * (b.x - a.x);
      return Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y) > 0.0003 * g;
    }).length;
  };
  return { corner, rise, drag, turns, dispose: () => controller.dispose() };
}

const offWall = ({ corner, rise }, at) => Math.abs(at.y - corner.y - rise * (at.x - corner.x));

test('a hand along the slanted wall slides the corner on it: no step in the room beside', async () => {
  for (const distance of [0.1, 0.2, 0.5, 0.9, -0.15, -0.3]) {
    const view = page('c0');
    assert.ok(Math.abs(view.rise) > 0.1);
    const { at, drop } = view.drag((t) => [distance * t, view.rise * distance * t]);
    assert.ok(offWall(view, at) < 1e-6, `${distance}: ${offWall(view, at)}`);
    assert.ok(Math.abs(at.x - view.corner.x - distance) < 0.012, `${distance}: ${at.x}`);
    assert.equal((await drop()).status, 'applied');
    assert.equal(view.turns(1), 4, `${distance}: Room 2 keeps its four corners`);
    view.dispose();
  }
});

test('the wall grows by whole centimetres', () => {
  const view = page('c0');
  const { at } = view.drag((t) => [0.2537 * t, view.rise * 0.2537 * t]);
  const grown = Math.hypot(at.x - view.corner.x, at.y - view.corner.y);
  assert.ok(Math.abs(grown * 100 - Math.round(grown * 100)) < 1e-6, `${grown}`);
  view.dispose();
});

test('a level hand stays on the wall at first, then goes level and stays there', () => {
  const view = page('c0');
  const near = view.drag((t) => [0.2 * t, 0]);
  assert.ok(offWall(view, near.at) < 1e-6);
  for (const hand of [0, -view.rise]) {
    const { at, held } = view.drag((t) => [0.9 * t, hand * 0.9 * t]);
    assert.equal(at.y, view.corner.y);
    // Past the pull of the corner above it, at x 5.
    const isLevel = held
      .filter(({ x }) => x - view.corner.x > 0.1)
      .map(({ y }) => Math.abs(y - view.corner.y) < 1e-9);
    const from = isLevel.indexOf(true);
    assert.ok(from > 0 && !isLevel.slice(from).includes(false), 'one change, no flicker');
    assert.ok(from < isLevel.length / 2, `level after ${from} of ${isLevel.length} moves`);
  }
  view.dispose();
});

test('up and down, and with the magnets off, as before', () => {
  const view = page('c0');
  const up = view.drag((t) => [0, -0.4 * t]);
  assert.equal(up.at.x, view.corner.x);
  assert.ok(Math.abs(up.at.y - view.corner.y + 0.4) < 0.0051);
  const free = view.drag((t) => [0.4 * t, 0.013 * t], { bypass: true });
  assert.ok(Math.abs(free.at.y - view.corner.y - 0.01) < 1e-9, `${free.at.y}`);
  view.dispose();
});

test('back near its start, the corner lands on it', async () => {
  const view = page('c0');
  const out = view.drag((t) => [0.5 * t, view.rise * 0.5 * t]);
  assert.equal((await out.drop()).status, 'applied');
  const back = view.drag((t) => [-0.49 * t, -view.rise * 0.49 * t], { from: out.at });
  assert.ok(Math.hypot(back.at.x - view.corner.x, back.at.y - view.corner.y) < 1e-6);
  assert.equal((await back.drop()).status, 'applied');
  assert.equal(view.turns(1), 4);
  view.dispose();
});

test('out level, back near its start: it lands on it, though its wall slants another way now', async () => {
  // Zoomed out the hand is still near that wall, and the corner above lies at the start's x too.
  for (const zoom of [10, ZOOM, 3.1, 2])
    for (const pixels of [0, 4]) {
      const off = pixels / (zoom * 20);
      const view = page('c0');
      const out = view.drag((t) => [0.9 * t, 0], { bypass: true });
      assert.equal((await out.drop()).status, 'applied');
      const path = (t) => [(-0.9 + off) * t, off * t];
      const back = view.drag(path, { from: out.at, zoom });
      const miss = Math.hypot(back.at.x - view.corner.x, back.at.y - view.corner.y);
      assert.ok(miss < 1e-6, `zoom ${zoom}, ${pixels} px off: ${miss}`);
      assert.equal((await back.drop()).status, 'applied');
      assert.equal(view.turns(1), 4);
      view.dispose();
    }
});

test('on a plan drawn square nothing changes', () => {
  const p = page('square');
  assert.equal(p.rise, 0);
  const { at } = p.drag((t) => [0.4 * t, 0.04 * t]);
  assert.equal(at.y, p.corner.y);
  p.dispose();
});
