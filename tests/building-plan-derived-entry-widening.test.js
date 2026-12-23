import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, plan } from './helpers/example-rounds.js';
import { managedCanvas } from './helpers/managed-canvas.js';

// N3 (chunk 6, option B; agreed 2026-12-22): a shared wall that an entry's drags widened is thinned
// back by a drag towards the other room, which stands still, before it moves whole. The width a
// drag gave the wall is not its own until the entry is saved, so several drags end as one would:
// widened, held at the widest wall (0.7 m), parted and joined again.
// The example: the Bedroom (0..5 × 0..3) over Room 2 (3..8 × 3.2..6.2), W3.1 shared over x 3..5.

const r = (value) => (+value.toFixed(4)).toString();
const wallOf = (floor, face) => floor.walls.find((wall) => wall.id === face.wallId);
/** Each room's outline and its walls: name (unless not asked), exposure, thickness, doors, answer. */
const shown = (floor, names = true) =>
  floor.rooms.map((room) => ({
    outline: room.vertices.map((v) => `${r(v.x)},${r(v.y)}`),
    walls: room.faces
      .map((face) => {
        const wall = wallOf(floor, face);
        const own = wall.overrides?.wall_thickness == null ? '' : ' own';
        const width = r(wall.properties.wall_thickness);
        const answer = wall.values?.material ?? '';
        return `${names ? wall.autoLabel : ''} ${wall.exposure} ${width}${own} ${wall.doors.length} ${answer}`;
      })
      .sort(),
  }));
/** The bottom of the Bedroom and the top of Room 2 at x 4, and the shared wall's own thickness. */
function between({ rooms: [bedroom, room2], walls }) {
  const y = (room, pick, within) => pick(...room.vertices.filter(within).map((v) => v.y));
  const wall = walls.find((entry) => entry.exposure === 'interior' && entry.autoLabel === 'W3.1');
  return [
    r(y(bedroom, Math.max, (v) => v.x > 4 && v.x < 5.001)),
    r(y(room2, Math.min, (v) => v.x < 5.001)),
    wall ? r(wall.properties.wall_thickness) : 'apart',
    wall?.overrides?.wall_thickness == null ? 'inherited' : 'own',
  ].join(' ');
}
/** The dragged row, or the one that stands there once the rooms parted (c1's Room 2: a new row). */
function stillThere(floor, index, faceId) {
  const room = floor.rooms[index];
  if (room.faces.some((face) => face.id === faceId)) return faceId;
  const at = (id) => room.vertices.find((vertex) => vertex.id === id);
  const facing = room.faces.flatMap((face) =>
    face.edgeIds.flatMap((edgeId) => {
      const edge = room.edges.find((entry) => entry.id === edgeId);
      const [a, b] = [at(edge.startId), at(edge.endId)];
      return Math.min(a.x, b.x) < 4 && Math.max(a.x, b.x) > 4 ? [{ id: face.id, y: a.y }] : [];
    })
  );
  return facing.sort((p, q) => (index ? p.y - q.y : q.y - p.y))[0].id;
}
/** The shared wall dragged by one room's face, a distance at a time, in one entry. */
function dragged(distances, { name = 'square', room = 0, answers = false, before } = {}) {
  const p = plan(name, 'widen', true, answers);
  before?.(p);
  const face = faceOf(p.floor(), room, 'W3.1');
  for (const distance of distances) p.applied(stillThere(p.floor(), room, face), distance);
  return p;
}
const setExterior = (value) => (p) => {
  const operation = { type: 'set_provider', floorId: p.floorId, nodeKey: 'floors' };
  const field = { fieldName: 'floor_exterior_wall_thickness', property: 'wall_thickness', value };
  assert.equal(p.session.apply({ ...operation, ...field }).status, 'applied');
};
const typeThickness = (p, value) => {
  const wall = p.floor().walls.find((entry) => entry.autoLabel === 'W3.1');
  const operation = { type: 'set_property', floorId: p.floorId, wallId: wall.id };
  const typed = p.session.apply(
    { ...operation, property: 'wall_thickness', value },
    { scopeId: 'entry' }
  );
  assert.equal(typed.status, 'applied', JSON.stringify(typed.issues));
};

test('widened and dragged back, the wall gets thinner and Room 2 stands still', () => {
  assert.equal(between(dragged([-0.45]).floor()), '2.55 3.2 0.65 own');
  assert.equal(between(dragged([-0.45, 0.2]).floor()), '2.75 3.2 0.45 own');
  assert.equal(between(dragged([-0.45, 0.45]).floor()), '3 3.2 0.2 inherited');
  assert.equal(between(dragged([-0.45, 0.6]).floor()), '3.15 3.35 0.2 inherited');
});

test('back where it started, both rooms are as the entry opened, whichever is dragged', () => {
  for (const name of ['square', 'c0', 'c1'])
    for (const room of [0, 1])
      for (const answers of [false, true]) {
        // With answers, c1's wall leaves a 12 mm one beside it when it widens from the Bedroom: one of
        // the slanted drags that don't come back yet (chunk 6).
        if (name === 'c1' && room === 0 && answers) continue;
        for (const distances of [
          [-0.1, 0.1],
          [-0.3, 0.3],
          [-0.45, 0.45],
          [-0.2, -0.2, 0.1, 0.3],
          [-0.3, 0.6, -0.3],
        ]) {
          const start = shown(plan(name, 'widen', true, answers).floor());
          const end = shown(dragged(distances, { name, room, answers }).floor());
          const told = `${name}, room ${room}, answers ${answers}, ${distances.join(', ')}`;
          assert.deepEqual(end, start, told);
        }
      }
});

test('several drags end as one: thinner, thicker, held or apart', () => {
  for (const name of ['square', 'c0', 'c1'])
    for (const room of [0, 1])
      for (const [distances, direct] of [
        [[-0.45, 0.2], -0.25],
        [[-0.1, -0.2], -0.3],
        [[-0.1, -0.5], -0.6],
        [[-0.45, -0.15], -0.6],
        [[-0.45, -0.6], -1.05],
        [[-0.45, -0.15, 0.6, 0.15], 0.15],
      ]) {
        // Parted on c1, Room 2's wall is W9 where one drag names it W3.2.
        const names = name !== 'c1' || room === 0;
        assert.deepEqual(
          shown(dragged(distances, { name, room }).floor(), names),
          shown(dragged([direct], { name, room }).floor(), names),
          `${name}, room ${room}: ${distances.join(', ')}`
        );
      }
});

test('apart after two drags, each room keeps a wall as thick as before, and they join again', () => {
  const p = dragged([-0.1, -0.5]);
  assert.equal(between(p.floor()), '2.4 3.2 apart inherited');
  const [bedroom, room2] = shown(p.floor());
  for (const { walls } of [bedroom, room2])
    assert.ok(
      walls.every((wall) => !wall.includes('own')),
      walls.join(', ')
    );
  p.applied(faceOf(p.floor(), 0, 'W3.1'), 0.6);
  assert.deepEqual(shown(p.floor()), shown(plan('square', 'widen', true, false).floor()));
});

test('held at the widest wall, it thins from there; pulled on, the rooms part', () => {
  // Exterior walls 0.5: two of them need 1 m, so between 0.7 and 1 m the face holds.
  const before = setExterior(0.5);
  const at = (...distances) => between(dragged(distances, { before }).floor());
  assert.equal(at(-0.6), '2.5 3.2 0.7 own');
  assert.equal(at(-0.6, 0.3), '2.8 3.2 0.4 own');
  assert.equal(at(-0.6, 0.5), '3 3.2 0.2 inherited');
  assert.equal(at(-0.3, -0.3), '2.5 3.2 0.7 own', 'held in two drags too');
  assert.equal(at(-0.6, -0.1), '2.5 3.2 0.7 own', 'pulled on a little, it holds');
  assert.equal(at(-0.6, -0.1, -0.1, 0.5), '3 3.2 0.2 inherited');
  assert.equal(at(-0.3, -0.5), at(-0.8));
  assert.equal(at(-0.3, -0.5), '2.2 3.2 apart inherited');
  assert.equal(at(-0.3, -0.5, 0.8), '3 3.2 0.2 inherited');
});

test('a wall with a thickness of its own gets that one back', () => {
  const before = (p) => {
    typeThickness(p, 0.3);
    assert.equal(p.session.acceptScope('entry').status, 'accepted');
    p.session.beginScope({ id: 'entry' });
  };
  const start = dragged([], { before }).floor();
  assert.equal(between(start).split(' ').slice(2).join(' '), '0.3 own');
  for (const distances of [
    [-0.3, 0.3],
    [-0.2, 0.4, -0.2],
    [-0.2, -0.6, 0.8],
  ])
    assert.deepEqual(shown(dragged(distances, { before }).floor()), shown(start), distances.join());
});

test('a thickness typed after the drag stays: the wall moves whole at it', () => {
  const p = dragged([-0.2]);
  typeThickness(p, 0.5);
  const [bottom, top] = between(p.floor()).split(' ').map(Number);
  p.applied(faceOf(p.floor(), 0, 'W3.1'), 0.1);
  assert.equal(between(p.floor()), `${r(bottom + 0.1)} ${r(top + 0.1)} 0.5 own`);
  // What a drag adds to it goes again.
  p.applied(faceOf(p.floor(), 0, 'W3.1'), -0.25);
  p.applied(faceOf(p.floor(), 0, 'W3.1'), 0.15);
  assert.equal(between(p.floor()), `${r(bottom)} ${r(top)} 0.5 own`);
});

test('once saved, and outside an entry, a wall as thick as that moves whole', () => {
  const saved = dragged([-0.3]);
  assert.equal(saved.session.acceptScope('entry').status, 'accepted');
  saved.session.beginScope({ id: 'entry' });
  saved.applied(faceOf(saved.floor(), 0, 'W3.1'), 0.3);
  assert.equal(between(saved.floor()), '3 3.5 0.5 own');
  const free = plan('square', 'widen', false, false);
  for (const distance of [-0.3, 0.3]) free.applied(faceOf(free.floor(), 0, 'W3.1'), distance);
  assert.equal(between(free.floor()), '3 3.5 0.5 own');
});

test('a hair off the start is the start: the thickness is the inherited one', () => {
  // The web page rounds a drag to 0.01 mm.
  for (const off of [-0.00005, 0.00001, 0.00005])
    assert.equal(between(dragged([-0.45, 0.45 + off]).floor()), '3 3.2 0.2 inherited', `${off}`);
});

test('the other room’s side dragged after moves the wall whole: it stands where it started', () => {
  const p = dragged([-0.2]);
  p.applied(faceOf(p.floor(), 1, 'W3.1'), 0.1);
  assert.equal(between(p.floor()), '2.7 3.1 0.4 own');
  // The Bedroom's side is 0.3 m in, 0.2 of it the drag's thickness.
  p.applied(faceOf(p.floor(), 0, 'W3.1'), 0.3);
  assert.equal(between(p.floor()), '3 3.2 0.2 inherited');
});

test('what another drag left of the wall while it was that thick gives the thickness back too', () => {
  // The Bedroom's right side W2 comes in: 0.3 m of the thickened wall is Room 2's outside wall now.
  for (const name of ['square', 'c0', 'c1'])
    for (const back of [0.1, 0.3, 0.4]) {
      const p = dragged([-0.3], { name });
      p.applied(faceOf(p.floor(), 0, 'W2'), -0.3);
      const copied = p.floor().walls.filter((wall) => wall.exposure === 'exterior');
      assert.equal(copied.filter((wall) => wall.overrides?.wall_thickness === 0.5).length, 1, name);
      p.applied(faceOf(p.floor(), 0, 'W3.1'), back);
      for (const wall of p.floor().walls)
        assert.equal(
          r(wall.properties.wall_thickness),
          wall.exposure === 'interior' && wall.autoLabel === 'W3.1' && back === 0.1 ? '0.4' : '0.2',
          `${name}, back ${back}: ${wall.autoLabel}`
        );
    }
});

test('one Undo takes the drag back whole', () => {
  const p = dragged([-0.45]);
  const before = p.floor();
  p.applied(faceOf(before, 0, 'W3.1'), 0.6);
  assert.equal(p.session.undo({ scopeId: 'entry' }).status, 'undone');
  assert.deepEqual(p.floor(), before);
});

test('the canvas shows it while dragging, as the entry then saves it', async () => {
  const m = managedCanvas();
  m.open();
  const controller = m.controller();
  const shared = () => {
    const floor = m.plan().floors[0];
    const face = floor.rooms[0].faces.find((entry) => wallOf(floor, entry).autoLabel === 'W3.1');
    return { faceId: face.id, edgeId: face.bindings[0].edgeId };
  };
  assert.ok(await controller.apply(m.operation(shared(), -0.45)));
  controller.syncFromState();
  assert.equal(between(m.plan().floors[0]), '2.55 3.2 0.65 own');
  for (const [distance, expected] of [
    [0.2, '2.75 3.2 0.45 own'],
    [0.6, '3.15 3.35 0.2 inherited'],
    [-0.15, '2.4 3.2 apart inherited'],
  ]) {
    const preview = controller.previewOperation(m.operation(shared(), distance));
    assert.equal(preview.status, 'ready', JSON.stringify(preview.issues));
    assert.equal(between(preview.snapshot.floors[0]), expected, `while dragging ${distance}`);
  }
  assert.ok(await controller.apply(m.operation(shared(), 0.45)));
  assert.equal(between(m.plan().floors[0]), '3 3.2 0.2 inherited', 'dropped');
  controller.dispose();
});
