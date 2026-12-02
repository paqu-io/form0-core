import {
  originalVertices,
  originalFaces,
  openingWorldPositions,
} from './helpers/building-plan-v2.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  createBuildingPlanSession,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
  validateBuildingPlanSnapshot,
  BuildingPlanCanvasController,
} from '../src/index.js';
import { buildingPlanFootprints } from '../src/building-plan/footprints.js';
import { pointInPolygon } from '../src/building-plan/geometry.js';
const fixture = () => {
  const f = createBuildingPlanExample();
  let id = 0;
  return {
    ...f,
    session: createBuildingPlanSession({
      snapshot: readBuildingPlanRecord({ meta: f.meta, record: f.record }),
      properties: f.meta.properties,
      createId: () => `boundary-${++id}`,
    }),
  };
};
const edit = (f, faceId, distance, extra = {}) =>
  f.session.apply({ type: 'resize_face', floorId: f.floorId, faceId, distance, ...extra });
function coverage(plan) {
  const floor = plan.floors[0];
  const material = buildingPlanFootprints(floor, 1).wallFootprints.flatMap((wall) => wall.polygons);
  for (const room of plan.floors[0].rooms)
    for (let i = 0; i < room.edges.length; i++) {
      const edge = room.edges[i];
      if (edge.profile) {
        assert.ok(floor.walls.some((wall) => wall.id === edge.profile.wallId));
        const a = room.vertices[i],
          b = room.vertices[(i + 1) % room.vertices.length];
        for (const ratio of [0, 0.25, 0.5, 0.75, 1]) {
          const point = { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
          assert.ok(
            material.some((polygon) => pointInPolygon(point, polygon)),
            'A derived profile must be supplied by physical wall material'
          );
        }
        continue;
      }
      const intervals = room.faces
        .flatMap((f) => f.bindings.filter((b) => b.edgeId === edge.id).map((b) => b.roomInterval))
        .sort((a, b) => a[0] - b[0]);
      let end = 0;
      for (const [a, b] of intervals) {
        assert.ok(a <= end + 1e-6, 'No gap in a captured boundary');
        end = Math.max(end, b);
      }
      const a = room.vertices[i],
        b = room.vertices[(i + 1) % room.vertices.length];
      assert.ok(
        Math.abs(end - Math.hypot(b.x - a.x, b.y - a.y)) < 1e-6,
        'Physical walls must reach the captured corner'
      );
    }
}
test('extending a shared boundary retains full wall coverage, opening position and source observations', () => {
  const f = fixture(),
    before = f.session.getSnapshot();
  assert.equal(edit(f, originalFaces(before.floors[0].rooms[1])[3].id, 3.2).status, 'applied');
  const after = f.session.getSnapshot();
  coverage(after);
  assert.deepEqual(validateBuildingPlanSnapshot(after), []);
  assert.deepEqual(after.floors[0].observations, before.floors[0].observations);
  // The door keeps its place, size and answers; the wall it lies on now runs further, so its
  // stored segment is that wall's (W2: openings are anchored on their row).
  const ends = (plan) =>
    openingWorldPositions(plan).map(({ start, end, ...rest }) => ({
      ...rest,
      ends: [start, end].map(({ x, y }) => `${x},${y}`).sort(),
    }));
  assert.deepEqual(ends(after.floors[0]), ends(before.floors[0]));
  const values = (plan) => plan.walls.flatMap((w) => w.doors).map((door) => door.values);
  assert.deepEqual(values(after.floors[0]), values(before.floors[0]));
  f.session.undo();
  assert.deepEqual(f.session.getSnapshot(), before);
  f.session.redo();
  assert.deepEqual(f.session.getSnapshot(), after);
});
test('the supplied W3/W2 contact sequence establishes sharing and avoids the narrow dent', () => {
  const f = fixture(),
    right = originalFaces(f.snapshot.floors[0].rooms[0])[1].id;
  for (const [face, distance] of [
    [f.faceA, 0.6],
    [right, -0.4],
    [right, 0.2],
  ])
    assert.equal(edit(f, face, distance).status, 'applied');
  const aligned = f.session.getSnapshot().floors[0];
  const rightOwner = f.snapshot.floors[0].rooms[0].faces.find((face) => face.id === right).wallId;
  const a = aligned.rooms[0].faces.find((face) => {
    const wall = aligned.walls.find((wall) => wall.id === face.wallId);
    return (
      wall.exposure === 'interior' &&
      (wall.id === rightOwner || wall.lineage?.splitFromWallId === rightOwner)
    );
  });
  assert.ok(a, 'The contact has a shared physical piece.');
  const b = aligned.rooms[1].faces.find((face) => face.wallId === a.wallId);
  assert.equal(a.wallId, b.wallId, 'A completed compatible contact must be shared');
  assert.equal(edit(f, f.faceA, -0.8).status, 'applied');
  const after = f.session.getSnapshot();
  assert.ok(after.floors[0].walls.every((wall) => wall.segments.length === 1));
  coverage(after);
  assert.deepEqual(validateBuildingPlanSnapshot(after), []);
  const record = writeBuildingPlanRecord({ meta: f.meta, plan: after, record: f.record });
  assert.deepEqual(
    readBuildingPlanRecord({ meta: f.meta, record }).floors[0].rooms,
    after.floors[0].rooms
  );
  f.session.undo();
  f.session.redo();
  assert.deepEqual(f.session.getSnapshot(), after);
});
for (const kind of ['door', 'window'])
  test(`partial ${kind} cuts require a precise confirmation and remove atomically`, () => {
    const f = fixture();
    if (kind === 'window') {
      const p = f.session.getSnapshot();
      const wall = p.floors[0].walls.find((w) => w.doors.length);
      wall.windows = wall.doors.map((d) => ({ ...d, type: 'window' }));
      wall.doors = [];
      f.session = createBuildingPlanSession({ snapshot: p, properties: f.meta.properties });
    }
    const before = f.session.getSnapshot(),
      left = originalFaces(before.floors[0].rooms[1])[3].id;
    const r = edit(f, left, -1);
    assert.equal(r.status, 'conflict');
    assert.equal(r.issues[0].code, 'opening_cut_requires_confirmation');
    const ids = r.issues[0].openingIds;
    assert.equal(ids.length, 1);
    assert.deepEqual(f.session.getSnapshot(), before);
    assert.equal(edit(f, left, -1, { removeOpeningIds: ['unrelated'] }).status, 'conflict');
    assert.equal(edit(f, left, -1, { removeOpeningIds: ids }).status, 'applied');
    const after = f.session.getSnapshot();
    assert.equal(after.floors[0].walls.flatMap((w) => [...w.doors, ...w.windows]).length, 0);
    assert.equal(originalVertices(after.floors[0].rooms[1])[0].x, 4);
    f.session.undo();
    assert.deepEqual(f.session.getSnapshot(), before);
    f.session.redo();
    assert.deepEqual(f.session.getSnapshot(), after);
  });
test('an opening wholly outside the edited room remains on the stationary physical wall', () => {
  const f = fixture(),
    before = f.session.getSnapshot();
  assert.equal(edit(f, originalFaces(before.floors[0].rooms[1])[3].id, -1.8).status, 'applied');
  assert.deepEqual(
    openingWorldPositions(f.session.getSnapshot().floors[0]),
    openingWorldPositions(before.floors[0])
  );
});
test('same-line room snapping resolves both axes without merging physical subjects', () => {
  const f = fixture();
  const c = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => f.record,
    writeRecord: () => false,
  });
  const room = c.getSnapshot().rooms[1];
  const points = room.vertices.map((p) => ({ ...p, x: p.x - 2.88 * 20 }));
  const snap = c.interaction.snapTranslation(points, {
    roomId: room.id,
    originalPoints: room.vertices,
  });
  assert.equal(snap[0].x, 0);
  assert.equal(snap[0].y, 64);
  assert.equal(c.getSnapshot().walls.length, 10);
  c.dispose();
});

for (const confirmed of [false, true])
  test(`canvas opening confirmation ${confirmed ? 'accepts one operation' : 'preserves the layout on cancel'}`, async () => {
    const f = fixture();
    let record = structuredClone(f.record),
      writes = 0,
      prompts = 0;
    const c = new BuildingPlanCanvasController({
      meta: f.meta,
      readRecord: () => record,
      writeRecord: (next) => {
        writes++;
        record = next;
      },
      confirmOpeningRemoval: (issue) => {
        prompts++;
        assert.equal(issue.openingIds.length, 1);
        return confirmed;
      },
    });
    const face = originalFaces(f.snapshot.floors[0].rooms[1])[3].id;
    const points = c
      .getSnapshot()
      .walls.find((w) => w.id === face)
      .points.map((p) => ({ ...p, x: 80 }));
    await c.updateWall(face, points);
    assert.equal(prompts, 1);
    assert.equal(writes, confirmed ? 1 : 0);
    const plan = readBuildingPlanRecord({ meta: f.meta, record });
    assert.equal(plan.floors[0].walls.flatMap((w) => w.doors).length, confirmed ? 0 : 1);
    c.dispose();
  });
test('a stale opening confirmation cannot accept into a disposed or changed host', async () => {
  const f = fixture();
  let release,
    record = structuredClone(f.record),
    writes = 0;
  const c = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: () => {
      writes++;
    },
    confirmOpeningRemoval: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const face = originalFaces(f.snapshot.floors[0].rooms[1])[3].id;
  const pending = c.updateWall(
    face,
    c
      .getSnapshot()
      .walls.find((w) => w.id === face)
      .points.map((p) => ({ ...p, x: 80 }))
  );
  assert.equal(c.isBusy(), true);
  c.dispose();
  release(true);
  await pending;
  assert.equal(writes, 0);
});
test('opening removal needs no removed observation cascade and Undo restores the opening', () => {
  const f = fixture();
  const before = f.session.getSnapshot();
  const left = originalFaces(before.floors[0].rooms[1])[3].id;
  const result = edit(f, left, -1);
  assert.equal(result.issues[0].code, 'opening_cut_requires_confirmation');
  assert.equal(result.issues[0].observationIds, undefined);
  assert.equal(
    edit(f, left, -1, { removeOpeningIds: result.issues[0].openingIds }).status,
    'applied'
  );
  f.session.undo();
  assert.deepEqual(f.session.getSnapshot(), before);
});

for (const up of [-0.2, -0.6, -0.8])
  test(`a connected corner handles partial, straight, and reversed return movement (${up})`, () => {
    const f = fixture(),
      right = originalFaces(f.snapshot.floors[0].rooms[0])[1].id;
    for (const [face, distance] of [
      [f.faceA, 0.6],
      [right, -0.4],
      [right, 0.2],
      [f.faceA, up],
    ]) {
      const result = edit(f, face, distance);
      assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    }
    coverage(f.session.getSnapshot());
    assert.deepEqual(validateBuildingPlanSnapshot(f.session.getSnapshot()), []);
    assert.equal(f.session.getSnapshot().floors[0].walls.flatMap((w) => w.doors).length, 1);
  });

for (const distance of [-0.6, -0.8])
  test(`an explicitly pinned adjoining wall still rejects a return (${distance})`, () => {
    const f = fixture(),
      right = originalFaces(f.snapshot.floors[0].rooms[0])[1].id;
    for (const [face, amount] of [
      [f.faceA, 0.6],
      [right, -0.4],
      [right, 0.2],
    ])
      assert.equal(edit(f, face, amount).status, 'applied');
    const before = f.session.getSnapshot();
    const result = edit(f, f.faceA, distance, { pinnedFaceIds: [right] });
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, 'pinned_wall_conflict');
    assert.deepEqual(f.session.getSnapshot(), before);
  });

test('a new contact with different answers asks which one the shared wall keeps', () => {
  const f = fixture(),
    roomId = f.snapshot.floors[0].rooms[1].id;
  assert.equal(
    f.session.apply({ type: 'move_room', floorId: f.floorId, roomId, delta: { x: 10, y: 0 } })
      .status,
    'applied'
  );
  // Apart, each room's wall on that side (W3, W5) gets its own material.
  const floor = f.session.getSnapshot().floors[0];
  const wall = (label) => floor.walls.find((entry) => entry.autoLabel === label).id;
  for (const [label, value] of [
    ['W3', 'Concrete'],
    ['W5', 'Brick'],
  ])
    assert.equal(
      f.session.apply({
        type: 'set_property',
        floorId: f.floorId,
        wallId: wall(label),
        property: 'material',
        value,
      }).status,
      'applied'
    );
  // Back in contact, the join keeps every answer or asks (derive identity): one question with
  // both rooms' values; asking changes nothing, the answer applies the edit.
  const before = f.session.getSnapshot();
  const operation = { type: 'move_room', floorId: f.floorId, roomId, delta: { x: -10, y: 0 } };
  const asked = f.session.apply(operation);
  assert.equal(asked.status, 'pending', JSON.stringify(asked.issues));
  assert.deepEqual(f.session.getSnapshot(), before);
  const { requestId, buttons } = asked.uiOperations[0].params;
  const concrete = buttons.find((button) => /Concrete/.test(button.label)).id;
  assert.equal(f.session.resolveUIRequest(requestId, { value: concrete }).status, 'applied');
  const shared = f.session
    .getSnapshot()
    .floors[0].walls.find((entry) => entry.sides.every((side) => side.roomId));
  assert.equal(shared.properties.material, 'Concrete');
});

test('confirmation cannot overwrite an answer changed while the prompt was open', async () => {
  const f = fixture();
  let record = structuredClone(f.record),
    release,
    writes = 0;
  const c = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: () => {
      writes++;
    },
    confirmOpeningRemoval: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const face = originalFaces(f.snapshot.floors[0].rooms[1])[3].id;
  const pending = c.updateWall(
    face,
    c
      .getSnapshot()
      .walls.find((w) => w.id === face)
      .points.map((p) => ({ ...p, x: 80 }))
  );
  record.values.unrelated_typed_answer = 'new answer';
  release(true);
  await pending;
  assert.equal(writes, 0);
  assert.equal(record.values.unrelated_typed_answer, 'new answer');
  c.dispose();
});
test('one precise confirmation can remove both affected openings and restore them together', () => {
  const f = fixture();
  const floor = f.session.getSnapshot().floors[0],
    wall = floor.walls.find((w) => w.doors.length);
  assert.equal(
    f.session.apply({
      type: 'create_opening',
      floorId: f.floorId,
      wallId: wall.id,
      kind: 'window',
      offset: 0.5,
      width: 0.9,
      height: 0.5,
      sillHeight: 2.3,
    }).status,
    'applied'
  );
  const before = f.session.getSnapshot(),
    left = originalFaces(before.floors[0].rooms[1])[3].id;
  const result = edit(f, left, -1);
  assert.equal(result.issues[0].openingIds.length, 2);
  assert.equal(
    edit(f, left, -1, { removeOpeningIds: result.issues[0].openingIds }).status,
    'applied'
  );
  assert.equal(
    f.session.getSnapshot().floors[0].walls.flatMap((w) => [...w.doors, ...w.windows]).length,
    0
  );
  f.session.undo();
  assert.deepEqual(f.session.getSnapshot(), before);
});

test('invalid opening resizing keeps ordinary width validation without suggesting its deletion', () => {
  const f = fixture(),
    floor = f.session.getSnapshot().floors[0],
    wall = floor.walls.find((w) => w.doors.length),
    before = f.session.getSnapshot();
  const result = f.session.apply({
    type: 'update_opening',
    floorId: f.floorId,
    wallId: wall.id,
    openingId: wall.doors[0].id,
    width: 20,
  });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'opening_outside_wall');
  assert.deepEqual(f.session.getSnapshot(), before);
});

test('an unrelated floor edit cannot offer removal for a pre-existing partial opening elsewhere', async () => {
  const f = fixture(),
    snapshot = f.session.getSnapshot();
  const { applyBuildingPlanOperation } = await import('../src/building-plan/operations.js');
  const { BUILDING_PLAN_PROPERTIES } = await import('../src/building-plan/model.js');
  let serial = 0;
  applyBuildingPlanOperation(
    snapshot,
    {
      type: 'resize_face',
      floorId: f.floorId,
      faceId: originalFaces(snapshot.floors[0].rooms[1])[3].id,
      distance: -1,
    },
    {
      createId: () => `legacy-${++serial}`,
      specifications: { ...BUILDING_PLAN_PROPERTIES, ...f.meta.properties },
    }
  );
  const session = createBuildingPlanSession({ snapshot, properties: f.meta.properties });
  const before = session.getSnapshot();
  const result = session.apply({ type: 'create_floor' });
  assert.equal(result.status, 'applied');
  assert.ok(!result.issues.some((issue) => issue.code === 'opening_cut_requires_confirmation'));
  assert.deepEqual(session.getSnapshot().floors[0], before.floors[0]);
});

test('child cancellation restores confirmed geometry/removal while keeping an earlier floor default', async () => {
  const f = fixture();
  const { createBuildingPlanEditor } = await import('../src/index.js');
  const editor = createBuildingPlanEditor({ meta: f.meta, record: f.record });
  const n = f.meta.repeatablesByNodeKey;
  const floor = [{ key: n.floors.preferredKey, index: 0 }],
    room = [...floor, { key: n.rooms.preferredKey, index: 1 }],
    wall = [...room, { key: n.walls.preferredKey, index: 3 }];
  editor.openRow({ path: floor, scopeId: 'floor' });
  editor.apply(
    { type: 'set_defaults', floorId: f.floorId, property: 'wall_height', value: 3.2 },
    { scopeId: 'floor' }
  );
  editor.openRow({ path: room, scopeId: 'room', parentScopeId: 'floor' });
  editor.openRow({ path: wall, scopeId: 'wall', parentScopeId: 'room' });
  const before = editor.getSnapshot();
  const operation = {
    type: 'resize_face',
    floorId: f.floorId,
    faceId: originalFaces(f.snapshot.floors[0].rooms[1])[3].id,
    distance: -1,
  };
  const conflict = editor.apply(operation, { scopeId: 'wall' });
  assert.equal(
    editor.apply(
      { ...operation, removeOpeningIds: conflict.issues[0].openingIds },
      { scopeId: 'wall' }
    ).status,
    'applied'
  );
  assert.equal(editor.cancelRow('wall').status, 'cancelled');
  assert.deepEqual(editor.getSnapshot(), before);
  assert.equal(editor.getSnapshot().floors[0].defaults.wall_height, 3.2);
});
test('confirmed removal cannot discard a separately open opening editor', async () => {
  const f = fixture();
  const { createBuildingPlanEditor } = await import('../src/index.js');
  const editor = createBuildingPlanEditor({ meta: f.meta, record: f.record });
  const n = f.meta.repeatablesByNodeKey;
  let path = [{ key: n.floors.preferredKey, index: 0 }];
  editor.openRow({ path, scopeId: 'floor' });
  for (const [key, index, scopeId, parentScopeId] of [
    [n.rooms.preferredKey, 0, 'room', 'floor'],
    [n.walls.preferredKey, 3, 'wall', 'room'], // the shared wall W3.1 (after the Bedroom's W3)
    [n.face_doors.preferredKey, 0, 'door', 'wall'],
  ]) {
    path = [...path, { key, index }];
    editor.openRow({ path, scopeId, parentScopeId });
  }
  const before = editor.getSnapshot(),
    operation = {
      type: 'resize_face',
      floorId: f.floorId,
      faceId: originalFaces(f.snapshot.floors[0].rooms[1])[3].id,
      distance: -1,
    };
  const issue = editor.apply(operation, { scopeId: 'floor' }).issues[0];
  const result = editor.apply(
    { ...operation, removeOpeningIds: issue.openingIds },
    { scopeId: 'floor' }
  );
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'opening_editor_active');
  assert.deepEqual(editor.getSnapshot(), before);
  const proposal = editor.preview(
    { ...operation, removeOpeningIds: issue.openingIds },
    { scopeId: 'floor' }
  );
  assert.equal(proposal.status, 'ready');
  assert.equal(editor.commit(proposal).issues[0].code, 'opening_editor_active');
  assert.deepEqual(editor.getSnapshot(), before);
  editor.cancelRow('door');
  assert.equal(
    editor.apply({ ...operation, removeOpeningIds: issue.openingIds }, { scopeId: 'floor' }).status,
    'applied'
  );
});

for (const up of [-0.2, -0.6, -0.8])
  test(`local physical pieces reconcile automatic contacts during return movement (${up})`, () => {
    const f = fixture();
    // Today's shared-wall drag (F5).
    f.session.setEditingPolicy({ preserveWallGrouping: true, sharedWallDrag: 'move_wall' });
    const right = originalFaces(f.snapshot.floors[0].rooms[0])[1].id;
    for (const [face, distance] of [
      [f.faceA, 0.6],
      [right, -0.4],
      [right, 0.2],
      [f.faceA, up],
      [f.faceA, 0.1],
    ]) {
      const r = edit(f, face, distance);
      assert.equal(r.status, 'applied', JSON.stringify(r.issues));
      const plan = f.session.getSnapshot();
      coverage(plan);
      const doors = plan.floors[0].walls.flatMap((wall) => wall.doors);
      assert.equal(doors.length, 1);
      assert.equal(doors[0].id, f.snapshot.floors[0].walls.flatMap((wall) => wall.doors)[0].id);
      assert.equal(doors[0].width, 0.9);
      const original = originalFaces(f.snapshot.floors[0].rooms[0])[2].bindings[0].segmentId;
      assert.ok(
        plan.floors[0].walls.some((wall) =>
          wall.segments.some((segment) => segment.id === original)
        ),
        'Straight normalization keeps the surviving original segment identity'
      );
      assert.deepEqual(validateBuildingPlanSnapshot(plan), []);
      for (const room of plan.floors[0].rooms)
        for (const edge of room.edges) {
          const intervals = room.faces
            .flatMap((face) =>
              face.bindings
                .filter((binding) => binding.edgeId === edge.id)
                .map((binding) => binding.roomInterval)
            )
            .sort((a, b) => a[0] - b[0]);
          for (let i = 1; i < intervals.length; i++)
            assert.ok(
              intervals[i][0] >= intervals[i - 1][1] - 1e-6,
              'Automatic segment joins must not duplicate facing coverage'
            );
        }
    }
    const after = f.session.getSnapshot();
    f.session.undo();
    f.session.redo();
    assert.deepEqual(f.session.getSnapshot(), after);
  });

test('captured boundaries cannot bind the wrong side of a physical wall', () => {
  const f = fixture(),
    plan = f.session.getSnapshot(),
    room = plan.floors[0].rooms[0],
    face = originalFaces(room)[0];
  const wall = plan.floors[0].walls.find((w) => w.id === face.wallId);
  wall.segments[0].start.y += 0.2;
  wall.segments[0].end.y += 0.2;
  face.bindings[0].side = -1;
  assert.ok(
    validateBuildingPlanSnapshot(plan).some((issue) => issue.code === 'invalid_binding_side')
  );
});
