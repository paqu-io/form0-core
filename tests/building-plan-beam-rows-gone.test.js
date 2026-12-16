import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { openingCutQuestion } from '../src/building-plan/opening-cut-question.js';

// G36, decision 3 (aligned 2026-12-16): an edit that takes a beam's wall out of the plan, or its
// room off a shared wall. Any beam on such a wall refused the edit, "… would be too short.", so
// with the floor's bands on the wall's own question never showed. Now: the floor's bands go with
// their wall (silently, or with the wall's question, which lists a band row's own values); a beam
// added by hand is asked as a door is; a room leaving a shared wall leaves a beam over the whole
// wall on the wall that stays (WB8). The example: the bottom-right Bedroom 3..8 by 3.2..6.2, W5
// above it (x 5 to 8, outside above), W6 at its right; narrowed 3.5 m from the right, it reaches
// W5 no more. W3.1 (x 3 to 5) is shared with the top-left Bedroom (0..5 by 0..3), its reference
// room; that Bedroom narrowed 2.5 m from the right leaves it to the other.

const yes = { choice: [{ value: 'yes', label: 'Yes' }], other: [] };

function example({ band = false, noDoor = false } = {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `c-${++serial}`,
  });
  const floor = () => session.getSnapshot().floors[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  const face = (roomIndex, label) =>
    floor().rooms[roomIndex].faces.find((entry) => entry.wallId === wall(label).id);
  const beam = (label, offset, length) => {
    applied(
      apply({
        type: 'create_opening',
        kind: 'beam',
        wallId: wall(label).id,
        offset,
        length,
        width: 0.2,
        depth: 0.3,
        underside: 2.7,
        values: {},
      })
    );
    return wall(label).beams.at(-1);
  };
  if (noDoor) {
    const shared = wall('W3.1');
    applied(apply({ type: 'remove_opening', wallId: shared.id, openingId: shared.doors[0].id }));
  }
  if (band)
    applied(
      apply({
        type: 'set_provider',
        nodeKey: 'floors',
        fieldName: 'floor_lintel_band',
        property: 'wall_lintel_band',
        value: yes,
      })
    );
  const lintel = (label) =>
    wall(label).beams.find((entry) => entry.values.wall_beam_band?.choice?.[0]?.value === 'lintel');
  // W5 off the plan: the bottom-right Bedroom narrowed 3.5 m from its right.
  const narrow = () => ({ type: 'resize_face', faceId: face(1, 'W6').id, distance: -3.5 });
  // W3.1 left to the bottom-right Bedroom: the top-left one narrowed 2.5 m from its right.
  const leave = () => ({ type: 'resize_face', faceId: face(0, 'W2').id, distance: -2.5 });
  /** The door question for `operation`, as the canvas builds it. */
  const ask = (operation) => {
    const current = session.getSnapshot();
    const full = { floorId: f.floorId, ...operation };
    const cut = session
      .preview(full)
      .issues?.find((issue) => issue.code === 'opening_cut_requires_confirmation');
    assert.ok(cut, 'the edit asks about a wall child');
    const removing = session.preview({ ...full, removeOpeningIds: cut.openingIds });
    assert.equal(removing.status, 'ready', JSON.stringify(removing.issues));
    return { cut, question: openingCutQuestion({ cut, current, candidate: removing.snapshot }) };
  };
  return { f, session, floor, apply, wall, face, beam, lintel, narrow, leave, ask };
}
const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
const round = (value) => Math.round(value * 1000) / 1000 + 0;
const lengthOf = (wall) => {
  const { start, end } = wall.segments[0];
  return round(Math.hypot(end.x - start.x, end.y - start.y));
};
const buttons = (question) => question.buttons.map(({ id, label }) => [id, label]);
const keep = ['cancel', 'Keep the previous layout'];
const pending = (result) => {
  assert.equal(result.status, 'pending', JSON.stringify(result.issues));
  return result.uiOperations[0].params;
};
/** Every wall's band rows, each over its whole segment. */
const bandsWhole = (t) => {
  for (const wall of t.floor().walls)
    assert.deepEqual(
      wall.beams.map((entry) => [round(entry.offset), round(entry.offset + entry.length)]),
      [[0, lengthOf(wall)]],
      wall.autoLabel
    );
};

test("the floor's band on a wall the edit takes out of the plan goes with it, unasked", () => {
  const t = example({ band: true });
  const w5 = t.wall('W5');
  applied(t.apply(t.narrow()));
  assert.equal(
    t.floor().walls.find((entry) => entry.id === w5.id),
    undefined
  );
  bandsWhole(t);
});

test("the floor's band and the wall's own answer: the wall's question, its band with it", () => {
  const t = example({ band: true });
  applied(
    t.apply({
      type: 'set_property',
      faceId: t.face(1, 'W5').id,
      property: 'finish',
      value: 'Wallpaper',
    })
  );
  const w5 = t.wall('W5');
  const before = t.session.getSnapshot();
  const question = pending(t.apply(t.narrow()));
  assert.equal(question.title, 'W5 no longer in the plan');
  assert.equal(
    question.message,
    "After this edit, W5 is no longer part of the plan. Its own answers go with it: Finish on Bedroom's side: Wallpaper."
  );
  assert.deepEqual(buttons(question), [['remove-walls', 'W5 removed, with its Wallpaper'], keep]);
  const kept = t.session.resolveUIRequest(question.requestId, { value: 'cancel' });
  assert.equal(kept.status, 'unchanged');
  assert.deepEqual(t.session.getSnapshot(), before);
  const again = pending(t.apply(t.narrow()));
  applied(t.session.resolveUIRequest(again.requestId, { value: 'remove-walls' }));
  assert.equal(
    t.floor().walls.find((entry) => entry.id === w5.id),
    undefined
  );
  bandsWhole(t);
});

test("a band row's own value is the wall's own answer: listed in its question", () => {
  const t = example({ band: true });
  applied(
    t.apply({
      type: 'update_opening',
      wallId: t.wall('W5').id,
      openingId: t.lintel('W5').id,
      underside: 2.6,
    })
  );
  const question = pending(t.apply(t.narrow()));
  assert.equal(question.title, 'W5 no longer in the plan');
  assert.equal(
    question.message,
    'After this edit, W5 is no longer part of the plan. Its own answers go with it: Lintel band underside: 2.6 m.'
  );
  assert.deepEqual(buttons(question), [['remove-walls', 'W5 removed, with its 2.6 m'], keep]);
  applied(t.session.resolveUIRequest(question.requestId, { value: 'remove-walls' }));
  bandsWhole(t);
});

for (const [name, offset, length] of [
  ['over the whole wall', 0, 3],
  ['at one end', 0, 1],
]) {
  test(`a beam added by hand ${name}, its wall out of the plan: asked as a door`, () => {
    const t = example();
    const beam = t.beam('W5', offset, length);
    const w5 = t.wall('W5');
    const { cut, question } = t.ask(t.narrow());
    assert.deepEqual(cut.openingIds, [beam.id]);
    assert.equal(question.title, 'Beam B#1 no longer in the plan');
    assert.equal(
      question.message,
      'After this edit, W5 is no longer part of the plan, and Beam B#1 with it.'
    );
    assert.deepEqual(buttons(question), [['remove-openings', 'Beam B#1 removed'], keep]);
    assert.deepEqual(
      question.focus.marks.map(({ kind, id, label, state }) => [kind, id, label, state]),
      [
        ['beam', beam.id, 'Beam B#1', 'removed'],
        ['wall', w5.id, 'W5', 'removed'],
      ]
    );
    // Over its stretch of W5; its label on W5's other face from W5's own, so the two never meet.
    const [beamMark, wallMark] = question.focus.marks;
    const ys = beamMark.polygons[0].map((point) => Math.round(point.y * 1000) / 1000);
    const xs = beamMark.polygons[0].map((point) => Math.round(point.x * 1000) / 1000);
    assert.deepEqual([Math.min(...xs), Math.max(...xs)], [5 + offset, 5 + offset + length]);
    assert.deepEqual([Math.min(...ys), Math.max(...ys)], [3, 3.2]);
    assert.equal(beamMark.tag.normal.y, -wallMark.tag.normal.y);
    applied(t.apply({ ...t.narrow(), removeOpeningIds: cut.openingIds }));
  });
}

test('a room leaving a shared wall: a beam over the whole wall stays where it was, on the wall that stays', () => {
  const t = example({ noDoor: true });
  const beam = t.beam('W3.1', 0, 2);
  const w5 = t.wall('W5').id;
  applied(t.apply(t.leave()));
  // W3.1, now the bottom-right Bedroom's only, rejoins W5 (x 3 to 8): the beam moves to W5 (WB8,
  // Rejoin), its 2 m where they were (G36 hand test, 2026-12-16).
  const holder = t.floor().walls.find((wall) => wall.beams.some((entry) => entry.id === beam.id));
  assert.ok(holder, 'the beam is still in the plan');
  assert.equal(holder.id, w5);
  assert.equal(t.wall('W3.1'), undefined);
  assert.equal(round(lengthOf(holder)), 5);
  const kept = holder.beams.find((entry) => entry.id === beam.id);
  const { start, end } = holder.segments[0];
  const at = (offset) => round(start.x + ((end.x - start.x) * offset) / lengthOf(holder));
  assert.deepEqual(
    [at(kept.offset), at(kept.offset + kept.length)].sort((a, b) => a - b),
    [3, 5]
  );
});

test("a room leaving a shared wall: the floor's bands stay whole", () => {
  const t = example({ band: true, noDoor: true });
  applied(t.apply(t.leave()));
  bandsWhole(t);
});

test('a room leaving a shared wall: a beam at one end of it is asked as a door', () => {
  const t = example({ noDoor: true });
  const beam = t.beam('W3.1', 0, 1);
  const { cut } = t.ask(t.leave());
  assert.deepEqual(cut.openingIds, [beam.id]);
});
