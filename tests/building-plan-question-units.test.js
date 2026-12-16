import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  createBuildingPlanSession,
  settleBuildingPlanQuestions,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { originalFaces } from './helpers/building-plan-v2.js';
import {
  bandRemovalCase,
  buttons,
  meta,
  removedWallCase,
  reviewCase,
  sharedValueCase,
} from './helpers/question-cases.js';

// G33 (aligned 2026-12-16): a question's values in the form's measurement system, as the fields
// show them (m to 3 decimals, mm whole, ft to 2, in to 1). The session and the editor take
// `measurementSystem` beside `locale`; the canvas controller takes a locale for the door question
// it asks, and gives both to its own session. Openings in the way and the door cut name no values.

const IMPERIAL = { measurementSystem: 'imperial' };

test('walls removed, in imperial: the plaster thickness in inches', () => {
  const question = removedWallCase(IMPERIAL);
  assert.equal(
    question.message,
    "After this edit, W3 is no longer part of the plan. Its own answers go with it: Plaster thickness on Room 1's side: 0.6 in."
  );
  assert.deepEqual(buttons(question), [
    ['remove-walls', 'W3 removed, with its 0.6 in'],
    ['cancel', 'Keep the previous layout'],
  ]);
});

test('choose one value, in imperial: thicknesses in inches', () => {
  const question = sharedValueCase(IMPERIAL, 'wall_thickness', [0.2, 0.3]);
  assert.deepEqual(buttons(question), [
    ['candidate:0', 'Bedroom (room 1): 7.9 in'],
    ['candidate:1', 'Bedroom (room 2): 11.8 in'],
    ['cancel', 'Cancel edit'],
  ]);
});

test('Review wall changes, in imperial: heights in feet', () => {
  const question = reviewCase(IMPERIAL, 'height');
  assert.equal(
    question.message,
    "North's Height is shown at the new default, 8.86 ft. It was 9.84 ft."
  );
  assert.deepEqual(buttons(question), [
    ['apply', '8.86 ft, new default'],
    ['preserve', '9.84 ft, as before'],
    ['cancel', 'Cancel operation'],
  ]);
});

test('bands with values of their own, in imperial: the underside in feet', () => {
  const question = bandRemovalCase(IMPERIAL);
  assert.equal(
    question.message,
    "W1's Lintel band has values of its own (underside 8.53 ft). Remove it?"
  );
});

test('a measurement system other than si or imperial is refused, as the presentation does', () => {
  assert.throws(
    () => createBuildingPlanSession({ measurementSystem: 'metric' }),
    /measurement_system must be si or imperial/
  );
});

const nodes = meta.repeatablesByNodeKey;
const named = (label) => ({ choice: [{ value: label.toLowerCase(), label }], other: [] });

/** Two rooms side by side, 3 m high, drawn by a session in `locale`: its default names. */
function twoRooms(locale) {
  const session = createBuildingPlanSession({ properties: meta.properties, locale });
  const floorId = session.apply({
    type: 'create_floor',
    values: {
      floor_name: named('Ground floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
    },
  }).created.id;
  for (const x of [0, 4.2])
    session.apply({ type: 'create_room', floorId, rectangle: { x, y: 0, width: 4, height: 3 } });
  return { session, floorId };
}

test('the editor asks in its locale and measurement system', async () => {
  const editor = createBuildingPlanEditor({
    meta,
    editingPolicy: { copyCustomAnswersAutomatically: true },
    record: writeBuildingPlanRecord({ meta, plan: twoRooms('fr').session.getSnapshot() }),
    locale: 'fr',
    measurementSystem: 'imperial',
  });
  const floorRow = editor.getRecord().repeatable[nodes.floors.preferredKey][0];
  const floorPath = [{ key: nodes.floors.preferredKey, id: floorRow.id }];
  editor.openRow({ path: floorPath, scopeId: 'floor' });
  const row = floorRow.repeatable[nodes.rooms.preferredKey][1];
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
      { ...row, values: { ...row.values, [name]: 2.5 } },
      { fieldName: name }
    ),
    async (question) => {
      questions.push(question);
      return { cancelled: true };
    }
  );
  assert.equal(questions.length, 1);
  assert.equal(questions[0].title, 'Mur partagé : choisir une valeur');
  assert.match(
    questions[0].message,
    /^Le mur W\S+ est partagé par Pièce 1 et Pièce 2, qui donnent des valeurs différentes pour Hauteur\./
  );
  assert.deepEqual(
    questions[0].buttons.map((button) => button.label),
    ['Pièce 1 : 9,84 ft', 'Pièce 2 : 8,2 ft', 'Annuler la modification']
  );
});

/** A controller on the example's record; the door question it asks, answered Keep. */
function doorCanvas(options) {
  const f = createBuildingPlanExample();
  const record = structuredClone(f.record);
  const questions = [];
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: () => true,
    confirmOpeningRemoval: (question) => {
      questions.push(question);
      return false;
    },
    ...options,
  });
  // The Bedroom's left wall dragged onto the Shared door (G34's across case).
  const face = originalFaces(f.snapshot.floors[0].rooms[1])[3].id;
  const move = () =>
    controller.updateWall(
      face,
      controller
        .getSnapshot()
        .walls.find((wall) => wall.id === face)
        .points.map((point) => ({ ...point, x: 80 }))
    );
  return { controller, questions, move };
}

test('the canvas asks the door question in its locale, and in a new one once set', async () => {
  const italian = doorCanvas({ locale: 'it' });
  await italian.move();
  assert.equal(italian.questions[0].title, 'Shared door non fa più parte della pianta');
  assert.deepEqual(
    italian.questions[0].buttons.map((button) => button.label),
    ['Shared door rimossa', 'Mantieni la disposizione precedente']
  );
  italian.controller.dispose();

  const switched = doorCanvas();
  switched.controller.setLocale('fr');
  await switched.move();
  assert.equal(switched.questions[0].title, 'Shared door ne fait plus partie du plan');
  switched.controller.dispose();
});

test('the canvas’s own session asks in the canvas’s locale and units', async () => {
  const { session, floorId } = twoRooms('it');
  let record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  const questions = [];
  const controller = new BuildingPlanCanvasController({
    meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
    presentQuestion: async (question) => {
      questions.push(question);
      return { cancelled: true };
    },
    locale: 'it',
    measurementSystem: 'imperial',
  });
  const room = controller.getSnapshot().rooms[1];
  await controller.apply({
    type: 'set_provider',
    floorId,
    nodeKey: 'rooms',
    roomId: room.id,
    property: 'wall_height',
    fieldName: 'room_structural_clear_height',
    value: 2.5,
  });
  assert.equal(questions.length, 1);
  assert.equal(questions[0].title, 'Parete condivisa: scegli un valore');
  assert.deepEqual(
    questions[0].buttons.map((button) => button.label),
    ['Stanza 1: 9,84 ft', 'Stanza 2: 8,2 ft', 'Annulla la modifica']
  );
  controller.dispose();
});
