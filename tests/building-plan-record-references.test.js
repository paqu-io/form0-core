// Step 6, 2, unit 4 (decided 2026-12-10, role chosen 2026-12-12): every element saves its own id in
// a plain field, doors, windows and wall beams the wall they are on, a room's wall row its
// physical wall, and wall beams their band kind; core writes them from the model each time
// (role `reference`) and the submitted record keeps them. The hidden fields nothing read
// (segment indexes, ratios, wall references) are gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanSession,
  createStructuredRecord,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from '../src/index.js';

const answer = (value) => ({ choice: [{ value, label: value }], other: [] });

function surveyed() {
  const schema = {
    form: {
      name: 'References',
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
        },
      ],
    },
  };
  const expanded = expandBuildingPlanSchema(schema);
  const meta = expanded.buildingPlanMeta[0];
  let serial = 0;
  const session = createBuildingPlanSession({
    properties: meta.properties,
    createId: () => `ref-${++serial}`,
  });
  const apply = (operation) => {
    const result = session.apply(operation);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  const floorId = apply({ type: 'create_floor' }).created.id;
  apply({
    type: 'set_provider',
    floorId,
    nodeKey: 'floors',
    fieldName: 'floor_ring_beam',
    property: 'wall_ring_beam',
    value: answer('yes'),
  });
  const roomId = apply({
    type: 'create_room',
    floorId,
    rectangle: { x: 0, y: 0, width: 5, height: 4 },
  }).created.id;
  const floor = () => session.getSnapshot().floors[0];
  const [first, second] = floor().walls;
  apply({ type: 'set_values', floorId, wallId: second.id, values: { wall_label: 'North' } });
  for (const [wall, kind] of [
    [first, 'door'],
    [second, 'window'],
  ])
    apply({
      type: 'create_opening',
      floorId,
      wallId: wall.id,
      segmentId: wall.segments[0].id,
      kind,
      offset: 1,
      width: 0.8,
      height: kind === 'door' ? 2 : 1,
      sillHeight: kind === 'door' ? null : 0.9,
    });
  apply({
    type: 'create_opening',
    floorId,
    wallId: first.id,
    segmentId: first.segments[0].id,
    kind: 'beam',
    offset: 2.5,
    length: 1,
    depth: 0.25,
    underside: 2,
  });
  for (const [collection, element] of [
    ['columns', { position: { x: 1, y: 1 }, width: 0.3, height: 0.3 }],
    ['beams', { start: { x: 1, y: 2 }, end: { x: 4, y: 2 }, width: 0.25, height: 0.4 }],
    ['objects', { position: { x: 3, y: 3 }, width: 0.5, height: 0.5 }],
  ])
    apply({ type: 'create_element', floorId, roomId, collection, element });
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  const elements = expanded.schema.form.elements;
  const submitted = createStructuredRecord(record, elements, {
    originalElements: elements,
    fieldKeyMode: 'data_name',
  });
  return { meta, plan: session.getSnapshot(), record, submitted };
}

// The value maps holding a node's field, in the submitted record.
function rowsWith(meta, submitted, node, name) {
  const dataName = meta.repeatablesByNodeKey[node].fieldsByOriginalDataName[name]?.dataName;
  assert.ok(dataName, `${node} has ${name}`);
  const found = [];
  (function walk(value) {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    if (Object.hasOwn(value, dataName)) found.push(value);
    Object.values(value).forEach(walk);
  })(submitted);
  return { dataName, found, field: (row, other) => row[fieldName(meta, node, other)] };
}
const fieldName = (meta, node, name) =>
  meta.repeatablesByNodeKey[node].fieldsByOriginalDataName[name]?.dataName;

test('every element saves its own id, as in the model', () => {
  const { meta, plan, submitted } = surveyed();
  const [floor] = plan.floors;
  const [room] = floor.rooms;
  const expected = {
    floors: ['floor_id', [floor.id]],
    rooms: ['room_id', [room.id]],
    physical_walls: ['wall_id', floor.walls.map((wall) => wall.id)],
    doors: ['door_id', floor.walls.flatMap((wall) => wall.doors.map((door) => door.id))],
    windows: ['window_id', floor.walls.flatMap((wall) => wall.windows.map((item) => item.id))],
    wall_beams: ['wall_beam_id', floor.walls.flatMap((wall) => wall.beams.map((beam) => beam.id))],
    columns: ['column_id', room.columns.map((column) => column.id)],
    beams: ['beam_id', room.beams.map((beam) => beam.id)],
    objects: ['object_id', room.objects.map((object) => object.id)],
  };
  for (const [node, [name, ids]] of Object.entries(expected)) {
    assert.ok(ids.length, `the plan has ${node}`);
    const { dataName, found } = rowsWith(meta, submitted, node, name);
    assert.deepEqual(found.map((row) => row[dataName]).sort(), [...ids].sort(), node);
  }
});

test('doors, windows, wall beams and a room side save their wall, by id and label', () => {
  const { meta, plan, submitted } = surveyed();
  const [floor] = plan.floors;
  const labelOf = (wall) => wall.values?.wall_label || wall.autoLabel;
  for (const [node, prefix, owned] of [
    ['doors', 'door', (wall) => wall.doors],
    ['windows', 'window', (wall) => wall.windows],
    ['wall_beams', 'wall_beam', (wall) => wall.beams],
  ]) {
    const { dataName, found, field } = rowsWith(meta, submitted, node, `${prefix}_id`);
    for (const wall of floor.walls)
      for (const element of owned(wall)) {
        const row = found.find((entry) => entry[dataName] === element.id);
        assert.equal(field(row, `${prefix}_wall_id`), wall.id, `${node} ${element.id}`);
        assert.equal(field(row, `${prefix}_wall_label`), labelOf(wall), `${node} ${element.id}`);
      }
  }
  // The window's wall was named by hand.
  const windows = rowsWith(meta, submitted, 'windows', 'window_id');
  assert.equal(windows.field(windows.found[0], 'window_wall_label'), 'North');
  const faces = rowsWith(meta, submitted, 'walls', 'wall_face_wall_id');
  const [room] = floor.rooms;
  assert.deepEqual(
    faces.found.map((row) => row[faces.dataName]).sort(),
    room.faces.map((face) => face.wallId).sort()
  );
  for (const row of faces.found) {
    const wall = floor.walls.find((entry) => entry.id === row[faces.dataName]);
    assert.equal(faces.field(row, 'wall_face_wall_label'), labelOf(wall));
  }
});

test('a wall beam saves its band kind; the fields nothing read are gone', () => {
  const { meta, submitted } = surveyed();
  const bands = rowsWith(meta, submitted, 'wall_beams', 'wall_beam_band');
  const kinds = bands.found.map((row) => row[bands.dataName]?.choice_value?.[0]?.value ?? null);
  assert.ok(kinds.includes('ring'), JSON.stringify(kinds));
  assert.ok(kinds.includes(null), 'the beam added by hand has no band');
  for (const node of ['doors', 'windows', 'wall_beams', 'columns', 'beams'])
    for (const name of Object.keys(meta.repeatablesByNodeKey[node].fieldsByOriginalDataName))
      assert.doesNotMatch(
        name,
        /_(?:segment_index|start_ratio|end_ratio|wall_ratio|wall_reference)$/
      );
  assert.doesNotMatch(
    JSON.stringify(submitted),
    /segment_index|_start_ratio|_end_ratio|_wall_ratio|wall_reference/
  );
});
