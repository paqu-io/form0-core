import assert from 'node:assert/strict';
import test from 'node:test';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  buildFormRecordSnapshot,
  createStructuredRecord,
  expandBuildingPlanSchema,
  exportBuildingPlan,
  exportBuildingPlanGeometry,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { newFreeWallFace } from '../src/building-plan/free-wall-lines.js';
import { pointInPolygon } from '../src/building-plan/geometry.js';
import { applied, example } from './helpers/building-plan-bands.js';

function serialize(schema, values, fieldKeyMode = 'prefer-key') {
  const { schema: expanded } = expandBuildingPlanSchema(schema);
  const elements = expanded.form.elements;
  return createStructuredRecord(values, elements, { originalElements: elements, fieldKeyMode });
}

test('both public exports decode canonical records in either key mode', () => {
  const fixture = createBuildingPlanExample();
  const { schema: expanded } = expandBuildingPlanSchema(fixture.schema);
  const outputs = ['prefer-key', 'data-name'].map((mode) => {
    const record = serialize(fixture.schema, fixture.record, mode);
    const before = JSON.stringify(record);
    const full = exportBuildingPlan({ schema: fixture.schema, record });
    const compact = exportBuildingPlanGeometry({ schema: expanded, record });
    assert.equal(JSON.stringify(record), before);
    const decoded = readBuildingPlanRecord({
      meta: fixture.meta,
      record: buildFormRecordSnapshot(expanded, record),
    });
    const { source, ...snapshot } = full;
    assert.equal(source.sectionKey, 'plan');
    assert.deepEqual(
      {
        ...snapshot,
        floors: snapshot.floors.map(({ wallJunctions, walls, ...floor }) => ({
          ...floor,
          walls: walls.map(({ footprints, ...wall }) => wall),
        })),
      },
      decoded
    );
    const [floor] = compact.floors;
    const wall = floor.walls.find((candidate) => candidate.name === 'W3.1');
    assert.equal(wall.thickness, 0.2);
    assert.equal(wall.height, 3);
    assert.equal(wall.attributes.material, 'Masonry');
    assert.equal(wall.openings.length, 1);
    const [door] = wall.openings;
    assert.equal(door.segmentId, wall.axis.id);
    assert.equal(door.offset, 0.5);
    assert.equal(door.width, 0.9);
    assert.equal(door.height, 2);
    assert.ok(wall.footprints.some((polygon) => pointInPolygon({ x: 4, y: 3.1 }, polygon)));
    const faces = floor.rooms.flatMap((room) =>
      room.faces.filter((face) => face.wallId === wall.id)
    );
    assert.equal(new Set(faces.map((face) => face.sideId)).size, 2);
    assert.deepEqual(floor.wallJunctions, full.floors[0].wallJunctions);
    // The shared wall meets the rooms' own walls in line at both ends (x 3 and x 5).
    const collinear = floor.wallJunctions.filter(
      (junction) =>
        junction.axisIntersection === null && junction.walls.some((ref) => ref.wallId === wall.id)
    );
    assert.deepEqual(
      collinear.map((junction) => junction.contact).sort((p, q) => p.x - q.x),
      [
        { x: 3, y: 3.1 },
        { x: 5, y: 3.1 },
      ]
    );
    assert.ok(JSON.stringify(compact).length < JSON.stringify(full).length);
    return compact;
  });
  assert.deepEqual(...outputs);
});

test('compact geometry keeps room structure, hosted placements and end-to-face junctions', () => {
  const t = example();
  const roomId = t.floor().rooms[0].id;
  const host = t.wall('W1');
  const add = (collection, element) => {
    const result = t.apply({ type: 'create_element', roomId, collection, element, values: {} });
    applied(result);
    return result.created.id;
  };
  const free = t.apply({
    type: 'create_wall',
    roomId,
    vertices: newFreeWallFace(
      [
        { x: 3.5, y: 0 },
        { x: 3.5, y: 1.5 },
      ],
      0.2
    ),
    values: {},
  });
  applied(free);
  const freeWallId = free.created.id;
  const columnId = add('columns', { position: { x: 1, y: 1 }, width: 0.3, height: 0.4 });
  const beamId = add('beams', {
    start: { x: 1, y: 1 },
    end: { x: 1, y: 2 },
    width: 0.2,
    height: 0.3,
  });
  applied(t.window('W1', 0.5, 0.9, 1.1, 'Window'));
  applied(
    t.apply({
      type: 'create_opening',
      kind: 'beam',
      wallId: host.id,
      offset: 0.25,
      length: 1.5,
      width: 0.2,
      depth: 0.25,
      underside: 2.2,
      values: {},
    })
  );
  const { schema, meta } = t.f;
  const record = serialize(
    schema,
    writeBuildingPlanRecord({ meta, plan: t.session.getSnapshot() })
  );
  const [floor] = exportBuildingPlanGeometry({ schema, record }).floors;
  const room = floor.rooms.find((candidate) => candidate.id === roomId);
  const wall = floor.walls.find((candidate) => candidate.id === host.id);
  const junction = floor.wallJunctions.find((entry) =>
    entry.walls.some((ref) => ref.wallId === freeWallId)
  );
  assert.deepEqual(junction.contact, { x: 3.5, y: 0 });
  assert.deepEqual(junction.axisIntersection, { x: 3.5, y: -0.1 });
  assert.deepEqual(
    junction.walls.map(({ wallId, station }) => [wallId, station]),
    [
      [host.id, 3.5],
      [freeWallId, 0],
    ]
  );
  assert.deepEqual(
    room.columns.map(({ id, center, width, depth, height }) => ({
      id,
      center,
      width,
      depth,
      height,
    })),
    [{ id: columnId, center: { x: 1, y: 1 }, width: 0.3, depth: 0.4, height: 3 }]
  );
  assert.deepEqual(
    room.beams.map(({ id, start, end, depth }) => ({ id, start, end, depth })),
    [{ id: beamId, start: { x: 1, y: 1 }, end: { x: 1, y: 2 }, depth: 0.3 }]
  );
  assert.equal(wall.openings[0].sillHeight, 0.9);
  assert.equal(wall.beams[0].underside, 2.2);
  assert.equal(wall.beams[0].segmentId, wall.axis.id);
});

test('a selected plan inside a repeatable exports one owning record', () => {
  const fixture = createBuildingPlanExample();
  const schema = {
    form: {
      elements: [
        {
          type: 'RepeatableSection',
          key: 'visits',
          data_name: 'visits',
          elements: fixture.schema.form.elements,
        },
        { ...fixture.schema.form.elements[0], key: 'another', data_name: 'another' },
      ],
    },
  };
  const record = {
    id: 'survey',
    form_values: {
      visits: [
        { id: 'visit-1', form_values: fixture.stored.form_values },
        { id: 'visit-2', form_values: fixture.stored.form_values },
      ],
    },
  };
  assert.throws(() => exportBuildingPlan({ schema, record }), /sectionKey/);
  assert.throws(() => exportBuildingPlan({ schema, record, sectionKey: 'plan' }), /ownerId/);
  const plan = exportBuildingPlanGeometry({
    schema,
    record,
    sectionKey: 'plan',
    ownerId: 'visit-2',
  });
  assert.equal(plan.source.ownerId, 'visit-2');
  assert.equal(plan.source.recordId, 'survey');
  assert.equal(plan.floors[0].walls.length, 9);
  assert.deepEqual(exportBuildingPlan({ schema, record, sectionKey: 'another' }).floors, []);
});

test('room beams export their cut ends without adding footprints to the saved record', () => {
  for (const [start, end, ends] of [
    [{ x: 1, y: 1 }, { x: 5, y: 2 }, [{ axis: 'x', value: 5, count: 2 }]],
    [{ x: 0, y: 1 }, { x: 4, y: 2 }, [{ axis: 'x', value: 0, count: 2 }]],
    [
      { x: 1, y: 1 },
      { x: 5, y: 3 },
      [
        { axis: 'x', value: 5, count: 2 },
        { axis: 'y', value: 3, count: 2 },
      ],
    ],
    [{ x: 1, y: 1 }, { x: 4, y: 2 }, []],
  ]) {
    const t = example();
    applied(
      t.apply({
        type: 'create_element',
        roomId: t.floor().rooms[0].id,
        collection: 'beams',
        element: { start, end, width: 0.2, height: 0.3 },
        values: { beam_underside: 2.5 },
      })
    );
    const { schema, meta } = t.f;
    const snapshot = t.session.getSnapshot();
    const record = serialize(schema, writeBuildingPlanRecord({ meta, plan: snapshot }));
    const before = structuredClone(record);
    const full = exportBuildingPlan({ schema, record });
    const compact = exportBuildingPlanGeometry({ schema, record });
    const fullBeam = full.floors[0].rooms[0].beams[0];
    const beam = compact.floors[0].rooms[0].beams[0];
    assert.deepEqual(beam.footprints, fullBeam.footprints);
    assert.equal(beam.footprints.length, 1);
    const [polygon] = beam.footprints;
    assert.ok(polygon.length >= 4);
    for (const { x, y } of polygon) {
      assert.ok(x >= -1e-9 && x <= 5 + 1e-9);
      assert.ok(y >= -1e-9 && y <= 3 + 1e-9);
    }
    for (const { axis, value, count } of ends)
      assert.equal(polygon.filter((p) => Math.abs(p[axis] - value) < 1e-9).length, count);
    assert.deepEqual(record, before);
    assert.ok(!Object.hasOwn(snapshot.floors[0].rooms[0].beams[0], 'footprints'));
  }
});

test('an unknown thickness retains the wall axis and door with no inferred material contacts', () => {
  const t = example();
  const wallId = t.wall('W3.1').id;
  applied(t.apply({ type: 'set_property', wallId, property: 'wall_thickness', value: null }));
  const { schema, meta } = t.f;
  const record = serialize(
    schema,
    writeBuildingPlanRecord({ meta, plan: t.session.getSnapshot() })
  );
  const [floor] = exportBuildingPlanGeometry({ schema, record }).floors;
  const wall = floor.walls.find((candidate) => candidate.id === wallId);
  assert.equal(wall.thickness, null);
  assert.equal(wall.openings[0].segmentId, wall.axis.id);
  assert.deepEqual(wall.footprints, []);
  assert.ok(
    !floor.wallJunctions.some((junction) => junction.walls.some((ref) => ref.wallId === wallId))
  );
});
