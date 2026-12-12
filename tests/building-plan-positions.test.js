import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';

// Step 6, 2, unit 5 (2026-12-12): a saved record gives each column's, room beam's and object's
// place in floor metres, in plain hidden fields core reads it back from (no longer fractions of
// the room's box, nor an object's model), and each wall's axis ends, copied from its geometry
// and never read back.

const schema = {
  form: {
    name: 'Positions',
    elements: [
      {
        type: 'BuildingPlanSection',
        key: 'plan',
        data_name: 'plan',
        label: 'Plan',
        description: null,
        description_mode: null,
        visible: true,
        visible_conditions: null,
        read_only: false,
        read_only_conditions: null,
        node_overrides: null,
      },
    ],
  },
};
const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
const nodes = meta.repeatablesByNodeKey;
const field = (node, name) => nodes[node].fieldsByOriginalDataName[name];
const name = (label) => ({ choice: [{ value: label.toLowerCase(), label }], other: [] });

const POSITIONS = {
  columns: ['column_center_x', 'column_center_y'],
  beams: ['beam_start_x', 'beam_start_y', 'beam_end_x', 'beam_end_y'],
  objects: ['object_x', 'object_y'],
};
const AXIS = ['wall_start_x', 'wall_start_y', 'wall_end_x', 'wall_end_y'];

/** A 5 × 4 m room at (2, 1) holding a column at (4, 2.5), a beam and an object at (5, 3). */
function record() {
  const session = createBuildingPlanSession({ properties: meta.properties });
  const floorId = session.apply({
    type: 'create_floor',
    values: {
      floor_name: name('Ground floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
    },
  }).created.id;
  session.apply({
    type: 'create_room',
    floorId,
    rectangle: { x: 2, y: 1, width: 5, height: 4 },
    values: { room_name: name('A') },
  });
  const roomId = session.getSnapshot().floors[0].rooms[0].id;
  const add = (collection, element) =>
    session.apply({ type: 'create_element', floorId, roomId, collection, element });
  add('columns', { position: { x: 4, y: 2.5 }, width: 0.3, height: 0.3 });
  add('beams', { start: { x: 3, y: 4 }, end: { x: 6, y: 4 }, width: 0.2, height: 0.3 });
  add('objects', { position: { x: 5, y: 3 }, width: 0.3, height: 0.3 });
  return writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
}

const floorRow = (saved) => saved.repeatable[nodes.floors.preferredKey][0];
const roomRow = (saved) => floorRow(saved).repeatable[nodes.rooms.preferredKey][0];
const elementRow = (saved, node) => roomRow(saved).repeatable[nodes[node].preferredKey][0];
const value = (row, node, name) => row.values[field(node, name).dataName];
const room = (saved) => readBuildingPlanRecord({ meta, record: saved }).floors[0].rooms[0];

test('columns, room beams and objects save their place in floor metres', () => {
  const saved = record();
  const column = elementRow(saved, 'columns');
  assert.deepEqual(
    POSITIONS.columns.map((name) => value(column, 'columns', name)),
    [4, 2.5]
  );
  const beam = elementRow(saved, 'beams');
  assert.deepEqual(
    POSITIONS.beams.map((name) => value(beam, 'beams', name)),
    [3, 4, 6, 4]
  );
  const object = elementRow(saved, 'objects');
  assert.deepEqual(
    POSITIONS.objects.map((name) => value(object, 'objects', name)),
    [5, 3]
  );
  // An object's place is no longer in its model.
  assert.equal(JSON.parse(value(object, 'objects', 'objects_model')).position, undefined);
});

test('the fractions of the room box are gone', () => {
  for (const node of ['columns', 'beams'])
    assert.deepEqual(
      Object.keys(nodes[node].fieldsByOriginalDataName).filter((name) => /_(?:u|v)$/.test(name)),
      []
    );
});

test("core reads an element's place from those fields", () => {
  const saved = record();
  const set = (node, name, number) => {
    elementRow(saved, node).values[field(node, name).dataName] = number;
  };
  set('columns', 'column_center_x', 3);
  set('beams', 'beam_end_y', 3.5);
  set('objects', 'object_y', 2);
  const plan = room(saved);
  assert.deepEqual(plan.columns[0].position, { x: 3, y: 2.5 });
  assert.deepEqual(plan.beams[0].end, { x: 6, y: 3.5 });
  assert.deepEqual(plan.objects[0].position, { x: 5, y: 2 });
});

test('a wall row saves its axis ends in floor metres, as its geometry', () => {
  const saved = record();
  const walls = floorRow(saved).repeatable[nodes.physical_walls.preferredKey];
  assert.equal(walls.length, 4);
  for (const wall of walls) {
    const [segment] = JSON.parse(value(wall, 'physical_walls', 'wall_geometry')).segments;
    assert.deepEqual(
      AXIS.map((name) => value(wall, 'physical_walls', name)),
      [segment.start.x, segment.start.y, segment.end.x, segment.end.y]
    );
  }
  // The room's outline runs along 2 ≤ x ≤ 7 and 1 ≤ y ≤ 5.
  const ends = walls.flatMap((wall) => AXIS.map((name) => value(wall, 'physical_walls', name)));
  assert.ok(ends.every((number) => typeof number === 'number' && Number.isFinite(number)));
});

test("a wall's axis ends are never read back: its geometry is the wall", () => {
  const saved = record();
  const wall = floorRow(saved).repeatable[nodes.physical_walls.preferredKey][0];
  const before = AXIS.map((name) => value(wall, 'physical_walls', name));
  wall.values[field('physical_walls', 'wall_start_x').dataName] = 99;
  const plan = readBuildingPlanRecord({ meta, record: saved });
  const rewritten = writeBuildingPlanRecord({ meta, plan, record: saved });
  const again = floorRow(rewritten).repeatable[nodes.physical_walls.preferredKey][0];
  assert.deepEqual(
    AXIS.map((name) => value(again, 'physical_walls', name)),
    before
  );
});

test('the fields are hidden, read-only and written by the plan', () => {
  const expected = [
    ...Object.entries(POSITIONS).flatMap(([node, names]) =>
      names.map((name) => [node, name, 'geometry'])
    ),
    ...AXIS.map((name) => ['physical_walls', name, 'reference']),
  ];
  for (const [node, name, role] of expected) {
    const entry = field(node, name);
    assert.ok(entry, `${node}.${name}`);
    assert.equal(entry.type, 'NumericField', name);
    assert.equal(entry.field.visible, false, name);
    assert.equal(entry.field.read_only, true, name);
    assert.equal(entry.binding.role, role, name);
    assert.equal(entry.binding.routable, undefined, name);
  }
  // A room's wall rows don't copy the axis: it belongs to the physical wall.
  for (const name of AXIS) assert.equal(field('walls', name), undefined, name);
});
