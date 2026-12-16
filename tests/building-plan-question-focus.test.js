import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanEditor,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  settleBuildingPlanQuestions,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { buildingPlanFootprints } from '../src/building-plan/footprints.js';
import { createUIRequestRegistry } from '../src/utilities/ui-requests.js';
import { buildingPlanQuestionFocus } from '../src/building-plan/question-focus.js';
import { derivedSession, plastered, room } from './helpers/derived-session.js';
import { fixture } from './helpers/building-plan-reconciliation.js';
import { sharedFacePair } from './helpers/building-plan-v2.js';
import { applied, example } from './helpers/building-plan-bands.js';

// G34 (decided 2026-12-15): a plan question names walls and openings the person answering must
// find on the canvas. Each question carries them in `focus.marks`, as the question writes them:
// what the edit keeps ('kept', drawn in blue, its outline from the plan after the edit) and what
// goes ('removed', dashed red, its outline from the plan before it), with the point its label
// sits on, on the outline's edge away from the rooms, and that side's direction. Metres.

const pending = (result) => {
  assert.equal(result.status, 'pending', JSON.stringify(result.issues));
  return result.uiOperations[0].params;
};
const named = (question) =>
  question.focus.marks.map(({ kind, id, label, state }) => [kind, id, label, state]);
const markOf = (question, id) => question.focus.marks.find((mark) => mark.id === id);
const wallPolygons = (floor, id) =>
  buildingPlanFootprints(floor, 1).wallFootprints.find((entry) => entry.id === id).polygons;
const openingPolygons = (floor, id) => [
  buildingPlanFootprints(floor, 1).physicalOpenings.find((entry) => entry.id === id).polygon,
];
const rounded = (point) => ({
  x: Math.round(point.x * 1000) / 1000,
  y: Math.round(point.y * 1000) / 1000,
});

/** Room A 5 by 3 and a room under its left 3 m: A narrowed 2 m from the right leaves W3. */
function narrowedOffW3() {
  const f = derivedSession();
  f.apply({ type: 'create_room', rectangle: { x: 0, y: 3.2, width: 3, height: 3 } });
  const wall = (label) => f.floor().walls.find((entry) => entry.autoLabel === label);
  const faceOn = (label) =>
    room(f.floor(), f.roomA).faces.find((face) => face.wallId === wall(label).id).id;
  f.apply({
    type: 'set_property',
    faceId: faceOn('W3'),
    property: 'wall_plaster_thickness',
    value: 0.015,
  });
  const right = room(f.floor(), f.roomA).faces.find((face) => {
    const { start, end } = f.floor().walls.find((entry) => entry.id === face.wallId).segments[0];
    return Math.abs(start.x - end.x) < 1e-9 && start.x > 4;
  });
  const narrow = () =>
    f.session.apply({ floorId: f.floorId, type: 'resize_face', faceId: right.id, distance: -2 });
  return { ...f, wall, narrow };
}

test('a wall the edit removes: named removed, its outline before the edit, its label outside', () => {
  const f = narrowedOffW3();
  const before = f.floor();
  const w3 = f.wall('W3');
  const question = pending(f.narrow());
  assert.deepEqual(named(question), [['wall', w3.id, 'W3', 'removed']]);
  // The floor it is about: the host asks on the canvas showing it.
  assert.equal(question.focus.floorId, f.floorId);
  const mark = markOf(question, w3.id);
  assert.equal(mark.floorId, f.floorId);
  assert.deepEqual(mark.polygons, wallPolygons(before, w3.id));
  // On W3's edge away from room A (the outside, below it), at its middle.
  assert.deepEqual(rounded(mark.tag.at), { x: 4, y: 3.2 });
  assert.deepEqual(rounded(mark.tag.normal), { x: 0, y: 1 });
});

/** The survey's layout (`building-plan-cap-answers.test.js`): W7.1 buried under W2's end. */
function buriedStrip() {
  const f = derivedSession({ exterior: 0.3, interior: 0.12 });
  const add = (rectangle) => f.apply({ type: 'create_room', rectangle }).created.id;
  const kitchen = add({ x: 5.12, y: 0, width: 3, height: 3 });
  add({ x: 0, y: 3.12, width: 4.5, height: 3.5 });
  const bathroom = add({ x: 4.62, y: 3.12, width: 3.5, height: 3.5 });
  const facing = (...ids) =>
    f.floor().walls.filter((wall) => ids.every((id) => wall.sides.some((s) => s.roomId === id)));
  const answer = (roomId, wall, thickness) => {
    const faceId = room(f.floor(), roomId).faces.find((face) => face.wallId === wall.id).id;
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster', value: plastered });
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster_thickness', value: thickness });
  };
  const [kb] = facing(kitchen, bathroom);
  answer(bathroom, kb, 0.035);
  answer(kitchen, kb, 0.015);
  const right = () =>
    room(f.floor(), f.roomA).faces.find((face) => {
      const { start, end } = f.floor().walls.find((wall) => wall.id === face.wallId).segments[0];
      return Math.abs(start.x - end.x) < 1e-9 && start.x > 4;
    });
  const resize = (distance) =>
    f.session.apply({ floorId: f.floorId, type: 'resize_face', faceId: right().id, distance });
  assert.equal(resize(0.5).status, 'applied');
  const minX = (wall) => Math.min(wall.segments[0].start.x, wall.segments[0].end.x);
  const strip = facing(f.roomA, bathroom).find((wall) => minX(wall) > 5.05);
  answer(bathroom, strip, 0.015);
  return { ...f, strip, narrow: () => resize(-0.5) };
}

test('a buried wall and the wall it lies in: removed and kept, in the order the question names them', () => {
  const f = buriedStrip();
  const before = f.floor();
  const question = pending(f.narrow());
  assert.equal(question.title, 'W7.1 inside W2');
  const removed = f.session.resolveUIRequest(question.requestId, { value: 'remove-walls' });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  const w2 = f.floor().walls.find((wall) => wall.autoLabel === 'W2');
  assert.deepEqual(named(question), [
    ['wall', f.strip.id, 'W7.1', 'removed'],
    ['wall', w2.id, 'W2', 'kept'],
  ]);
  assert.deepEqual(markOf(question, f.strip.id).polygons, wallPolygons(before, f.strip.id));
  assert.deepEqual(markOf(question, w2.id).polygons, wallPolygons(f.floor(), w2.id));
});

test('Review wall changes names the wall whose values change, kept (G32)', () => {
  const f = fixture(0.5, 0.2, { sharedWallDrag: 'move_wall' });
  f.domain.setEditingPolicy({ inheritedChangePolicy: 'ask', sharedWallDrag: 'move_wall' });
  const faceId = sharedFacePair(f.domain.getSnapshot().floors[0])[0];
  const question = pending(
    f.domain.apply({ type: 'resize_face', floorId: f.floorId, faceId, distance: -0.3 })
  );
  assert.match(question.message, /^W8\.1 \(part of W8\)/);
  assert.equal(f.domain.resolveUIRequest(question.requestId, { value: 'apply' }).status, 'applied');
  const after = f.domain.getSnapshot().floors[0];
  const w81 = after.walls.find((wall) => wall.autoLabel === 'W8.1');
  assert.deepEqual(named(question), [['wall', w81.id, 'W8.1', 'kept']]);
  assert.deepEqual(markOf(question, w81.id).polygons, wallPolygons(after, w81.id));
});

test('Shared wall: choose one value names the shared wall, kept', async () => {
  const meta = expandBuildingPlanSchema({
    form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
  }).buildingPlanMeta[0];
  const nodes = meta.repeatablesByNodeKey;
  const session = createBuildingPlanSession({ properties: meta.properties });
  const floorId = session.apply({
    type: 'create_floor',
    values: {
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
    },
  }).created.id;
  for (const x of [0, 4.2])
    session.apply({ type: 'create_room', floorId, rectangle: { x, y: 0, width: 4, height: 3 } });
  const editor = createBuildingPlanEditor({
    meta,
    editingPolicy: { copyCustomAnswersAutomatically: true },
    record: writeBuildingPlanRecord({ meta, plan: session.getSnapshot() }),
  });
  const floorRow = editor.getRecord().repeatable[nodes.floors.preferredKey][0];
  const floorPath = [{ key: nodes.floors.preferredKey, id: floorRow.id }];
  editor.openRow({ path: floorPath, scopeId: 'floor' });
  const row = floorRow.repeatable[nodes.rooms.preferredKey][0];
  const name = nodes.rooms.fieldsByOriginalDataName.room_structural_clear_height.dataName;
  editor.openRow({
    path: [...floorPath, { key: nodes.rooms.preferredKey, id: row.id }],
    scopeId: 'room',
    parentScopeId: 'floor',
  });
  const questions = [];
  await settleBuildingPlanQuestions(
    editor,
    editor.completeRow(
      'room',
      { ...row, values: { ...row.values, [name]: 2.6 } },
      {
        fieldName: name,
      }
    ),
    async (params) => {
      questions.push(params);
      return { value: params.buttons[0].id };
    }
  );
  assert.equal(questions.length, 1);
  const [question] = questions;
  assert.equal(question.title, 'Shared wall: choose one value');
  const floor = editor.getSnapshot().floors[0];
  const shared = floor.walls.find((wall) => wall.sides.every((side) => side.roomId));
  assert.match(question.message, new RegExp(`^Wall ${shared.autoLabel} is shared by`));
  assert.deepEqual(named(question), [['wall', shared.id, shared.autoLabel, 'kept']]);
});

test('Openings in the way names the openings, kept', () => {
  const t = example();
  applied(t.answer('lintel'));
  applied(t.floorValues({ floor_lintel_band_underside: 2.1, floor_lintel_band_depth: 0.25 }));
  const door = t.wall('W3.1').doors[0];
  const question = pending(t.floorValues({ floor_lintel_band_underside: 1.9 }));
  assert.equal(question.message, 'This edit runs Lintel band into 1 opening: Shared door (W3.1).');
  assert.deepEqual(named(question), [['door', door.id, 'Shared door', 'kept']]);
  assert.deepEqual(markOf(question, door.id).polygons, openingPolygons(t.floor(), door.id));
});

test('Bands with values of their own names the walls whose band goes, kept', () => {
  const t = example();
  applied(t.answer('lintel'));
  applied(t.edit('W1', 'lintel', { underside: 2.6 }));
  const w1 = t.wall('W1');
  const face = t.floor().rooms[0].faces.find((entry) => entry.wallId === w1.id);
  const question = pending(
    t.apply({
      type: 'set_property',
      property: 'wall_lintel_band',
      value: { choice: [{ value: 'no', label: 'No' }], other: [] },
      nodeKey: 'walls',
      scope: 'physical_wall',
      wallId: w1.id,
      faceId: face.id,
      activeRoomId: t.floor().rooms[0].id,
    })
  );
  assert.equal(question.title, 'Bands with values of their own');
  assert.deepEqual(named(question), [['wall', w1.id, 'W1', 'kept']]);
});

test("a question naming nothing is about the edit's floor", () => {
  const f = narrowedOffW3();
  const plan = f.session.getSnapshot();
  assert.deepEqual(
    buildingPlanQuestionFocus({ current: plan, candidate: plan, named: [], floorId: f.floorId }),
    { floorId: f.floorId, marks: [] }
  );
});

test("a plan question's focus reaches the host as a copy; an authored MESSAGEBOX has none", () => {
  const registry = createUIRequestRegistry({ createId: () => 'request-1' });
  const focus = { marks: [{ kind: 'wall', id: 'w', label: 'W1', state: 'kept' }] };
  const plan = registry.create({ title: 'Plan', buttons: ['OK'], focus }, () => null);
  assert.deepEqual(plan.params.focus, focus);
  assert.notEqual(plan.params.focus, focus);
  const authored = createUIRequestRegistry({ createId: () => 'request-2' }).create(
    { title: 'Authored', buttons: ['OK'] },
    () => null
  );
  assert.equal(Object.hasOwn(authored.params, 'focus'), false);
});
