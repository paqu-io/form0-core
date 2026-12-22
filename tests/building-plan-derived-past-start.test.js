import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, lengthOf, near, plan } from './helpers/example-rounds.js';
import { managedCanvas } from './helpers/managed-canvas.js';

// A wall dragged one way and then back past where it started ends as if dragged there directly
// (chunk 6, unit D; agreed 2026-12-22). It started where it stood when the entry opened.
// The example: the Bedroom (0..5 × 0..3) over Room 2 (3..8 × 3.2..6.2); W3 is the Bedroom's bottom
// wall left of the shared W3.1 (x 3..5), W5 Room 2's top wall right of it.

const labelOf = (floor, face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel;
const r = (value) => (+value.toFixed(4)).toString();
/** The corners of a room: where its outline turns. */
const corners = (room) =>
  room.vertices
    .filter((v, i, all) => {
      const [a, b] = [all.at(i - 1), all[(i + 1) % all.length]];
      return Math.abs((v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x)) > 1e-7;
    })
    .map((v) => `${r(v.x)},${r(v.y)}`)
    .sort();
/** What a person sees of each room: its corners, and its walls by name with length and width. */
const shown = (floor) =>
  floor.rooms.map((room, index) => ({
    corners: corners(room),
    walls: room.faces
      .map((face) => {
        const wall = floor.walls.find((entry) => entry.id === face.wallId);
        const label = labelOf(floor, face);
        return `${label} ${r(lengthOf(floor, index, label))} × ${r(wall.properties.wall_thickness)}`;
      })
      .sort(),
  }));
/** The plan in an open entry, a wall dragged by each distance in turn. */
function dragged(name, room, label, distances, { policy = 'widen', answers = false } = {}) {
  const p = plan(name, policy, true, answers);
  const face = faceOf(p.floor(), room, label);
  for (const distance of distances) p.applied(face, distance);
  return p;
}

test('W3 down 0.4 m and then up 0.8 m is in line with Room 2’s left wall, as up 0.4 m', () => {
  const floor = dragged('square', 0, 'W3', [0.4, -0.8]).floor();
  assert.deepEqual(corners(floor.rooms[0]), ['0,0', '0,2.6', '3,2.6', '3,3', '5,0', '5,3']);
  assert.equal(r(lengthOf(floor, 0, 'W3')), '3');
});

test('every wall dragged past its start ends as if dragged there directly', () => {
  for (const name of ['square', 'c0', 'c1']) {
    const start = plan(name, 'widen', true, false).floor();
    for (const [room, { faces }] of start.rooms.entries())
      for (const face of faces) {
        const label = labelOf(start, face);
        const shared = start.rooms.some(
          (other, index) => index !== room && other.faces.some((row) => row.wallId === face.wallId)
        );
        for (const policy of shared ? ['widen', 'move_wall'] : ['widen'])
          for (const first of [0.3, -0.3]) {
            // Under `widen` a shared wall dragged into its own room widens, and moves whole back
            // (N3, entry-return.test.js): not part of this.
            if (shared && policy === 'widen' && first < 0) continue;
            const told = `${name}, room ${room}, ${label}, ${first} (${policy})`;
            const direct = dragged(name, room, label, [-first], { policy }).floor();
            const twice = dragged(name, room, label, [first, -2 * first], { policy }).floor();
            assert.deepEqual(shown(twice), shown(direct), told);
          }
      }
  }
});

test('walls with answers too, and a wall past its start several times', () => {
  for (const name of ['square', 'c0', 'c1'])
    for (const [room, label] of [
      [0, 'W3'],
      [0, 'W3.1'],
      [1, 'W5'],
    ])
      for (const [distances, policy] of [
        [[0.3, -0.6], 'widen'],
        [[0.2, 0.2, -0.7], 'widen'],
        // The shared wall would widen on the way (N3): whole, it goes back and forth too.
        [[0.3, -0.5, 0.6, -0.7], label === 'W3.1' ? 'move_wall' : 'widen'],
      ])
        assert.deepEqual(
          shown(dragged(name, room, label, distances, { policy, answers: true }).floor()),
          shown(dragged(name, room, label, [-0.3], { policy, answers: true }).floor()),
          `${name}, ${label}, ${distances.join(', ')}`
        );
});

test('one Undo takes the whole drag back', () => {
  const p = dragged('square', 0, 'W3', [0.4]);
  const before = p.floor();
  p.applied(faceOf(before, 0, 'W3'), -0.8);
  assert.equal(p.session.undo({ scopeId: 'entry' }).status, 'undone');
  assert.deepEqual(p.floor(), before);
});

const W3_STEP = (floor) => corners(floor.rooms[0]).filter((corner) => corner.endsWith(',2.6'));

test('the start is where the wall stood when the entry opened: once saved, a new one', () => {
  const p = dragged('square', 0, 'W3', [0.4]);
  assert.equal(p.session.acceptScope('entry').status, 'accepted');
  assert.equal(p.session.beginScope({ id: 'entry' }).status, 'opened');
  p.applied(faceOf(p.floor(), 0, 'W3'), -0.8);
  assert.deepEqual(W3_STEP(p.floor()), ['0,2.6', '2.8,2.6'], 'its step stays, as before');
});

test('nor is there a start outside an entry', () => {
  const p = plan('square', 'widen', false, false);
  for (const distance of [0.4, -0.8]) p.applied(faceOf(p.floor(), 0, 'W3'), distance);
  assert.deepEqual(W3_STEP(p.floor()), ['0,2.6', '2.8,2.6']);
});

test('an Undo that moves the wall gives it a new start', () => {
  const p = dragged('square', 0, 'W3', [-0.2, 0.6]);
  assert.equal(p.session.undo({ scopeId: 'entry' }).status, 'undone');
  // W3 stands 0.2 m in, with a step at x 3: that is the start now, not where the entry opened.
  const stands = shown(p.floor());
  const face = faceOf(p.floor(), 0, 'W3');
  p.applied(face, 0.1);
  p.applied(face, -0.1);
  assert.deepEqual(shown(p.floor()), stands);
  p.applied(face, 0.1);
  p.applied(face, -0.3);
  assert.deepEqual(shown(p.floor()), shown(dragged('square', 0, 'W3', [-0.4]).floor()));
});

test('a place on the way that would be refused doesn’t refuse the drag', () => {
  // Out 0.3 m, and Room 2's left wall W8 0.2 m out: where W3 started, it now overlaps that wall.
  const p = dragged('square', 0, 'W3', [0.3]);
  p.applied(faceOf(p.floor(), 1, 'W8'), 0.2);
  p.applied(faceOf(p.floor(), 0, 'W3'), -0.6);
  assert.equal(r(lengthOf(p.floor(), 0, 'W4')), '2.7');
});

test('nor does the way by the start: refused, the wall goes in one', () => {
  for (const [name, room, label, first, [other, between, distance], last] of [
    // By the start, the Shared door is cut, or the row dragged joins another.
    ['square', 0, 'W3.1', -0.35, [0, 'W2', -0.25], 0.8],
    ['square', 1, 'W3.1', 0.35, [1, 'W8', 0.25], -0.8],
    ['c1', 0, 'W3', 0.35, [1, 'W3.1', -0.25], -0.8],
    ['c1', 0, 'W3', -0.35, [1, 'W3.1', -0.25], 0.8],
  ]) {
    const start = plan(name, 'widen', true, false).floor();
    const p = dragged(name, room, label, [first]);
    p.applied(faceOf(start, other, between), distance);
    p.applied(faceOf(start, room, label), last);
  }
});

test('the canvas shows it while dragging, as the entry then saves it', async () => {
  // A canvas names the wall's edge too, and previews in a session of its own.
  const m = managedCanvas();
  m.open();
  const controller = m.controller();
  const w3 = () => {
    const floor = m.plan().floors[0];
    const face = floor.rooms[0].faces.find((entry) => labelOf(floor, entry) === 'W3');
    return { faceId: face.id, edgeId: face.bindings[0].edgeId };
  };
  assert.ok(await controller.apply(m.operation(w3(), 0.4)));
  controller.syncFromState();
  const expected = shown(dragged('square', 0, 'W3', [-0.4]).floor());
  const preview = controller.previewOperation(m.operation(w3(), -0.8));
  assert.equal(preview.status, 'ready', JSON.stringify(preview.issues));
  assert.deepEqual(shown(preview.snapshot.floors[0]), expected, 'while dragging');
  assert.ok(await controller.apply(m.operation(w3(), -0.8)));
  assert.deepEqual(shown(m.plan().floors[0]), expected, 'dropped');
  controller.dispose();
});

test('a shared wall a drag has widened has no start: it goes on whole, as before', () => {
  // Left out on purpose (N3, entry-return.test.js): the wall keeps the width it was dragged to.
  const p = dragged('square', 0, 'W3.1', [-0.1, 0.45]);
  const [bedroom, room2] = shown(p.floor());
  const direct = shown(dragged('square', 0, 'W3.1', [0.35], { policy: 'move_wall' }).floor());
  assert.deepEqual(bedroom.corners, direct[0].corners);
  assert.ok(room2.walls.includes('W3.1 2 × 0.3'), room2.walls.join(', '));
  // Its step has the name a direct drag gives it.
  const names = (room) => room.walls.map((wall) => wall.split(' ')[0]);
  assert.deepEqual(names(bedroom), names(direct[0]));
});

test('a thickness typed for the wall is part of its start', () => {
  const thick = (p) => {
    const floor = p.floor();
    const wall = floor.walls.find((entry) => entry.autoLabel === 'W3');
    const typed = p.session.apply(
      {
        type: 'set_property',
        floorId: p.floorId,
        wallId: wall.id,
        property: 'wall_thickness',
        value: 0.1,
      },
      { scopeId: 'entry' }
    );
    assert.equal(typed.status, 'applied', JSON.stringify(typed.issues));
  };
  const p = dragged('square', 0, 'W3', []);
  thick(p);
  for (const distance of [0.4, -0.8]) p.applied(faceOf(p.floor(), 0, 'W3'), distance);
  const direct = dragged('square', 0, 'W3', []);
  thick(direct);
  direct.applied(faceOf(direct.floor(), 0, 'W3'), -0.4);
  assert.deepEqual(shown(p.floor()), shown(direct.floor()));
});

test('a typed length past the start ends as the drag does', () => {
  // W4, the Bedroom's left side: 3 m, 3.4 m, then typed as 2.6 m, its top end staying. At its start
  // W3 is in line with the shared W3.1, which stays.
  const p = dragged('square', 0, 'W3', [0.4]);
  const room = p.floor().rooms[0];
  const at = (x, y) => {
    const corner = room.vertices.find((v) => near(v, { x, y }));
    return { kind: 'corner', vertexId: corner.id };
  };
  const typed = p.session.apply(
    {
      type: 'set_length',
      floorId: p.floorId,
      roomId: room.id,
      from: at(0, 0),
      to: at(0, 3.4),
      keep: 'from',
      length: 2.6,
    },
    { scopeId: 'entry' }
  );
  assert.equal(typed.status, 'applied', JSON.stringify(typed.issues));
  assert.deepEqual(shown(p.floor()), shown(dragged('square', 0, 'W3', [-0.4]).floor()));
});
