import assert from 'node:assert/strict';
import test from 'node:test';

import { show } from './fixtures/building-plan-canvas-shown.js';

// Where a wall is about to be split: a cut across the whole wall, and the piece whose length is
// typed told apart from the other.

/** Draws the plan and gives what was painted in the accent: `{ shape, alpha, points, width }`. */
function accented(view) {
  const painted = [];
  let points = [];
  const paint = (shape, style) => () => {
    if (ctx[style] !== view.planTheme.accent) return;
    painted.push({ shape, alpha: ctx.globalAlpha, width: ctx.lineWidth, points });
  };
  const { ctx: own } = view;
  const ctx = {
    globalAlpha: 1,
    measureText: own.measureText,
    beginPath: () => (points = []),
    moveTo: (x, y) => points.push({ x, y }),
    lineTo: (x, y) => points.push({ x, y }),
    fillText: (text) => painted.push({ shape: 'text', text }),
    fill: paint('fill', 'fillStyle'),
    stroke: paint('stroke', 'strokeStyle'),
  };
  view.ctx = new Proxy(ctx, { get: (target, key) => target[key] ?? (() => {}) });
  view.render();
  view.ctx = own;
  return painted;
}

const lengthOf = ([a, b]) => Math.hypot(b.x - a.x, b.y - a.y);

test('the split of a selected wall: a cut across it, and its two pieces', () => {
  const { view } = show();
  view.open({ roomId: view.rooms[0].id });
  const wall = view.walls.find((entry) => entry.roomId === view.rooms[0].id && entry.isBoundary);
  view.select({ collection: 'walls', id: wall.id });
  view.runAction('split');
  assert.ok(view.splitEdit, 'the distance is ready to type');
  const { target } = view.splitEdit;
  const whole = lengthOf([target.start, target.end]);
  const thickness = (wall.thickness ?? 0.2) * view.gridSize;

  const drawn = () => {
    const painted = accented(view);
    const pieces = painted.filter(({ shape, points }) => shape === 'fill' && points.length === 4);
    const cut = painted.find(({ shape, points }) => {
      if (shape !== 'stroke' || points.length !== 2) return false;
      const middle = {
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
      };
      return lengthOf(points) > thickness && lengthOf([middle, view.splitEdit.point]) < thickness;
    });
    return { pieces, cut };
  };

  view.typedLength();
  view.lengthFieldTyped('1');
  view.lengthFieldKey('Tab');
  view.lengthFieldKey('Tab');
  const { pieces, cut } = drawn();
  assert.ok(cut, 'a line right across the wall');
  const [measured, other] = pieces.slice(-2);
  assert.ok(measured.alpha > other.alpha, 'the measured piece stands out');
  assert.ok(Math.abs(lengthOf(measured.points) - view.gridSize) < 0.01, 'it is the metre typed');
  assert.ok(Math.abs(lengthOf(measured.points) + lengthOf(other.points) - whole) < 0.01);

  // Measured from the other end, that piece stands out instead.
  view.lengthFieldKey('Tab');
  const [now] = drawn().pieces.slice(-2);
  assert.ok(Math.abs(lengthOf(now.points) - (whole - view.gridSize)) < 0.01);
});

test('one panel, as on a phone: the pill of the length being typed shows what is typed', () => {
  const textsOf = (viewOptions) => {
    const { view } = show({}, viewOptions);
    view.open({ roomId: view.rooms[0].id });
    const wall = view.walls.find((entry) => entry.roomId === view.rooms[0].id && entry.isBoundary);
    view.select({ collection: 'walls', id: wall.id });
    view.runAction('split');
    return (typed) => {
      view.lengthFieldTyped(typed);
      return accented(view).flatMap(({ text }) => text ?? []);
    };
  };
  const phone = textsOf({ onePanel: true });
  assert.ok(phone('1.2').includes('1.2'), 'as it was written, not as 1.20');
  assert.ok(phone('').includes('…'), 'nothing yet');
  // The web's field stands over the length itself.
  const web = textsOf({});
  assert.ok(!web('1.2').includes('1.2'));
  assert.ok(web('1.2').includes('0'), 'the end it is measured from');
});
