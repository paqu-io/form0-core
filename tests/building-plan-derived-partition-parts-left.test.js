import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanSession,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// A free wall split, then one part removed: what is left kept its split point, though nothing meets it
// there any more, so it only moved sideways and couldn't be lengthened, turned or given a length.

const round = (value) => +value.toFixed(3);

/** A free wall from (1, 1.5) to (4, 1.5) in the Bedroom, split at `offsets` from its last split. */
function splitWall(offsets) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const open = (snapshot) =>
    createBuildingPlanSession({
      snapshot,
      properties: f.meta.properties,
      createId: () => `part-${++serial}`,
    });
  let session = open(f.snapshot);
  const floor = () => session.getSnapshot().floors[0];
  const room = () => floor().rooms[0];
  const parts = () => room().faces.filter((face) => face.freePath);
  const label = (face) => floor().walls.find(({ id }) => id === face.wallId).autoLabel;
  const part = (name) => parts().find((face) => label(face) === name);
  const run = (operation) => session.apply({ floorId: f.floorId, roomId: room().id, ...operation });
  const apply = (operation) => {
    const result = run(operation);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
  };
  const shapes = () =>
    Object.fromEntries(
      parts().map((face) => [
        label(face),
        face.freePath.map(({ x, y, editingCutId }) => [round(x), round(y), Boolean(editingCutId)]),
      ])
    );
  const move = (name, [a, b]) => {
    const face = part(name);
    const by = [a, b];
    const vertices = face.freePath.map(({ x, y }, i) => ({ x: x + by[i][0], y: y + by[i][1] }));
    return { type: 'update_wall', wallId: face.wallId, faceId: face.id, vertices };
  };
  const setLength = (name, keep, length) => {
    const [from, to] = ['start', 'end'].map((end) => ({
      kind: 'free_wall',
      faceId: part(name).id,
      end,
    }));
    return { type: 'set_length', from, to, keep, length };
  };
  const remove = (name) => apply({ type: 'remove_face', faceId: part(name).id });
  const reopen = () => {
    const record = writeBuildingPlanRecord({
      meta: f.meta,
      plan: session.getSnapshot(),
      createRowId: () => `row-${++serial}`,
    });
    session = open(readBuildingPlanRecord({ meta: f.meta, record }));
  };
  apply({ type: 'create_free_wall', start: { x: 1, y: 1.5 }, end: { x: 4, y: 1.5 } });
  for (const offset of offsets) apply({ type: 'split_face', faceId: parts().at(-1).id, offset });
  return { run, apply, parts, shapes, move, setLength, remove, reopen };
}

const LONGER = [
  [0, 0],
  [0.2, 0],
];
const TURNED = [
  [0, 0],
  [0, 0.3],
];

test('the part left of a split free wall is a wall like any other', () => {
  for (const [offsets, removed, left] of [
    [[1], ['W9.1'], 'W9'],
    [[1], ['W9'], 'W9.1'],
    [[1, 1], ['W9.1'], 'W9'],
    [[1, 1], ['W9.1'], 'W9.2'],
    [[1, 1], ['W9.2', 'W9.1'], 'W9'],
  ])
    for (const saved of [false, true]) {
      const told = `${offsets} without ${removed}, ${left}${saved ? ', saved' : ''}`;
      const from = () => {
        const t = splitWall(offsets);
        removed.forEach((name) => t.remove(name));
        if (saved) t.reopen();
        return t;
      };
      const shape = from().shapes()[left];
      assert.ok(shape, told);
      assert.ok(!shape.some(([, , isCut]) => isCut), told);
      assert.ok(
        !from()
          .parts()
          .some(({ lineage }) => lineage?.editingOriginFaceId),
        told
      );
      const [[x1, y1], [x2, y2]] = shape;
      for (const [edit, expected] of [
        [(t) => t.move(left, LONGER), [x1, y1, x2 + 0.2, y2]],
        [(t) => t.move(left, TURNED), [x1, y1, x2, y2 + 0.3]],
        [(t) => t.setLength(left, 'from', 1.6), [x1, y1, x1 + 1.6, y2]],
      ]) {
        const t = from();
        t.apply(edit(t));
        const after = t.shapes()[left].flatMap(([x, y]) => [x, y]);
        assert.deepEqual(after, expected.map(round), told);
      }
    }
});

test('parts that still meet stay one split wall', () => {
  const t = splitWall([1, 1]);
  t.remove('W9.2');
  const cut = [true, false];
  assert.deepEqual(
    [t.shapes().W9, t.shapes()['W9.1']].map((path) => path.map((point) => point[2])),
    [[...cut].reverse(), cut]
  );
  assert.equal(t.run(t.move('W9.1', LONGER)).issues[0].code, 'partition_alignment');
  const cutId = t.parts()[0].freePath[1].editingCutId;
  t.apply({ type: 'rejoin_cut', cutId });
  assert.deepEqual(t.shapes(), {
    W9: [
      [1, 1.6, false],
      [3, 1.6, false],
    ],
  });
});

/** The second half moved down 0.5: W9, its step W9.2, W9.1. */
const stepped = () => {
  const t = splitWall([1.5]);
  t.apply(
    t.move('W9.1', [
      [0, 0.5],
      [0, 0.5],
    ])
  );
  assert.equal(t.parts().filter(({ lineage }) => lineage?.editingReturn).length, 1);
  return t;
};

test('beside a step, the step stays as a part of its own, joined to the part left', () => {
  for (const [removed, left] of [
    ['W9', 'W9.1'],
    ['W9.1', 'W9'],
  ]) {
    const t = stepped();
    const step = t.shapes()['W9.2'];
    t.remove(removed);
    assert.ok(!t.parts().some(({ lineage }) => lineage?.editingReturn), removed);
    const [kept, turn] = [t.shapes()[left], t.shapes()['W9.2']];
    assert.deepEqual(
      turn.map((point) => point.slice(0, 2)),
      step.map((point) => point.slice(0, 2)),
      removed
    );
    // One split point left on each, where they meet.
    const cuts = [kept, turn].map((path) => path.filter((point) => point[2]));
    assert.equal(cuts[0].length, 1, removed);
    assert.deepEqual(cuts[0], cuts[1], removed);
    // Both move again (refused before: "Rejoin the splits on this return").
    t.apply(
      t.move(left, [
        [0, 0.1],
        [0, 0.1],
      ])
    );
  }
});

test('the step removed, its two parts are walls of their own', () => {
  const t = stepped();
  t.remove('W9.2');
  assert.ok(
    !Object.values(t.shapes())
      .flat()
      .some(([, , isCut]) => isCut)
  );
  const other = t.shapes()['W9.1'];
  t.apply(t.move('W9', LONGER));
  assert.equal(t.parts().length, 2);
  assert.deepEqual(t.shapes()['W9.1'], other);
});
