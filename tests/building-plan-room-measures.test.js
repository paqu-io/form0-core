import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanEditor,
  createBuildingPlanPresentation,
  createBuildingPlanSession,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { newFreeWallFace, newFreeWallWidth } from '../src/building-plan/free-wall-lines.js';

// Step 6, 2, unit 6 (2026-12-12): a saved record gives each room's area and perimeter, each room's
// wall row its length along the room's side as the canvas shows it (the caps it continues
// included; a free wall end to end), and each wall its axis length. Core writes them from the
// model each time it writes the record and never reads them back. The example's Bedroom is
// 0..5 × 0..3 m: its bottom side W3.1 (x 5..3) and W3 (x 3..0); walls 20 cm.

const f0 = createBuildingPlanExample();
const meta = f0.meta;
const nodes = meta.repeatablesByNodeKey;
const entry = (node, name) => nodes[node].fieldsByOriginalDataName[name];
const MEASURES = {
  rooms: ['room_area', 'room_perimeter'],
  walls: ['wall_face_length'],
  physical_walls: ['wall_length'],
};

function saved(steps = () => {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `s-${++serial}`,
    editingPolicy: {
      inheritedChangePolicy: 'apply',
      thicknessAnchor: 'room_face',
      sharedWallDrag: 'widen',
    },
  });
  const floor = () => session.getSnapshot().floors[0];
  const wallOf = (label) => floor().walls.find((wall) => wall.autoLabel === label);
  const faceOf = (label, roomIndex = 0) =>
    floor().rooms[roomIndex].faces.find((face) => face.wallId === wallOf(label).id).id;
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  };
  steps({ apply, faceOf, floor, f });
  return { record: writeBuildingPlanRecord({ meta, plan: session.getSnapshot() }), floor: floor() };
}

const rowsOf = (parent, node) => parent.repeatable[nodes[node].preferredKey] || [];
const floorRow = (record) => rowsOf(record, 'floors')[0];
const value = (row, node, name) => row.values[entry(node, name).dataName];
const clean = (number) => Math.round(number * 1e9) / 1e9;
const roomOf = (record, index = 0) => rowsOf(floorRow(record), 'rooms')[index];
/** A room's wall rows by their wall's label (W1, W3.1). */
function faceLengths(record, floor, index = 0) {
  const room = floor.rooms[index];
  const label = new Map(floor.walls.map((wall) => [wall.id, wall.autoLabel]));
  return Object.fromEntries(
    rowsOf(roomOf(record, index), 'walls').map((row, i) => [
      label.get(room.faces[i].wallId),
      value(row, 'walls', 'wall_face_length'),
    ])
  );
}

test('a room saves its area and its perimeter, inside its outline', () => {
  const { record } = saved();
  const bedroom = roomOf(record);
  assert.equal(value(bedroom, 'rooms', 'room_area'), 15);
  assert.equal(value(bedroom, 'rooms', 'room_perimeter'), 16);
  // Every room, from its vertices.
  for (const room of rowsOf(floorRow(record), 'rooms')) {
    const { vertices } = JSON.parse(value(room, 'rooms', 'room_vertices'));
    const doubled = vertices.reduce((sum, p, i) => {
      const q = vertices[(i + 1) % vertices.length];
      return sum + p.x * q.y - q.x * p.y;
    }, 0);
    const outline = vertices.reduce((sum, p, i) => {
      const q = vertices[(i + 1) % vertices.length];
      return sum + Math.hypot(q.x - p.x, q.y - p.y);
    }, 0);
    assert.equal(value(room, 'rooms', 'room_area'), clean(Math.abs(doubled) / 2));
    assert.equal(value(room, 'rooms', 'room_perimeter'), clean(outline));
  }
});

test("a room's wall rows save their length along its side; together, its perimeter", () => {
  const { record, floor } = saved();
  const lengths = faceLengths(record, floor);
  assert.equal(lengths['W3.1'], 2);
  assert.equal(lengths.W3, 3);
  for (const [index, room] of rowsOf(floorRow(record), 'rooms').entries()) {
    const sum = Object.values(faceLengths(record, floor, index)).reduce((a, b) => a + b, 0);
    assert.equal(clean(sum), value(room, 'rooms', 'room_perimeter'));
  }
});

test('a cap counts with the row it continues, as the canvas shows it', () => {
  // W3 dragged down: (3, 3) to (2.8, 3) is a cap of W3.1, which reads 2.2 m (its face 2 m).
  const { record, floor } = saved(({ apply, faceOf }) =>
    apply({ type: 'resize_face', faceId: faceOf('W3'), distance: 0.752 })
  );
  assert.equal(faceLengths(record, floor)['W3.1'], 2.2);
  const sum = Object.values(faceLengths(record, floor)).reduce((a, b) => a + b, 0);
  assert.equal(clean(sum), value(roomOf(record), 'rooms', 'room_perimeter'));
});

test("a free wall's row saves its length end to end; the room's area and perimeter stay", () => {
  const before = saved().record;
  const { record, floor } = saved(({ apply, floor, f }) => {
    const room = floor().rooms[0];
    apply({
      type: 'create_wall',
      roomId: room.id,
      vertices: newFreeWallFace(
        [
          { x: 1, y: 1.5 },
          { x: 3, y: 1.5 },
        ],
        newFreeWallWidth(floor(), room.id, f.meta.properties)
      ),
      values: {},
    });
  });
  const room = floor.rooms[0];
  const free = room.faces.findIndex((face) => face.freePath);
  assert.ok(free >= 0);
  assert.equal(value(rowsOf(roomOf(record), 'walls')[free], 'walls', 'wall_face_length'), 2);
  for (const name of MEASURES.rooms)
    assert.equal(value(roomOf(record), 'rooms', name), value(roomOf(before), 'rooms', name));
});

test('a wall saves its axis length, from its geometry', () => {
  const { record } = saved();
  const walls = rowsOf(floorRow(record), 'physical_walls');
  assert.ok(walls.length > 4);
  for (const wall of walls) {
    const { segments } = JSON.parse(value(wall, 'physical_walls', 'wall_geometry'));
    const axis = segments.reduce(
      (sum, s) => sum + Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y),
      0
    );
    assert.equal(value(wall, 'physical_walls', 'wall_length'), clean(axis));
  }
});

test('measures are written each time, never read back', () => {
  const { record } = saved();
  const bedroom = roomOf(record);
  bedroom.values[entry('rooms', 'room_area').dataName] = 99;
  rowsOf(bedroom, 'walls')[0].values[entry('walls', 'wall_face_length').dataName] = 99;
  rowsOf(floorRow(record), 'physical_walls')[0].values[
    entry('physical_walls', 'wall_length').dataName
  ] = 99;
  const plan = readBuildingPlanRecord({ meta, record });
  const room = plan.floors[0].rooms[0];
  for (const values of [room.values, room.faces[0].values, plan.floors[0].walls[0].values])
    for (const name of Object.values(MEASURES).flat()) assert.equal(values?.[name], undefined);
  const again = writeBuildingPlanRecord({ meta, plan, record });
  assert.equal(value(roomOf(again), 'rooms', 'room_area'), 15);
  assert.notEqual(value(rowsOf(roomOf(again), 'walls')[0], 'walls', 'wall_face_length'), 99);
  assert.notEqual(
    value(rowsOf(floorRow(again), 'physical_walls')[0], 'physical_walls', 'wall_length'),
    99
  );
});

test('the fields: shown read-only or hidden, written by core, where the dialogs put them', () => {
  for (const [node, names] of Object.entries(MEASURES))
    for (const name of names) {
      const { field, binding } = entry(node, name);
      assert.equal(field.type, 'NumericField', name);
      assert.equal(field.read_only, true, name);
      assert.equal(field.required, false, name);
      assert.equal(field.visible, name !== 'wall_length', name);
      assert.equal(binding.role, 'reference', name);
      assert.equal(binding.system, true, name);
      assert.equal(binding.routable, undefined, name);
    }
  const order = (node) => nodes[node].fields.map((field) => field.originalDataName);
  const after = (node, name) => order(node)[order(node).indexOf(name) + 1];
  assert.equal(after('rooms', 'room_structural_clear_height'), 'room_area');
  assert.equal(after('rooms', 'room_area'), 'room_perimeter');
  assert.equal(after('walls', 'wall_label'), 'wall_face_length');
  assert.equal(after('physical_walls', 'wall_end_y'), 'wall_length');
  // Only on their own rows: a room's wall row doesn't copy the wall's axis length.
  assert.equal(entry('walls', 'wall_length'), undefined);
});

test('area in m² or ft², lengths in m or ft; labels and notes translated', () => {
  const field = (node, name) => entry(node, name).field;
  for (const [system, length, area, shown] of [
    ['si', 'm', 'm²', 15],
    ['imperial', 'ft', 'ft²', 161.5],
  ]) {
    const presentation = createBuildingPlanPresentation({
      metadata: [meta],
      measurementSystem: system,
    });
    const label = (node, name) => presentation.field(field(node, name)).label;
    assert.equal(label('rooms', 'room_area'), `Area [${area}]`);
    assert.equal(label('rooms', 'room_perimeter'), `Perimeter [${length}]`);
    assert.equal(label('walls', 'wall_face_length'), `Length [${length}]`);
    assert.equal(presentation.toDisplay(field('rooms', 'room_area'), 15), shown);
  }
  const si = createBuildingPlanPresentation({ metadata: [meta] });
  assert.equal(si.toDisplay(field('rooms', 'room_area'), 12.3456), 12.35);
  assert.equal(si.toDisplay(field('rooms', 'room_perimeter'), 14.12345), 14.123);
  const SHOWN = [
    ['rooms', 'room_area'],
    ['rooms', 'room_perimeter'],
    ['walls', 'wall_face_length'],
  ];
  for (const [locale, words] of [
    ['fr', ['Surface', 'Périmètre', 'Longueur']],
    ['it', ['Superficie', 'Perimetro', 'Lunghezza']],
    ['es', ['Superficie', 'Perímetro', 'Longitud']],
  ]) {
    const presentation = createBuildingPlanPresentation({ metadata: [meta], locale });
    for (const [i, [node, name]] of SHOWN.entries()) {
      const shown = presentation.field(field(node, name));
      assert.equal(shown.label.replace(/ \[.*\]$/, ''), words[i], `${locale} ${name}`);
      assert.ok(field(node, name).description, name);
      assert.notEqual(shown.description, field(node, name).description, `${locale} ${name}`);
    }
  }
});

test("a room's and a room's wall entry show their measures; the fields core writes and hides stay hidden", () => {
  // Found on the test page (2026-12-12): web, mobile and the CLI preview hide a field core says
  // it manages, and core said so for every field it writes. Shown measures are not managed.
  const { record } = saved();
  const editor = createBuildingPlanEditor({ meta, record });
  const firstPath = (key) => {
    const walk = (row, path) => {
      for (const [name, rows] of Object.entries(row.repeatable || {}))
        for (const child of rows) {
          const here = [...path, { key: name, id: child.id }];
          if (name === key) return here;
          const found = walk(child, here);
          if (found) return found;
        }
      return null;
    };
    return walk(editor.getRecord(), []);
  };
  const managed = (node, name) =>
    Boolean(
      editor.fieldState(firstPath(nodes[node].preferredKey), entry(node, name).dataName)?.managed
    );
  assert.equal(managed('rooms', 'room_area'), false);
  assert.equal(managed('rooms', 'room_perimeter'), false);
  assert.equal(managed('walls', 'wall_face_length'), false);
  for (const [node, name] of [
    ['rooms', 'room_id'],
    ['rooms', 'room_vertices'],
    ['rooms', 'room_model'],
    ['walls', 'wall_face_wall_label'],
    ['physical_walls', 'wall_length'],
  ])
    assert.equal(managed(node, name), true, name);
});
