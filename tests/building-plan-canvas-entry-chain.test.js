import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isElsewhere, nextEntryStep } from '../src/building-plan/canvas/internals.js';

// The entries between open too (the web's rule since 2026-11-22, the phone's since 2026-12-27).
it('the next row on the way from an entry is one level below it', () => {
  const room = [
    { repeatableKey: 'floors', instanceId: 'F' },
    { key: 'rooms', id: 'R' },
  ];
  const target = [
    { key: 'floors', id: 'F' },
    { key: 'rooms', id: 'R' },
    { key: 'walls', id: 'W' },
    { key: 'doors', id: 'D' },
  ];
  assert.deepEqual(nextEntryStep(room, target), {
    next: { key: 'walls', id: 'W' },
    depth: 2,
    more: true,
  });
  assert.deepEqual(nextEntryStep(room, target.slice(0, 3)), {
    next: { key: 'walls', id: 'W' },
    depth: 2,
    more: false,
  });
  assert.equal(nextEntryStep(room, target.slice(0, 2)), null, 'the entry itself');
  const otherRoom = [target[0], { key: 'rooms', id: 'R2' }, { key: 'walls', id: 'W' }];
  assert.equal(nextEntryStep(room, otherRoom), null, 'a row of another room');
});

// A double-click on what the entry can't open says where it opens (decided 2026-11-26): outside
// the entry's reach is neither the entry, a parent of it, nor below it.
it("tells a row outside an entry's reach from the entry, its parents and its rows", () => {
  const floor = { key: 'floors', id: 'F' };
  const room = { key: 'rooms', id: 'R1' };
  const wall = [floor, room, { repeatableKey: 'walls', instanceId: 'W1' }];
  const own = [floor, room, { key: 'walls', id: 'W1' }];
  assert.equal(isElsewhere(wall, own), false, 'the entry');
  assert.equal(isElsewhere(wall, [floor, room]), false, 'its room');
  assert.equal(isElsewhere(wall, [...own, { key: 'doors', id: 'D1' }]), false, 'its door');
  assert.equal(isElsewhere(wall, [floor, room, { key: 'columns', id: 'C1' }]), true, 'a column');
  assert.equal(
    isElsewhere(wall, [floor, room, { key: 'walls', id: 'W3' }, { key: 'doors', id: 'D2' }]),
    true,
    "another wall's door"
  );
  assert.equal(isElsewhere(wall, [floor, { key: 'rooms', id: 'R2' }]), true, 'another room');
});
