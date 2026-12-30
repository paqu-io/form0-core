import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanRecordSession,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  getBuildingPlanProblems,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanSnapshot } from '../src/building-plan/model.js';
import { buildingPlanQuestionWords } from '../src/building-plan/question-words.js';
import {
  buildingPlanIssueWords,
  openingPart,
  roomPart,
  valuePart,
} from '../src/building-plan/refusal-words.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { applied, example as bands } from './helpers/building-plan-bands.js';

// The refusals unit (aligned 2026-12-16): refusals and the plan's problems in the plan's
// language and the form's units, wherever they leave core: the session, the record session (a
// value typed in an entry), the canvas (its reports and its problems, said again when its
// language changes). French elides "de" and "que" before a name or a value that starts with a
// vowel, in the questions too.

const meta = expandBuildingPlanSchema({
  form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
}).buildingPlanMeta[0];

const conflict = (result) => {
  assert.equal(result.status, 'conflict', JSON.stringify(result));
  return result.issues[0].message;
};

/** Room A (0, 0)-(5, 3), exterior walls 0.2 and interior 0.4 (G20's), and a room too close. */
function facingOverlap(options) {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: createBuildingPlanSnapshot(),
    properties: meta.properties,
    createId: () => `f-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true },
    ...options,
  });
  const floorId = session.apply({
    type: 'create_floor',
    values: { floor_exterior_wall_thickness: 0.2, floor_interior_wall_thickness: 0.4 },
  }).created.id;
  const room = (rectangle) => session.apply({ floorId, type: 'create_room', rectangle });
  assert.equal(room({ x: 0, y: 0, width: 5, height: 3 }).status, 'applied');
  return conflict(room({ x: 2, y: 3.3, width: 2, height: 3 }));
}

test("the session refuses in the plan's language, a distance in the form's units", () => {
  assert.equal(
    facingOverlap({ locale: 'fr' }),
    'W5 chevaucherait W3 de 0,10 m. Éloignez-le d’au moins 0,10 m, ou rapprochez-le assez pour partager le mur.'
  );
  assert.equal(
    facingOverlap({ locale: 'es', measurementSystem: 'imperial' }),
    'W5 se solaparía con W3 en 3 15/16". Aléjalo al menos 3 15/16", o acércalo lo suficiente para compartir el muro.'
  );
});

test('a value typed in an entry is refused in its language', () => {
  // The band row's name is given in the editor's language when it's created, as rooms' are.
  const t = bands(undefined, { locale: 'it' });
  applied(t.answer('lintel'));
  const record = writeBuildingPlanRecord({ meta: t.f.meta, plan: t.session.getSnapshot() });
  const session = createBuildingPlanRecordSession({ meta: t.f.meta, record, locale: 'it' });
  const nodes = t.f.meta.repeatablesByNodeKey;
  const floorRow = session.getRecord().repeatable[nodes.floors.preferredKey][0];
  const room = floorRow.repeatable[nodes.rooms.preferredKey][0];
  const face = room.repeatable[nodes.walls.preferredKey].find(
    (row) => (row.repeatable?.[nodes.face_beams.preferredKey] || []).length
  );
  const band = face.repeatable[nodes.face_beams.preferredKey][0];
  const edited = structuredClone(band);
  edited.values[nodes.face_beams.fieldsByOriginalDataName.wall_beam_underside.dataName] = 3.5;
  const result = session.applyRow({
    path: [
      { key: nodes.floors.preferredKey, id: floorRow.id },
      { key: nodes.rooms.preferredKey, id: room.id },
      { key: nodes.walls.preferredKey, id: face.id },
      { key: nodes.face_beams.preferredKey, id: band.id },
    ],
    editedRow: edited,
    initialRow: band,
    scopeId: session.beginScope({ id: 'band' }).scopeId,
  });
  assert.equal(conflict(result), 'Fascia architravi supererebbe la sommità della sua parete.');
});

test('the canvas reports refusals in its language and says its problems again when it changes', async () => {
  const f = createBuildingPlanExample();
  let reported = [];
  const canvas = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => f.record,
    writeRecord: () => {},
    reportIssues: (issues) => (reported = issues),
    locale: 'es',
  });
  await canvas.splitWall(f.faceA, { offset: 1 });
  assert.deepEqual(
    reported.map((issue) => issue.message),
    ['Esta división cruza Shared door. Elige un borde de la abertura u otra posición.']
  );

  const t = bands(undefined, { locale: 'fr' });
  applied(t.answer('lintel'));
  applied(
    t.keep(t.floorValues({ floor_lintel_band_underside: 1.9, floor_lintel_band_depth: 0.25 }))
  );
  const plan = t.session.getSnapshot();
  assert.deepEqual(
    getBuildingPlanProblems(plan, t.f.floorId, { locale: 'fr' }).map((entry) => entry.message),
    ['Le haut de Shared door (2 m) est au-dessus de la sous-face de Bandeau de linteau (1,9 m).']
  );
  const record = writeBuildingPlanRecord({ meta: t.f.meta, plan });
  const controller = new BuildingPlanCanvasController({
    meta: t.f.meta,
    readRecord: () => record,
    writeRecord: () => {},
    locale: 'fr',
  });
  const problem = () => controller.getSnapshot().problems.map((entry) => entry.message);
  assert.deepEqual(problem(), [
    'Le haut de Shared door (2 m) est au-dessus de la sous-face de Bandeau de linteau (1,9 m).',
  ]);
  // Said again in the canvas's new language and units; a name given at creation stays.
  controller.setLocale('it');
  controller.setMeasurementSystem('imperial');
  assert.deepEqual(problem(), [
    `La sommità di Shared door (6' 6 3/4") è sopra l’intradosso di Bandeau de linteau (6' 2 13/16").`,
  ]);
});

test('French elides "de" and "que" before a vowel, in refusals and in questions', () => {
  const words = buildingPlanIssueWords({ locale: 'fr' });
  const lintel = { choice: [{ value: 'lintel', label: 'Lintel band' }], other: [] };
  assert.equal(
    words.sentence("{opening}'s head ({head}) is above {band}'s underside ({underside}).", {
      opening: openingPart({ type: 'door', values: {} }),
      band: openingPart({ type: 'beam', values: { wall_beam_band: lintel } }),
      head: valuePart(2, 'wall_height'),
      underside: valuePart(1.9, 'wall_height'),
    }),
    'Le haut d’une porte (2 m) est au-dessus de la sous-face de Bandeau de linteau (1,9 m).'
  );
  const typed = { choice: [], other: [{ value: 'Entrée', label: 'Entrée' }] };
  const entrance = { values: { room_name: typed } };
  assert.equal(
    words.sentence(
      'The wall would leave a gap too narrow for a wall against another wall of {room}. Edit the portion next to it first.',
      { room: roomPart(entrance, [entrance]) }
    ),
    'Le mur laisserait un espace trop étroit pour un mur contre un autre mur d’Entrée. Modifiez d’abord la partie voisine.'
  );
  const question = buildingPlanQuestionWords({ locale: 'fr' });
  assert.equal(question.say("{name}'s values", { name: 'Entrée' }), 'Valeurs d’Entrée');
  assert.equal(question.say("{name}'s values", { name: 'Chambre' }), 'Valeurs de Chambre');
  // Only French: "di Entrata" stays.
  assert.equal(
    buildingPlanQuestionWords({ locale: 'it' }).say("{name}'s values", { name: 'Entrata' }),
    'Valori di Entrata'
  );
});
