import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, layout, twoRooms } from './helpers/room-layouts.js';

// A property is set on the element that `wallId`, `faceId`, `roomId` or `nodeKey` names, else on the
// floor. `subject`, which questions and issues carry, isn't an address: it was ignored, and the
// whole floor changed (the wider check, 2026-12-24).

const PROPERTY = { property: 'wall_thickness', value: 0.3 };

test('a property addressed with `subject` is refused, and nothing changes', () => {
  const plan = layout({ rooms: twoRooms() });
  const { id } = plan.wallAt(0, [1.5, 3]);
  const before = plan.floor();
  for (const type of ['set_property', 'set_defaults', 'set_provider']) {
    const result = plan.apply({ type, subject: { type: 'wall', id }, ...PROPERTY });
    assert.equal(result.status, 'conflict', type);
    assert.equal(result.issues[0].code, 'invalid_subject', type);
  }
  assert.deepEqual(plan.floor(), before);
});

test('`wallId` changes that wall only; no address, the floor', () => {
  const plan = layout({ rooms: twoRooms() });
  const thick = () => plan.floor().walls.filter((w) => w.properties.wall_thickness === 0.3).length;
  applied(
    plan,
    plan.apply({ type: 'set_property', wallId: plan.wallAt(0, [1.5, 3]).id, ...PROPERTY })
  );
  assert.equal(thick(), 1);
  applied(plan, plan.apply({ type: 'set_property', ...PROPERTY }));
  assert.ok(thick() > 1);
});
