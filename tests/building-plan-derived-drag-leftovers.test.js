import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlanRoomSides } from '../src/building-plan/room-sides.js';
import { differences, faceOf, lengthOf, near, plan, state } from './helpers/example-rounds.js';

// A drag's leftover (chunk 6, units A and B; decided 2026-12-21). A wall dragged out and back leaves the
// plan as it was: the walls beside it keep their length, name and answers, and the corners stay
// corners. A stretch covered by another wall's end, in line with an outside wall of the same room
// and with nothing of its own, is part of that wall, as on a plan drawn that way; beside shared
// walls only, it stays a cap (F4).

const wallOf = (floor, label) => floor.walls.find((wall) => wall.autoLabel === label);
const capsOf = (room) => room.edges.filter((edge) => edge.profile);
const labelsOf = (floor, roomIndex) =>
  floor.rooms[roomIndex].faces.map(
    (face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel
  );
const close = (value, expected, message) =>
  assert.ok(Math.abs(value - expected) < 5e-6, `${message}: ${value}, not ${expected}`);

test('a wall dragged a little and back leaves its neighbour whole', () => {
  // The Bedroom's W2 stands in line with Room 2's top wall W5; W3 ends at Room 2's W8.
  for (const [room, label, distance, neighbourRoom, neighbour] of [
    [0, 'W2', 0.1, 1, 'W5'],
    [0, 'W2', 0.18, 1, 'W5'],
    [0, 'W3', 0.1, 0, 'W3'],
    [1, 'W5', 0.3, 1, 'W5'],
    [1, 'W8', 0.1, 0, 'W3'],
  ])
    for (const answers of [false, true]) {
      const p = plan('square', 'move_wall', false, answers);
      const before = p.floor();
      const face = faceOf(before, room, label);
      p.applied(face, distance);
      p.applied(face, -distance);
      const told = `${label} ${distance}${answers ? ', answered' : ''}`;
      close(
        lengthOf(p.floor(), neighbourRoom, neighbour),
        lengthOf(before, neighbourRoom, neighbour),
        `${told}: ${neighbour}`
      );
      assert.equal(p.floor().rooms.flatMap(capsOf).length, 0, `${told}: no cap`);
      assert.deepEqual(differences(state(before), state(p.floor())), [], told);
    }
});

test('a stretch a drag covers is part of the wall in line with it at once', () => {
  // W2 pulled in 0.1 m uncovers 0.1 m of W3.1 on Room 2's side, inside W2's end: W5's, as the
  // 0.3 m a longer drag uncovers is.
  for (const distance of [-0.1, -0.3]) {
    const p = plan('square', 'move_wall', false, false);
    p.applied(faceOf(p.floor(), 0, 'W2'), distance);
    close(lengthOf(p.floor(), 1, 'W5'), 3 - distance, `W2 ${distance}`);
    assert.deepEqual(labelsOf(p.floor(), 1), labelsOf(plan('square').floor(), 1));
  }
});

test('what a drag leaves does not change the next one', () => {
  const outline = (p) =>
    p.floor().rooms.map((room) => room.vertices.map((v) => `${v.x.toFixed(5)},${v.y.toFixed(5)}`));
  const fresh = plan('square', 'move_wall', false, false);
  fresh.applied(faceOf(fresh.floor(), 0, 'W3'), -0.3);
  const p = plan('square', 'move_wall', false, false);
  const face = faceOf(p.floor(), 0, 'W3');
  for (const distance of [0.1, -0.1, -0.3]) p.applied(face, distance);
  assert.deepEqual(outline(p), outline(fresh));
});

test('a covered stretch stays apart from a wall it does not belong to', () => {
  // Beside shared walls only (c0: the Bedroom's bottom-right corner behind Room 2's): caps.
  const slanted = plan('c0', 'move_wall', false, false).floor();
  assert.equal(capsOf(slanted.rooms[0]).length, 2);
  // Ending at a Split: W5 split 0.1 m from its end, that piece inside W2's end stays a wall.
  const p = plan('square', 'move_wall', false, false);
  const split = p.session.apply({
    type: 'split_face',
    floorId: p.floorId,
    faceId: faceOf(p.floor(), 1, 'W5'),
    offset: 0.1,
  });
  assert.equal(split.status, 'applied', JSON.stringify(split.issues));
  const before = state(p.floor());
  assert.equal(before[1].walls.length, 6);
  p.applied(faceOf(p.floor(), 0, 'W4'), 0.1);
  p.applied(faceOf(p.floor(), 0, 'W4'), -0.1);
  assert.deepEqual(differences(before, state(p.floor())), []);
});

test('the shared wall keeps its name when the room dragged out and back is not the first', () => {
  for (const name of ['square', 'c1']) {
    const p = plan(name);
    const before = p.floor();
    const face = faceOf(before, 0, 'W2');
    p.applied(face, -0.3);
    p.applied(face, 0.3);
    for (const room of [0, 1])
      assert.ok(labelsOf(p.floor(), room).includes('W3.1'), labelsOf(p.floor(), room).join());
    assert.equal(wallOf(p.floor(), 'W3.1').id, wallOf(before, 'W3.1').id);
    assert.deepEqual(differences(state(before), state(p.floor())), [], name);
  }
});

test('a corner dragged back onto the shared wall’s end stays a corner, and its lengths type', () => {
  for (const [room, label, at] of [
    [0, 'W2', { x: 5, y: 3 }],
    [1, 'W8', { x: 3, y: 3.2 }],
  ]) {
    const p = plan('square');
    const corner = p.floor().rooms[room].vertices.find((v) => near(v, at));
    const face = faceOf(p.floor(), room, label);
    p.applied(face, 0.3);
    p.applied(face, -0.3);
    const back = p.floor().rooms[room].vertices.find((v) => near(v, at));
    assert.equal(back.id, corner.id, `${label}: the corner`);
    assert.equal(back.physicalBoundaryId, undefined, `${label}: no station`);
    for (const side of buildingPlanRoomSides(p.floor(), p.floor().rooms[room], 1))
      assert.ok(!side.stations.some((station) => station.bend), `${label}: no fixed end`);
  }
});

test('the bend where a slanted shared wall ends stays a station when a step closes on it', () => {
  // The other way round from the test above: W3's step closes on the bend, which is not a corner.
  const p = plan('c1');
  const at = { x: 2.988042892, y: 3 };
  const bend = p.floor().rooms[0].vertices.find((v) => near(v, at));
  assert.ok(bend.physicalBoundaryId);
  const face = faceOf(p.floor(), 0, 'W3');
  for (const distance of [-0.3, 0.3, 0.1, -0.1]) p.applied(face, distance);
  const back = p.floor().rooms[0].vertices.find((v) => near(v, at));
  assert.equal(back.id, bend.id);
  assert.ok(back.physicalBoundaryId);
});

// Unit B: a covered stretch whose wall goes on elsewhere loses nothing, so there is nothing to ask
// and nothing to keep as a wall of its own (rule (b), 2026-11-23, tried again 2026-12-21).

test('a small drag does not ask about a wall that goes on', () => {
  // W2 pulled in buries the end of W3.1 on Room 2's side; W3.1 goes on, shorter. (Farther than
  // W2 is thick, the end stands free: a wall of its own, W3.2, with W3.1's answers.)
  for (const name of ['square', 'c0', 'c1'])
    for (const distance of [-0.05, -0.1, -0.15]) {
      const p = plan(name);
      const before = lengthOf(p.floor(), 0, 'W3.1');
      p.applied(faceOf(p.floor(), 0, 'W2'), distance);
      const wall = wallOf(p.floor(), 'W3.1');
      assert.equal(wall.values.material, 'W3.1 concrete', `${name} ${distance}`);
      assert.ok(lengthOf(p.floor(), 0, 'W3.1') < before, `${name} ${distance}: shorter`);
      const held = p.floor().walls.filter((entry) => entry.values?.material === 'W3.1 concrete');
      assert.equal(held.length, 1, `${name} ${distance}: no copy`);
    }
});

test('the stretch waits for the wall that left it, whatever is edited meanwhile', () => {
  // W5 has other answers than W3.1, so the 0.1 m inside W2's end is not W5's: W5 keeps its length
  // at the next edit too, and W3.1 takes the stretch back when W2 returns.
  const p = plan('square');
  const before = state(p.floor());
  p.applied(faceOf(p.floor(), 0, 'W2'), -0.1);
  close(lengthOf(p.floor(), 1, 'W5'), 3, 'W5 after W2 -0.1');
  for (const distance of [0.2, -0.2]) {
    p.applied(faceOf(p.floor(), 1, 'W6'), distance);
    close(lengthOf(p.floor(), 1, 'W5'), 3 + (distance > 0 ? 0.2 : 0), `W5 after W6 ${distance}`);
  }
  p.applied(faceOf(p.floor(), 0, 'W2'), 0.1);
  assert.deepEqual(differences(before, state(p.floor())), []);
});

test('a side’s own answers stay with the wall that goes on', () => {
  const p = plan('square', 'move_wall', false, false);
  const room2 = p.floor().rooms[1].id;
  const finish = () =>
    p.floor().walls.flatMap((wall) =>
      wall.sides
        .map((side) => [side, side.overrides?.finish ?? side.values?.finish])
        .filter(([, value]) => value)
        .map(([side, value]) => `${wall.autoLabel} ${side.roomId === room2} ${value}`)
    );
  const set = p.session.apply({
    type: 'set_property',
    floorId: p.floorId,
    faceId: faceOf(p.floor(), 1, 'W3.1'),
    property: 'finish',
    value: 'Tiles',
  });
  assert.equal(set.status, 'applied', JSON.stringify(set.issues));
  const before = finish();
  assert.equal(before.length, 1);
  for (const distance of [-0.1, 0.1]) {
    p.applied(faceOf(p.floor(), 0, 'W2'), distance);
    assert.deepEqual(finish(), before, `W2 ${distance}`);
  }
});

test('a wall’s step leaves no copy of the wall at the corner', () => {
  // W3 dragged out leaves 0.2 m at the corner, inside W8 and W3.1, and W3 goes on beyond it.
  for (const distance of [0.3, 0.75]) {
    const answered = plan('square');
    const plain = plan('square', 'move_wall', false, false);
    for (const p of [answered, plain]) p.applied(faceOf(p.floor(), 0, 'W3'), distance);
    assert.deepEqual(labelsOf(answered.floor(), 0), labelsOf(plain.floor(), 0));
    const held = answered.floor().walls.filter((wall) => wall.values?.material === 'W3 brick');
    assert.deepEqual(
      held.map((wall) => wall.autoLabel),
      ['W3']
    );
  }
});

// Every wall of the square example and of both slanted plans, dragged out and back. Left out as
// designed: `widen`'s drag away from a shared wall (the widened wall moves whole when dragged
// back, N3) and `widen` outside an entry (only an entry returns the neighbour it pushed).
function sweep(name, policy, answers) {
  const failures = [];
  const scoped = policy === 'widen';
  const floor = plan(name, policy, scoped, answers).floor();
  for (const [roomIndex, room] of floor.rooms.entries())
    for (const face of room.faces) {
      const label = floor.walls.find((wall) => wall.id === face.wallId).autoLabel;
      const shared = floor.rooms.some(
        (other, index) => index !== roomIndex && other.faces.some((x) => x.wallId === face.wallId)
      );
      for (const distance of [0.1, -0.1, 0.3, -0.3]) {
        if (scoped && shared && distance < 0) continue;
        const key = `${['Bedroom', 'Room 2'][roomIndex]} ${label} ${distance}`;
        const p = plan(name, policy, scoped, answers);
        const before = state(p.floor());
        const out = p.drag(face.id, distance);
        const back = out.status === 'applied' ? p.drag(face.id, -distance) : out;
        if (back.status !== 'applied')
          failures.push(`${key}: ${back.status} ${back.issues.map((issue) => issue.code).join()}`);
        else
          for (const found of differences(before, state(p.floor())))
            failures.push(`${key}: ${found}`);
      }
    }
  return failures;
}

for (const name of ['square', 'c0', 'c1'])
  for (const policy of ['move_wall', 'widen'])
    for (const answers of [false, true])
      test(`every wall of the ${name} plan dragged out and back returns (${policy}${policy === 'widen' ? ', in an entry' : ''}${answers ? ', answered' : ''})`, () => {
        assert.deepEqual(sweep(name, policy, answers), []);
      });
