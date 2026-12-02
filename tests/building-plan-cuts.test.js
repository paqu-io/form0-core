import { originalVertices, originalFaces } from './helpers/building-plan-v2.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanSession,
  createBuildingPlanEditor,
  buildingPlanCanvasSnapshot,
  BuildingPlanCanvasController,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

function fixture() {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `cut-test-${++serial}`,
  });
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  return { ...f, session, apply };
}

test('an editing cut divides physical ownership and copies accepted surface answers', () => {
  const f = fixture();
  f.apply({ type: 'set_property', faceId: f.faceA, property: 'finish', value: 'painted' });
  f.apply({ type: 'set_property', faceId: f.faceB, property: 'finish', value: 'paper' });
  const before = f.session.getSnapshot().floors[0];
  const result = f.apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 });
  const after = f.session.getSnapshot().floors[0];
  assert.equal(after.walls.length, before.walls.length + 1);
  assert.ok(after.walls.every((wall) => wall.segments.length === 1));
  assert.deepEqual(
    after.walls.flatMap((wall) => wall.doors),
    before.walls.flatMap((wall) => wall.doors)
  );
  assert.deepEqual(after.observations, before.observations);
  for (const room of after.rooms) {
    assert.equal(room.faces.length, 6);
    const cut = room.vertices.find((point) => point.editingCutId === result.created.id);
    assert.ok(cut);
    assert.equal(cut.x, 3.5);
    assert.equal(cut.y, room.id === after.rooms[0].id ? 3 : 3.2);
    // The shared face and its Split piece (W7: each room's remainder is a wall of its own).
    assert.equal(
      room.faces.filter(
        (face) =>
          face.id === (room.id === after.rooms[0].id ? f.faceA : f.faceB) ||
          face.lineage?.editingOriginFaceId === (room.id === after.rooms[0].id ? f.faceA : f.faceB)
      ).length,
      2
    );
    assert.ok(
      room.faces
        .filter(
          (face) => after.walls.find((wall) => wall.id === face.wallId)?.exposure === 'interior'
        )
        .every(
          (face) => face.overrides.finish === (room.id === after.rooms[0].id ? 'painted' : 'paper')
        )
    );
  }
  const record = writeBuildingPlanRecord({ meta: f.meta, plan: f.session.getSnapshot() });
  const restored = readBuildingPlanRecord({ meta: f.meta, record });
  assert.deepEqual(
    restored.floors[0].rooms.map((room) => room.vertices),
    after.rooms.map((room) => room.vertices)
  );
  assert.deepEqual(
    restored.floors[0].rooms.map((room) => room.faces.map((face) => face.overrides.finish)),
    after.rooms.map((room) => room.faces.map((face) => face.overrides.finish))
  );
  assert.deepEqual(f.session.validate(), []);
});

test(
  'moving a split portion creates an orthogonal local jog and keeps the explicit cut after realignment',
  { todo: 'G9 (switch triage): with move_wall, M7 refuses dragging a pushed Split portion back' },
  () => {
    const f = fixture();
    const cut = f.apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }).created.id;
    f.apply({ type: 'resize_face', faceId: f.faceA, distance: 0.6 });
    const moved = f.session.getSnapshot().floors[0];
    for (const room of moved.rooms)
      for (const edge of room.edges) {
        const a = room.vertices.find((v) => v.id === edge.startId);
        const b = room.vertices.find((v) => v.id === edge.endId);
        assert.ok(
          a.x === b.x || a.y === b.y,
          'A local edit must leave straight orthogonal boundaries.'
        );
      }
    const room = moved.rooms[0];
    assert.ok(room.vertices.some((v) => v.x === 0 && v.y === 3));
    const movingEdge = room.edges.find((edge) =>
      [edge.startId, edge.endId].every((id) => room.vertices.find((v) => v.id === id).y === 3.6)
    );
    const movingFace = room.faces.find((face) => face.edgeIds.includes(movingEdge.id));
    f.apply({ type: 'resize_face', faceId: movingFace.id, distance: -0.6 });
    for (const restored of f.session.getSnapshot().floors[0].rooms) {
      assert.ok(restored.vertices.some((v) => v.editingCutId === cut));
      assert.equal(originalVertices(restored).length, 5);
    }
    f.apply({ type: 'rejoin_cut', cutId: cut });
    assert.ok(f.session.getSnapshot().floors[0].rooms.every((room) => room.faces.length === 5));
  }
);

test(
  'Rejoin removes a compatible shared cut atomically and Undo restores its rows and identity',
  {
    todo: 'G2 (switch triage): walls some derived edits create lack the empty providerOverrides/repeatable the reader adds (round trip)',
  },
  () => {
    const f = fixture();
    const cutId = f.apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }).created.id;
    const split = f.session.getSnapshot();
    f.apply({ type: 'rejoin_cut', cutId });
    const joined = f.session.getSnapshot();
    for (const room of joined.floors[0].rooms) {
      assert.equal(room.vertices.length, 5);
      assert.equal(room.faces.length, 5);
    }
    assert.deepEqual(
      joined.floors[0].walls.map(({ lineage, ...wall }) => wall),
      f.snapshot.floors[0].walls.map(({ lineage, ...wall }) => wall)
    );
    assert.deepEqual(joined.floors[0].observations, f.snapshot.floors[0].observations);
    assert.equal(f.session.undo().status, 'undone');
    assert.deepEqual(f.session.getSnapshot(), split);
    assert.equal(f.session.redo().status, 'redone');
    assert.deepEqual(f.session.getSnapshot(), joined);
  }
);

test('Rejoin rejects a jog; one side answer against none is kept on the rejoined wall', () => {
  const f = fixture();
  const cutId = f.apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }).created.id;
  const cut = f.session.getSnapshot();
  f.apply({ type: 'resize_face', faceId: f.faceA, distance: 0.6 });
  const bent = f.session.getSnapshot();
  let rejected = f.session.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId });
  assert.equal(rejected.issues[0].code, 'cut_not_aligned');
  assert.deepEqual(f.session.getSnapshot(), bent);
  f.session.undo();
  assert.deepEqual(f.session.getSnapshot(), cut);
  const other = cut.floors[0].rooms[0].faces.find(
    (face) => face.lineage?.editingOriginFaceId === f.faceA && face.id !== f.faceA
  );
  f.apply({
    type: 'set_values',
    faceId: other.id,
    scope: 'wall_face',
    values: { finish: 'painted' },
  });
  // One own value against none is kept without a question (2026-11-16); two different values
  // would be asked about (derived-cut-commands).
  const joined = f.session.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId });
  assert.equal(joined.status, 'applied', JSON.stringify(joined.issues));
  const floor = f.session.getSnapshot().floors[0];
  assert.ok(floor.rooms.every((room) => !room.vertices.some((v) => v.editingCutId === cutId)));
  const wall = floor.walls.find((entry) => entry.id === f.wallId);
  const side = wall.sides.find((entry) => entry.roomId === floor.rooms[0].id);
  assert.equal(side.values.finish, 'painted');
});

test('Rejoin targets only the chosen cut and preserves a second explicit division', () => {
  const f = fixture();
  const faceId = originalFaces(f.snapshot.floors[0].rooms[0])[0].id;
  const first = f.apply({ type: 'split_face', faceId, offset: 2 }).created.id;
  const room = f.session.getSnapshot().floors[0].rooms[0];
  const secondFace = room.faces.find(
    (face) => face.id !== faceId && face.lineage?.editingOriginFaceId === faceId
  );
  const second = f.apply({ type: 'split_face', faceId: secondFace.id, offset: 1 }).created.id;
  f.apply({ type: 'rejoin_cut', cutId: first });
  const joined = f.session.getSnapshot().floors[0].rooms[0];
  assert.equal(joined.vertices.length, 6);
  assert.ok(!joined.vertices.some((point) => point.editingCutId === first));
  assert.ok(joined.vertices.some((point) => point.editingCutId === second && point.x === 3));
});

test('cuts through openings and at endpoints are rejected atomically; an opening edge is allowed', () => {
  const f = fixture();
  const before = f.session.getSnapshot();
  for (const [offset, code] of [
    [1, 'opening_crosses_cut'],
    [0, 'invalid_cut'],
    [5, 'invalid_cut'],
    [NaN, 'invalid_cut'],
  ]) {
    const rejected = f.session.apply({
      type: 'split_face',
      floorId: f.floorId,
      faceId: f.faceA,
      offset,
    });
    assert.equal(rejected.issues[0].code, code);
    assert.deepEqual(f.session.getSnapshot(), before);
  }
  f.apply({ type: 'split_face', faceId: f.faceA, offset: 0.5 });
  assert.equal(f.session.getSnapshot().floors[0].walls.length, before.floors[0].walls.length + 1);
  assert.deepEqual(
    f.session
      .getSnapshot()
      .floors[0].walls.flatMap((wall) => wall.doors)
      .map(({ segmentId, offset, values, ...opening }) => opening),
    before.floors[0].walls
      .flatMap((wall) => wall.doors)
      .map(({ segmentId, offset, values, ...opening }) => opening)
  );
});

test('an internal straight partition supports editing cuts and Rejoin without duplicating construction', () => {
  const f = fixture();
  const wallId = f.apply({
    type: 'create_wall',
    roomId: f.snapshot.floors[0].rooms[0].id,
    vertices: [
      { x: 1, y: 1 },
      { x: 4, y: 1 },
    ],
  }).created.id;
  const before = f.session.getSnapshot().floors[0];
  const faceId = before.rooms[0].faces.find((face) => face.wallId === wallId).id;
  const cutId = f.apply({ type: 'split_face', faceId, offset: 1 }).created.id;
  const divided = f.session.getSnapshot().floors[0];
  assert.equal(divided.walls.length, before.walls.length + 1);
  assert.equal(divided.rooms[0].faces.length, before.rooms[0].faces.length + 1);
  f.apply({ type: 'rejoin_cut', cutId });
  assert.equal(
    f.session.getSnapshot().floors[0].rooms[0].faces.length,
    before.rooms[0].faces.length
  );
  assert.deepEqual(f.session.validate(), []);
});

test(
  'detaching a room gives its copied cuts independent identities and Rejoin leaves the stationary cuts intact',
  { todo: 'G10 (switch triage): after a room moves away both rooms keep one cut id' },
  () => {
    const f = fixture();
    const cutId = f.apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }).created.id;
    f.apply({
      type: 'move_room',
      roomId: f.snapshot.floors[0].rooms[0].id,
      delta: { x: -10, y: 0 },
    });
    const floor = f.session.getSnapshot().floors[0];
    const copied = floor.rooms[0].vertices.find((v) => v.editingCutId).editingCutId;
    assert.notEqual(copied, cutId);
    f.apply({ type: 'rejoin_cut', cutId: copied });
    assert.equal(originalVertices(f.session.getSnapshot().floors[0].rooms[0]).length, 4);
    assert.ok(
      f.session.getSnapshot().floors[0].rooms[1].vertices.some((v) => v.editingCutId === cutId)
    );
  }
);

test('canvas split placement projects magnetic nodes, supports precise bypass, and commits once without navigation', async () => {
  const f = fixture();
  let record = f.record,
    writes = 0,
    focuses = 0,
    locked = false;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      writes++;
    },
    focusRow: () => focuses++,
    readOnly: () => locked,
  });
  const roomId = f.snapshot.floors[0].rooms[0].id;
  const faceId = originalFaces(f.snapshot.floors[0].rooms[0])[0].id;
  const snapped = controller.getCutPlacement({ x: 58, y: 0 }, { roomId, wallId: faceId });
  assert.deepEqual(snapped.point, { x: 60, y: 0 });
  assert.equal(snapped.offset, 3);
  assert.equal(snapped.snapped, true);
  assert.equal(
    controller.getCutPlacement({ x: 58, y: 0 }, { roomId, wallId: faceId, bypass: true }).offset,
    2.9
  );
  assert.equal(writes, 0);
  await controller.splitWall(faceId, { offset: 3 });
  assert.equal(writes, 1);
  const cut = controller.getJoinPlacement({ x: 60, y: 0 }, { roomId });
  assert.ok(cut);
  await controller.rejoinCut(cut.id);
  assert.equal(writes, 2);
  assert.equal(focuses, 0);
  locked = true;
  assert.equal(await controller.splitWall(faceId, { offset: 2 }), null);
  assert.equal(writes, 2);
  controller.dispose();
});

test('a child Cancel restores shared cuts without losing earlier floor defaults', () => {
  const f = fixture();
  f.session.beginScope({ id: 'floor' });
  assert.equal(
    f.session.apply(
      { type: 'set_defaults', floorId: f.floorId, property: 'wall_height', value: 3.4 },
      { scopeId: 'floor' }
    ).status,
    'applied'
  );
  const before = f.session.getSnapshot();
  assert.equal(before.floors[0].defaults.wall_height, 3.4);
  f.session.beginScope({ id: 'child', parentScopeId: 'floor' });
  const split = f.session.apply(
    { type: 'split_face', floorId: f.floorId, faceId: f.faceA, offset: 1.5 },
    { scopeId: 'child' }
  );
  assert.equal(split.status, 'applied');
  assert.equal(f.session.cancelScope('child').status, 'cancelled');
  assert.deepEqual(f.session.getSnapshot(), before);
});

test('removed observation operations are rejected without affecting ordinary rows or geometry', () => {
  const f = fixture();
  const before = f.session.getSnapshot();
  for (const type of ['add_observation', 'update_observation', 'remove_observation']) {
    const result = f.session.apply({
      type,
      floorId: f.floorId,
      subject: { type: 'wall', id: f.wallId },
    });
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, 'unknown_operation');
    assert.deepEqual(f.session.getSnapshot(), before);
  }
});

test('the existing Thickness field edits only a split unshared span and child Cancel restores it', () => {
  const f = fixture();
  f.apply({ type: 'split_face', faceId: f.faceB, offset: 1.5 });
  const nodes = f.meta.repeatablesByNodeKey;
  const before = f.session.getSnapshot();
  // Room 2's unshared span on that side: its own wall W5 (W7), beside the Split shared wall.
  const face = before.floors[0].rooms[1].faces.find(
    (face) => before.floors[0].walls.find((wall) => wall.id === face.wallId)?.autoLabel === 'W5'
  );
  const record = writeBuildingPlanRecord({ meta: f.meta, plan: before });
  const editor = createBuildingPlanEditor({ meta: f.meta, record });
  const baseline = editor.getSnapshot();
  const faces =
    record.repeatable[nodes.floors.preferredKey][0].repeatable[nodes.rooms.preferredKey][1]
      .repeatable[nodes.walls.preferredKey];
  const modelField = nodes.walls.fields.find((field) => field.binding?.role === 'storage').dataName;
  const thicknessField = nodes.walls.fieldsByOriginalDataName.wall_thickness.dataName;
  const path = [
    { key: nodes.floors.preferredKey, index: 0 },
    { key: nodes.rooms.preferredKey, index: 1 },
    {
      key: nodes.walls.preferredKey,
      index: faces.findIndex((row) => JSON.parse(row.values[modelField]).id === face.id),
    },
  ];
  const opened = editor.openRow({ path, scopeId: 'local-thickness' });
  const edited = structuredClone(opened.row);
  edited.values[thicknessField] = 0.4;
  const changed = editor.updateRow('local-thickness', edited);
  assert.equal(changed.status, 'applied', JSON.stringify(changed.issues));
  const after = editor.getSnapshot();
  const physical = after.floors[0].walls.find((wall) => wall.id === f.wallId);
  assert.ok(after.floors[0].walls.every((wall) => wall.segments.length === 1));
  assert.equal(physical.properties.wall_thickness, 0.2);
  assert.deepEqual(
    after.floors[0].rooms.map((room) => room.vertices),
    before.floors[0].rooms.map((room) => room.vertices)
  );
  assert.deepEqual(after.floors[0].observations, before.floors[0].observations);
  const valueFor = (id) => {
    const output = editor.getRecord();
    for (const room of output.repeatable[nodes.floors.preferredKey][0].repeatable[
      nodes.rooms.preferredKey
    ])
      for (const row of room.repeatable[nodes.walls.preferredKey])
        if (JSON.parse(row.values[modelField]).id === id) return row.values[thicknessField];
  };
  assert.equal(valueFor(face.id), 0.4);
  assert.equal(valueFor(f.faceA), 0.2);
  assert.equal(valueFor(f.faceB), 0.2);
  const state = editor.fieldState(path, thicknessField);
  assert.equal(state.source.scope, 'physical_wall');
  assert.equal(state.source.mode, 'override');
  assert.deepEqual(readBuildingPlanRecord({ meta: f.meta, record: editor.getRecord() }), after);
  assert.equal(editor.cancelRow('local-thickness').status, 'cancelled');
  assert.deepEqual(editor.getSnapshot(), baseline);
});

test(
  'shared portion thickness anchors the active face, updates both room sides and resets without a micro-jog',
  {
    todo: 'G12 (switch triage): resetting a thicker Split piece refuses: its notch step holds copied answers',
  },
  () => {
    const f = fixture();
    const cutId = f.apply({ type: 'split_face', faceId: f.faceB, offset: 1.5 }).created.id;
    const before = f.session.getSnapshot();
    f.apply({
      type: 'set_property',
      faceId: f.faceB,
      activeRoomId: before.floors[0].rooms[1].id,
      property: 'wall_thickness',
      value: 0.4,
    });
    const after = f.session.getSnapshot();
    const floor = after.floors[0];
    assert.ok(floor.walls.every((wall) => wall.segments.length === 1));
    assert.deepEqual(floor.rooms[1].vertices, before.floors[0].rooms[1].vertices);
    assert.ok(floor.rooms[0].vertices.some((vertex) => vertex.x === 3 && vertex.y === 2.8));
    assert.ok(floor.rooms[0].vertices.some((vertex) => vertex.x === 4.5 && vertex.y === 2.8));
    const selected = floor.rooms[1].faces.find((face) => face.id === f.faceB);
    const counterpart = floor.rooms[0].faces.find((face) => face.wallId === selected.wallId);
    const wall = floor.walls.find((wall) => wall.id === selected.wallId);
    assert.equal(wall.properties.wall_thickness, 0.4);
    // The retained piece keeps the shared wall's id (W7); the Split's other piece stays 0.2.
    const other = floor.walls.find(
      (entry) => entry.id !== wall.id && entry.sides.every((side) => side.roomId)
    );
    assert.equal(other.properties.wall_thickness, 0.2);
    assert.deepEqual(
      floor.walls
        .flatMap((wall) => wall.doors)
        .map(({ id, width, height }) => ({ id, width, height })),
      before.floors[0].walls
        .flatMap((wall) => wall.doors)
        .map(({ id, width, height }) => ({ id, width, height }))
    );
    assert.deepEqual(floor.observations, before.floors[0].observations);
    const projection = buildingPlanCanvasSnapshot({
      meta: f.meta,
      record: writeBuildingPlanRecord({ meta: f.meta, plan: after }),
      plan: after,
      gridSize: 20,
    });
    assert.equal(projection.walls.find((face) => face.id === counterpart.id).thickness, 0.4);
    assert.equal(projection.walls.find((face) => face.id === f.faceB).thickness, 0.4);
    const incompatible = f.session.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId });
    assert.equal(incompatible.status, 'conflict');
    assert.deepEqual(f.session.getSnapshot(), after);
    f.session.undo();
    assert.deepEqual(f.session.getSnapshot(), before);
    f.session.redo();
    assert.deepEqual(f.session.getSnapshot(), after);
    f.apply({
      type: 'set_property',
      faceId: f.faceB,
      activeRoomId: floor.rooms[1].id,
      property: 'wall_thickness',
      reset: true,
    });
    for (let i = 0; i < 2; i++)
      assert.deepEqual(
        f.session.getSnapshot().floors[0].rooms[i].vertices.map(({ x, y }) => [x, y]),
        before.floors[0].rooms[i].vertices.map(({ x, y }) => [x, y])
      );
    f.apply({ type: 'rejoin_cut', cutId });
  }
);

test('portion overrides keep live defaults, explicit unknown and readonly intent through round trips', () => {
  const f = fixture();
  f.apply({ type: 'split_face', faceId: f.faceB, offset: 1.5 });
  const face = f.session
    .getSnapshot()
    .floors[0].rooms[1].faces.find(
      (face) => face.lineage?.editingOriginFaceId === f.faceB && face.id !== f.faceB
    );
  f.apply({ type: 'set_property', faceId: face.id, property: 'wall_thickness', value: 0.4 });
  f.apply({
    type: 'batch',
    operations: ['interior', 'exterior'].map((exposure) => ({
      type: 'set_provider',
      floorId: f.floorId,
      nodeKey: 'floors',
      fieldName: `floor_${exposure}_wall_thickness`,
      property: 'wall_thickness',
      value: 0.3,
    })),
  });
  assert.ok(f.session.getSnapshot().floors[0].walls.every((wall) => wall.segments.length === 1));
  const view = () =>
    buildingPlanCanvasSnapshot({
      meta: f.meta,
      gridSize: 20,
      record: writeBuildingPlanRecord({ meta: f.meta, plan: f.session.getSnapshot() }),
      plan: f.session.getSnapshot(),
    });
  assert.equal(view().walls.find((wall) => wall.id === f.faceB).thickness, 0.3);
  assert.equal(view().walls.find((wall) => wall.id === face.id).thickness, 0.4);
  f.apply({ type: 'set_property', faceId: face.id, property: 'wall_thickness', value: null });
  assert.equal(view().walls.find((wall) => wall.id === face.id).thickness, null);
  const before = f.session.getSnapshot();
  const restored = readBuildingPlanRecord({
    meta: f.meta,
    record: writeBuildingPlanRecord({ meta: f.meta, plan: before }),
  });
  assert.ok(
    restored.floors[0].walls.some(
      (wall) =>
        Object.hasOwn(wall.overrides || {}, 'wall_thickness') &&
        wall.overrides.wall_thickness === null
    )
  );
  const invalid = f.session.apply({
    type: 'set_property',
    floorId: f.floorId,
    faceId: face.id,
    property: 'wall_thickness',
    value: -1,
  });
  assert.equal(invalid.status, 'conflict');
  assert.deepEqual(f.session.getSnapshot(), before);
  const locked = createBuildingPlanSession({
    snapshot: before,
    properties: f.meta.properties,
    readOnly: true,
  });
  assert.equal(
    locked.apply({
      type: 'set_property',
      floorId: f.floorId,
      faceId: face.id,
      property: 'wall_thickness',
      value: 0.5,
    }).status,
    'blocked'
  );
  f.apply({ type: 'set_property', faceId: face.id, property: 'wall_thickness', reset: true });
  assert.equal(view().walls.find((wall) => wall.id === face.id).thickness, 0.3);
});

test('a portion-property batch infers the selected room anchor without touching another floor', () => {
  const f = fixture();
  f.apply({ type: 'split_face', faceId: f.faceB, offset: 1.5 });
  f.apply({ type: 'create_floor', defaults: { wall_thickness: 0.25 } });
  const before = f.session.getSnapshot();
  f.apply({
    type: 'batch',
    operations: [
      {
        type: 'set_property',
        floorId: f.floorId,
        faceId: f.faceB,
        property: 'wall_thickness',
        value: 0.4,
      },
    ],
  });
  assert.deepEqual(
    f.session.getSnapshot().floors[0].rooms[1].vertices,
    before.floors[0].rooms[1].vertices
  );
  assert.deepEqual(f.session.getSnapshot().floors[1], before.floors[1]);
});

test('Rejoin checks the selected portions rather than an unrelated thickness profile elsewhere', () => {
  const f = fixture();
  const source = originalFaces(f.snapshot.floors[0].rooms[0])[0];
  const first = f.apply({ type: 'split_face', faceId: source.id, offset: 2 }).created.id;
  const secondFace = f.session
    .getSnapshot()
    .floors[0].rooms[0].faces.find(
      (face) => face.lineage?.editingOriginFaceId === source.id && face.id !== source.id
    );
  const second = f.apply({ type: 'split_face', faceId: secondFace.id, offset: 1 }).created.id;
  const thirdFace = f.session
    .getSnapshot()
    .floors[0].rooms[0].faces.filter(
      (face) => face.id === source.id || face.lineage?.editingOriginFaceId === source.id
    )
    .at(-1);
  f.apply({ type: 'set_property', faceId: thirdFace.id, property: 'wall_thickness', value: 0.4 });
  f.apply({ type: 'rejoin_cut', cutId: first });
  assert.equal(f.session.getSnapshot().floors[0].rooms[0].faces.length, 6);
  assert.ok(
    f.session
      .getSnapshot()
      .floors[0].rooms[0].vertices.some((vertex) => vertex.editingCutId === second)
  );
  const unchanged = f.session.getSnapshot();
  assert.equal(
    f.session.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId: second }).status,
    'conflict'
  );
  assert.deepEqual(f.session.getSnapshot(), unchanged);
});

test('partition Rejoin retains incompatible local thickness and its explicit cut', () => {
  const f = fixture();
  const wallId = f.apply({
    type: 'create_wall',
    roomId: f.snapshot.floors[0].rooms[0].id,
    vertices: [
      { x: 1, y: 1 },
      { x: 4, y: 1 },
    ],
  }).created.id;
  const face = f.session
    .getSnapshot()
    .floors[0].rooms[0].faces.find((face) => face.wallId === wallId);
  const cutId = f.apply({ type: 'split_face', faceId: face.id, offset: 1.5 }).created.id;
  f.apply({ type: 'set_property', faceId: face.id, property: 'wall_thickness', value: 0.4 });
  const before = f.session.getSnapshot();
  const rejected = f.session.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId });
  // Still refused: the thicker piece's face is no longer in line, which Rejoin checks first.
  assert.equal(rejected.status, 'conflict');
  assert.equal(rejected.issues[0].code, 'cut_not_aligned');
  assert.deepEqual(f.session.getSnapshot(), before);
});

test(
  'thickness profiles do not own rows or retire another open split-piece editor',
  {
    todo: 'G12 (switch triage): resetting a thicker Split piece refuses: its notch step holds copied answers',
  },
  () => {
    const f = fixture();
    f.apply({ type: 'split_face', faceId: f.faceB, offset: 1.5 });
    f.apply({
      type: 'set_property',
      faceId: f.faceB,
      property: 'wall_thickness',
      value: 0.4,
      activeRoomId: f.session.getSnapshot().floors[0].rooms[1].id,
    });
    const editor = createBuildingPlanEditor({
      meta: f.meta,
      record: writeBuildingPlanRecord({ meta: f.meta, plan: f.session.getSnapshot() }),
    });
    const nodes = f.meta.repeatablesByNodeKey;
    const model = nodes.walls.fields.find((field) => field.binding?.role === 'storage').dataName;
    const rows =
      editor.getRecord().repeatable[nodes.floors.preferredKey][0].repeatable[
        nodes.rooms.preferredKey
      ];
    const path = (room, id) => [
      { key: nodes.floors.preferredKey, index: 0 },
      { key: nodes.rooms.preferredKey, index: room },
      {
        key: nodes.walls.preferredKey,
        index: rows[room].repeatable[nodes.walls.preferredKey].findIndex(
          (row) => JSON.parse(row.values[model]).id === id
        ),
      },
    ];
    const shared = editor.openRow({ path: path(1, f.faceB), scopeId: 'shared' });
    const floor = editor.getSnapshot().floors[0];
    assert.ok(floor.walls.every((wall) => !wall.segments[0].junction));
    const selected = floor.rooms[1].faces.find((face) => face.id === f.faceB);
    const sibling = floor.rooms[0].faces.find(
      (face) =>
        face.wallId !== selected.wallId &&
        floor.walls.find((wall) => wall.id === face.wallId).sides.every((side) => side.roomId)
    );
    assert.ok(sibling);
    editor.openRow({ path: path(0, sibling.id), scopeId: 'sibling' });
    assert.equal(
      editor.updateRow('shared', shared.row, { resetProperties: ['wall_thickness'] }).status,
      'applied'
    );
    assert.ok(editor.hasEditor('sibling'));
    assert.ok(editor.getSnapshot().floors[0].walls.some((wall) => wall.id === sibling.wallId));
    assert.equal(editor.getSnapshot().floors[0].walls.length, floor.walls.length);
  }
);

test('live thickness changes preserve explicit cuts and readonly sessions refuse both commands', () => {
  const f = fixture();
  const cutId = f.apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }).created.id;
  f.apply({
    type: 'set_property',
    wallId: f.wallId,
    activeRoomId: f.snapshot.floors[0].rooms[0].id,
    property: 'wall_thickness',
    value: 0.3,
  });
  assert.ok(
    f.session
      .getSnapshot()
      .floors[0].rooms.every((room) => room.vertices.some((v) => v.editingCutId === cutId))
  );
  const locked = createBuildingPlanSession({
    snapshot: f.session.getSnapshot(),
    properties: f.meta.properties,
    readOnly: true,
  });
  for (const operation of [
    { type: 'split_face', faceId: f.faceA, offset: 1 },
    { type: 'rejoin_cut', cutId },
  ])
    assert.equal(locked.apply({ floorId: f.floorId, ...operation }).status, 'blocked');
});

test('malformed persisted cut identities are rejected in boundary and partition vertices', () => {
  const f = fixture();
  f.apply({
    type: 'create_wall',
    roomId: f.snapshot.floors[0].rooms[0].id,
    vertices: [
      { x: 1, y: 1 },
      { x: 4, y: 1 },
    ],
  });
  for (const partition of [false, true]) {
    const invalid = f.session.getSnapshot();
    const room = invalid.floors[0].rooms[0];
    const point = partition
      ? room.faces.find((face) => face.freePath).freePath[0]
      : originalVertices(room)[0];
    point.editingCutId = 42;
    assert.throws(
      () => createBuildingPlanSession({ snapshot: invalid, properties: f.meta.properties }),
      /editing cut/i
    );
  }
});

test('an editing cut can revisit a previously joined straight wall position', () => {
  const f = fixture();
  const first = originalFaces(f.snapshot.floors[0].rooms[0])[0];
  const wallId = first.wallId;
  const initialSplit = f.apply({ type: 'split_face', faceId: first.id, offset: 2 });
  f.apply({ type: 'rejoin_cut', cutId: initialSplit.created.id });
  f.apply({
    type: 'resize_face',
    faceId: originalFaces(f.snapshot.floors[0].rooms[0])[3].id,
    distance: 0.1,
  });
  const cutFace = f.session
    .getSnapshot()
    .floors[0].rooms[0].faces.find((face) => face.wallId === wallId);
  const result = f.apply({ type: 'split_face', faceId: cutFace.id, offset: 2.1 });
  assert.ok(
    f.session
      .getSnapshot()
      .floors[0].rooms[0].vertices.some((v) => v.editingCutId === result.created.id && v.x === 2)
  );
});

test('a wall editor opened by position retains its subject when Split inserts an earlier wall row', () => {
  const f = fixture();
  const editor = createBuildingPlanEditor({ meta: f.meta, record: f.record });
  const nodes = f.meta.repeatablesByNodeKey;
  const path = [
    { key: nodes.floors.preferredKey, index: 0 },
    { key: nodes.rooms.preferredKey, index: 0 },
    {
      key: nodes.walls.preferredKey,
      index: f.snapshot.floors[0].rooms[0].faces.findIndex(
        (face) => face.id === originalFaces(f.snapshot.floors[0].rooms[0])[3].id
      ),
    },
  ];
  const opened = editor.openRow({ path, scopeId: 'west' });
  assert.equal(opened.status, 'opened');
  const westId = originalFaces(f.snapshot.floors[0].rooms[0])[3].id;
  assert.equal(
    editor.apply({ type: 'split_face', floorId: f.floorId, faceId: f.faceA, offset: 1.5 }).status,
    'applied'
  );
  const edited = structuredClone(opened.row);
  edited.values[nodes.walls.fieldsByOriginalDataName.finish.dataName] = 'kept';
  const result = editor.updateRow('west', edited);
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.equal(
    editor.getSnapshot().floors[0].rooms[0].faces.find((face) => face.id === westId).overrides
      .finish,
    'kept'
  );
  assert.equal(editor.cancelRow('west').status, 'cancelled');
  assert.equal(
    editor.getSnapshot().floors[0].rooms[0].faces.find((face) => face.id === westId).overrides
      .finish,
    undefined
  );
  assert.ok(editor.getSnapshot().floors[0].rooms.every((room) => room.faces.length === 6));
});

test('Rejoin cannot retire a wall row with an open editor, and succeeds after that editor closes', () => {
  const f = fixture();
  const editor = createBuildingPlanEditor({ meta: f.meta, record: f.record });
  const split = editor.apply({
    type: 'split_face',
    floorId: f.floorId,
    faceId: f.faceA,
    offset: 1.5,
  });
  const cutId = split.created.id;
  const nodes = f.meta.repeatablesByNodeKey;
  // The Split's new piece: its row in the Bedroom's Walls, by the row's model.
  const piece = editor
    .getSnapshot()
    .floors[0].rooms[0].faces.find(
      (face) => face.lineage?.editingOriginFaceId === f.faceA && face.id !== f.faceA
    );
  const model = nodes.walls.fields.find((field) => field.binding?.role === 'storage').dataName;
  const rows =
    editor.getRecord().repeatable[nodes.floors.preferredKey][0].repeatable[
      nodes.rooms.preferredKey
    ][0].repeatable[nodes.walls.preferredKey];
  const path = [
    { key: nodes.floors.preferredKey, index: 0 },
    { key: nodes.rooms.preferredKey, index: 0 },
    {
      key: nodes.walls.preferredKey,
      index: rows.findIndex((row) => JSON.parse(row.values[model]).id === piece.id),
    },
  ];
  assert.equal(editor.openRow({ path, scopeId: 'other' }).status, 'opened');
  const before = editor.getSnapshot();
  const blocked = editor.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId });
  assert.equal(blocked.status, 'conflict');
  assert.equal(blocked.issues[0].code, 'wall_editor_active');
  assert.deepEqual(editor.getSnapshot(), before);
  assert.equal(editor.acceptRow('other').status, 'accepted');
  assert.equal(editor.apply({ type: 'rejoin_cut', floorId: f.floorId, cutId }).status, 'applied');
});

for (const preserveWallGrouping of [false, true])
  for (const movingRight of [false, true])
    test(
      `a split internal partition moves locally, keeps its cut after straightening, and Rejoins (grouped=${preserveWallGrouping}, right=${movingRight})`,
      {
        todo: 'G11 (switch triage): straightening a partition portion or return refuses with partition_alignment',
      },
      () => {
        const f = fixture();
        f.session.setEditingPolicy({ preserveWallGrouping });
        const wallId = f.apply({
          type: 'create_wall',
          roomId: f.snapshot.floors[0].rooms[0].id,
          vertices: [
            { x: 1, y: 1 },
            { x: 4, y: 1 },
          ],
        }).created.id;
        const openingId = f.apply({
          type: 'create_opening',
          wallId,
          kind: 'window',
          offset: 1.5,
          width: 0.6,
          height: 1,
          sillHeight: 1,
        }).created.id;
        const first = f.session
          .getSnapshot()
          .floors[0].rooms[0].faces.find((face) => face.wallId === wallId);
        const cutId = f.apply({ type: 'split_face', faceId: first.id, offset: 1 }).created.id;
        const second = f.session
          .getSnapshot()
          .floors[0].rooms[0].faces.find(
            (face) => face.lineage?.editingOriginFaceId === first.id && face.id !== first.id
          );
        const moving = movingRight ? second : first,
          stationary = movingRight ? first : second;
        const xs = movingRight ? [2, 4] : [1, 2];
        f.apply({
          type: 'update_wall',
          wallId,
          faceId: moving.id,
          vertices: xs.map((x) => ({ x, y: 1.5 })),
        });
        let floor = f.session.getSnapshot().floors[0];
        assert.equal(floor.rooms[0].faces.filter((face) => face.freePath).length, 3);
        assert.equal(floor.walls.length, 12);
        assert.ok(
          floor.rooms[0].faces
            .find((face) => face.id === stationary.id)
            .freePath.every((point) => point.y === 1)
        );
        const record = writeBuildingPlanRecord({ meta: f.meta, plan: f.session.getSnapshot() });
        const scene = buildingPlanCanvasSnapshot({
          meta: f.meta,
          record,
          plan: f.session.getSnapshot(),
          gridSize: 1,
        });
        const covers = (point) =>
          scene.wallFootprints.some((wall) =>
            wall.polygons.some((polygon) => {
              const sides = polygon.map((a, index) => {
                const b = polygon[(index + 1) % polygon.length];
                return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
              });
              return (
                sides.every((value) => value >= -1e-6) || sides.every((value) => value <= 1e-6)
              );
            })
          );
        assert.ok(
          covers({ x: movingRight ? 2.1 : 1.9, y: 0.9 }),
          'The partition return has continuous corner material.'
        );
        // J5 (4d): the portion and its return stay joined at the crossing of their lines, so the
        // corner beyond them is material too (today left them apart).
        assert.ok(covers({ x: movingRight ? 1.9 : 2.1, y: 1.1 }));
        assert.ok(
          readBuildingPlanRecord({ meta: f.meta, record }).floors[0].rooms[0].faces.some(
            (face) => face.lineage?.editingReturn
          )
        );
        assert.deepEqual(f.session.validate(), []);
        const moved = f.session.getSnapshot();
        assert.equal(f.session.undo().status, 'undone');
        assert.equal(f.session.redo().status, 'redone');
        assert.deepEqual(f.session.getSnapshot(), moved);
        const selected = floor.rooms[0].faces.find((face) => face.id === moving.id);
        f.apply({
          type: 'update_wall',
          wallId: selected.wallId,
          faceId: moving.id,
          vertices: xs.map((x) => ({ x, y: 1 })),
        });
        floor = f.session.getSnapshot().floors[0];
        assert.equal(floor.rooms[0].faces.filter((face) => face.freePath).length, 2);
        assert.ok(
          floor.rooms[0].faces.some((face) =>
            face.freePath?.some((point) => point.editingCutId === cutId)
          )
        );
        f.apply({ type: 'rejoin_cut', cutId });
        assert.equal(
          f.session.getSnapshot().floors[0].rooms[0].faces.filter((face) => face.freePath).length,
          1
        );
        assert.equal(f.session.getSnapshot().floors[0].walls.length, 10);
        const opening = f.session
          .getSnapshot()
          .floors[0].walls.flatMap((wall) => wall.windows)
          .find((opening) => opening.id === openingId);
        assert.equal(opening.width, 0.6);
        assert.equal(opening.offset, 1.5);
        assert.deepEqual(f.session.validate(), []);
      }
    );

test(
  'straightening a partition return offers the existing explicit opening-removal resolution',
  {
    todo: 'G11 (switch triage): straightening a partition portion or return refuses with partition_alignment',
  },
  () => {
    const f = fixture();
    const wallId = f.apply({
      type: 'create_wall',
      roomId: f.snapshot.floors[0].rooms[0].id,
      vertices: [
        { x: 1, y: 1 },
        { x: 4, y: 1 },
      ],
    }).created.id;
    const first = f.session
      .getSnapshot()
      .floors[0].rooms[0].faces.find((face) => face.wallId === wallId);
    f.apply({ type: 'split_face', faceId: first.id, offset: 1 });
    const second = f.session
      .getSnapshot()
      .floors[0].rooms[0].faces.find(
        (face) => face.lineage?.editingOriginFaceId === first.id && face.id !== first.id
      );
    f.apply({
      type: 'update_wall',
      wallId,
      faceId: second.id,
      vertices: [
        { x: 2, y: 1.6 },
        { x: 4, y: 1.6 },
      ],
    });
    let floor = f.session.getSnapshot().floors[0];
    const connector = floor.rooms[0].faces.find((face) => face.lineage?.editingReturn);
    const openingId = f.apply({
      type: 'create_opening',
      wallId: connector.wallId,
      kind: 'window',
      offset: 0.1,
      width: 0.2,
      height: 1,
      sillHeight: 1,
    }).created.id;
    const before = f.session.getSnapshot();
    floor = before.floors[0];
    const operation = {
      type: 'update_wall',
      floorId: f.floorId,
      wallId: floor.rooms[0].faces.find((face) => face.id === second.id).wallId,
      faceId: second.id,
      vertices: [
        { x: 2, y: 1 },
        { x: 4, y: 1 },
      ],
    };
    const rejected = f.session.apply(operation);
    assert.equal(rejected.issues[0].code, 'opening_cut_requires_confirmation');
    assert.deepEqual(rejected.issues[0].openingIds, [openingId]);
    assert.deepEqual(f.session.getSnapshot(), before);
    f.apply({ ...operation, removeOpeningIds: [openingId] });
    assert.ok(
      !f.session
        .getSnapshot()
        .floors[0].walls.flatMap((wall) => wall.windows)
        .some((opening) => opening.id === openingId)
    );
    f.session.undo();
    assert.deepEqual(f.session.getSnapshot(), before);
  }
);
