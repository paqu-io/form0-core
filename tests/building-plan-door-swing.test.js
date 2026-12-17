import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanDoorSwing,
  createBuildingPlanEditor,
  createBuildingPlanPresentation,
  createBuildingPlanRecordSession,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Door swing (aligned 2026-12-17): "Hinge side" (Left, Right) and "Opens" (Into this room, Away
// from this room) on a door, seen standing in the row's room, facing the wall. Stored once on
// the door in side +1's terms (left: the segment's start; inward: toward side +1); the room on
// side -1 sees both swapped, and a value typed there is stored converted, as the distance from
// the wall start is (WB3). A new door opens into the room it was made from, hinged on its right.
// The example's shared door on W3.1: the Bedroom sees the wall run left to right (side +1), Room 2
// the other way.

/** The example's plan without its shared door, so W3.1 (2 m) has room for new ones. */
function withoutSharedDoor(f) {
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
  });
  const wall = session.getSnapshot().floors[0].walls.find((entry) => entry.autoLabel === 'W3.1');
  const removed = session.apply({
    type: 'remove_opening',
    floorId: f.floorId,
    wallId: wall.id,
    openingId: wall.doors[0].id,
  });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  return {
    session,
    wall,
    record: writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() }),
  };
}

const choice = (value) => ({ choice: [{ value, label: value }], other: [] });
const picked = (field) => field?.choice?.[0]?.value ?? null;

function setup() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanRecordSession({ meta: f.meta, record: f.record });
  const nodes = f.meta.repeatablesByNodeKey;
  const key = (node) => nodes[node].preferredKey;
  const name = (node, field) => nodes[node].fieldsByOriginalDataName[field].dataName;
  const floorOf = (record) => record.repeatable[key('floors')][0];
  /** Each room's copy of the shared door: what its row reads, and the path its entry opens. */
  const copies = (record = session.getRecord()) => {
    const floor = floorOf(record);
    return floor.repeatable[key('rooms')].map((room) => {
      const face = room.repeatable[key('walls')].find(
        (row) => (row.repeatable?.[key('face_doors')] || []).length
      );
      const door = face.repeatable[key('face_doors')][0];
      return {
        door,
        reads: [
          picked(door.values[name('face_doors', 'door_hinge_side')]),
          picked(door.values[name('face_doors', 'door_swing')]),
        ],
        path: [
          { key: key('floors'), id: floor.id },
          { key: key('rooms'), id: room.id },
          { key: key('walls'), id: face.id },
          { key: key('face_doors'), id: door.id },
        ],
      };
    });
  };
  const stored = (record = session.getRecord()) => {
    const row = floorOf(record)
      .repeatable[key('physical_walls')].flatMap((wall) => wall.repeatable[key('doors')] || [])
      .at(0);
    return [
      picked(row.values[name('doors', 'door_hinge_side')]),
      picked(row.values[name('doors', 'door_swing')]),
    ];
  };
  /** Types `values` (original data names) into a room's copy, as its entry's Save does. */
  const type = (roomIndex, values) => {
    const { door, path } = copies()[roomIndex];
    const edited = structuredClone(door);
    for (const [field, value] of Object.entries(values))
      edited.values[name('face_doors', field)] = value;
    const scopeId = session.beginScope({ id: `door-${roomIndex}-${Math.random()}` }).scopeId;
    return session.applyRow({ path, editedRow: edited, initialRow: door, scopeId });
  };
  return { f, session, copies, stored, type, nodes };
}
const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));

test('a door has Hinge side and Opens, its rooms’ copies too', () => {
  const { nodes } = setup();
  for (const node of ['doors', 'face_doors']) {
    const fields = nodes[node].fieldsByOriginalDataName;
    const hinge = fields.door_hinge_side.field;
    const swing = fields.door_swing.field;
    assert.equal(hinge.type, 'SingleChoiceField');
    assert.equal(hinge.label, 'Hinge side');
    assert.deepEqual(
      hinge.choices.map((entry) => [entry.value, entry.label]),
      [
        ['left', 'Left'],
        ['right', 'Right'],
      ]
    );
    assert.equal(swing.label, 'Opens');
    assert.deepEqual(
      swing.choices.map((entry) => [entry.value, entry.label]),
      [
        ['inward', 'Into this room'],
        ['outward', 'Away from this room'],
      ]
    );
    assert.equal(hinge.description, 'Seen from this room, facing the wall.');
  }
});

test('the swing fields speak the plan’s language', () => {
  const { f, nodes } = setup();
  const fields = nodes.face_doors.fieldsByOriginalDataName;
  const texts = (locale) => {
    const presentation = createBuildingPlanPresentation({ metadata: [f.meta], locale });
    return ['door_hinge_side', 'door_swing'].map((name) => {
      const field = presentation.field(fields[name].field);
      return [field.label, field.description, ...field.choices.map((entry) => entry.label)];
    });
  };
  assert.deepEqual(texts('fr'), [
    ['Côté des charnières', 'Vu depuis cette pièce, face au mur.', 'Gauche', 'Droite'],
    ['S’ouvre', 'Vu depuis cette pièce, face au mur.', 'Vers cette pièce', 'Hors de cette pièce'],
  ]);
  assert.equal(texts('it')[1][2], 'Verso questo locale');
  assert.equal(texts('es')[0][0], 'Lado de las bisagras');
});

test('a new door opens into the room it was made from, hinged on its right; the other room sees it swapped', () => {
  const t = setup();
  // Made without a room (the example's own call): as seen from side +1, the Bedroom.
  assert.deepEqual(t.stored(), ['right', 'inward']);
  assert.deepEqual(
    t.copies().map((copy) => copy.reads),
    [
      ['right', 'inward'],
      ['left', 'outward'],
    ]
  );
});

test("a value typed in Room 2's copy is Room 2's view, stored in the wall's terms", () => {
  const t = setup();
  applied(t.type(1, { door_hinge_side: choice('right'), door_swing: choice('inward') }));
  assert.deepEqual(t.stored(), ['left', 'outward']);
  assert.deepEqual(
    t.copies().map((copy) => copy.reads),
    [
      ['left', 'outward'],
      ['right', 'inward'],
    ]
  );
  // In the Bedroom (side +1) a typed value is stored as it is.
  applied(t.type(0, { door_swing: choice('inward') }));
  assert.deepEqual(t.stored(), ['left', 'inward']);
  assert.deepEqual(
    t.copies().map((copy) => copy.reads),
    [
      ['left', 'inward'],
      ['right', 'outward'],
    ]
  );
});

test('create_opening fills the swing as seen from the side it was made from, keeps given values', () => {
  const f = createBuildingPlanExample();
  const { session, wall } = withoutSharedDoor(f);
  const make = (extra) =>
    session.apply({
      type: 'create_opening',
      floorId: f.floorId,
      wallId: wall.id,
      kind: 'door',
      offset: 1.1,
      width: 0.8,
      height: 2,
      ...extra,
    });
  const door = (result) =>
    session
      .getSnapshot()
      .floors[0].walls.find((entry) => entry.id === wall.id)
      .doors.find((entry) => entry.id === result.created.id);
  const swing = (element) => [
    picked(element.values.door_hinge_side),
    picked(element.values.door_swing),
  ];
  const fromSide = make({ side: -1 });
  applied(fromSide);
  assert.deepEqual(swing(door(fromSide)), ['left', 'outward']);
  session.apply({
    type: 'remove_opening',
    floorId: f.floorId,
    wallId: wall.id,
    openingId: fromSide.created.id,
  });
  const given = make({ side: -1, values: { door_hinge_side: choice('left') } });
  applied(given);
  assert.deepEqual(swing(door(given)), ['left', 'outward']);
});

test("the canvas's Door tool: the new door opens into the room it was drawn in", async () => {
  const f = createBuildingPlanExample();
  let { record } = withoutSharedDoor(f);
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  });
  const w3 = controller.session
    .getSnapshot()
    .floors[0].walls.find((wall) => wall.autoLabel === 'W3.1');
  /** The door drawn on W3.1 from the room on `side`, as stored (the two don't overlap). */
  const drawn = async (side) => {
    const face = controller
      .getSnapshot()
      .walls.find((entry) => entry.physicalWallId === w3.id && entry.bindings[0].side === side);
    const created = await controller.createDoor(face.id, {
      segmentIndex: 0,
      startRatio: 0.6,
      width: 0.7,
    });
    assert.ok(created, `door from side ${side}`);
    const door = controller.session
      .getSnapshot()
      .floors[0].walls.find((wall) => wall.id === w3.id)
      .doors.find((entry) => entry.id === created.subjectId);
    return [picked(door.values.door_hinge_side), picked(door.values.door_swing)];
  };
  assert.deepEqual(await drawn(1), ['right', 'inward']);
  assert.deepEqual(await drawn(-1), ['left', 'outward']);
});

test("the Add in a room's Doors list: the new door opens into that room", () => {
  const f = createBuildingPlanExample();
  const meta = f.meta;
  const editor = createBuildingPlanEditor({ meta, record: withoutSharedDoor(f).record });
  const nodes = meta.repeatablesByNodeKey;
  const floor = editor.getRecord().repeatable[nodes.floors.preferredKey][0];
  const room2 = floor.repeatable[nodes.rooms.preferredKey][1];
  const w3 = room2.repeatable[nodes.walls.preferredKey].find(
    (row) => row.values[nodes.walls.fieldsByOriginalDataName.wall_label.dataName] === 'W3.1'
  );
  const base = [
    { key: nodes.floors.preferredKey, id: floor.id },
    { key: nodes.rooms.preferredKey, id: room2.id },
    { key: nodes.walls.preferredKey, id: w3.id },
  ];
  for (const [scopeId, path] of [
    ['floor', base.slice(0, 1)],
    ['room', base.slice(0, 2)],
    ['wall', base],
  ])
    assert.equal(editor.openRow({ path, scopeId }).status, 'opened', scopeId);
  const opened = editor.openRow({
    path: [...base, { key: nodes.face_doors.preferredKey, id: 'new-door' }],
    row: { id: 'new-door', values: {}, repeatable: {} },
    scopeId: 'new-door',
    parentScopeId: 'wall',
  });
  assert.equal(opened.status, 'opened', JSON.stringify(opened.issues));
  const door = editor
    .getSnapshot()
    .floors[0].walls.find((wall) => wall.autoLabel === 'W3.1')
    .doors.at(-1);
  // Stored in side +1's terms: Room 2 is on side -1 of W3.1.
  assert.deepEqual(
    [picked(door.values.door_hinge_side), picked(door.values.door_swing)],
    ['left', 'outward']
  );
});

test("the door's swing in wall terms: the hinge at the segment's start or end, the leaf to side +1 or -1", () => {
  const door = (hinge, swing) => ({
    type: 'door',
    values: {
      ...(hinge ? { door_hinge_side: choice(hinge) } : {}),
      ...(swing ? { door_swing: choice(swing) } : {}),
    },
  });
  assert.deepEqual(buildingPlanDoorSwing(door('right', 'inward')), { hinge: 'end', side: 1 });
  assert.deepEqual(buildingPlanDoorSwing(door('left', 'outward')), { hinge: 'start', side: -1 });
  // A door with neither value reads as hinged on the right, opening into side +1's room.
  assert.deepEqual(buildingPlanDoorSwing(door()), { hinge: 'end', side: 1 });
});
