import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  createBuildingPlanPresentation,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  getBuildingPlanProblems,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanSnapshot } from '../src/building-plan/model.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { applied, example as bands } from './helpers/building-plan-bands.js';

// The refusals unit (aligned 2026-12-16): a refusal keeps its English `message` and, when it names
// something or gives a value, carries its sentence (`text`, with {placeholders}) and the parts it
// names (`params`), so core says it again in the plan's language and the form's units where it
// leaves core. Values as the thickness field shows them; a distance as the canvas writes lengths;
// rooms by their name, told apart by position when two share it. The plan's problems give their
// heights (bands 4a's agreement). The Shared wall note words its rooms in the plan's language.

const IMPERIAL = { measurementSystem: 'imperial' };
const meta = expandBuildingPlanSchema({
  form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
}).buildingPlanMeta[0];

const conflict = (result) => {
  assert.equal(result.status, 'conflict', JSON.stringify(result));
  return result.issues[0];
};

/** The example on a session in `options`' language and units. */
function example(options = {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `r-${++serial}`,
    ...options,
  });
  const floor = () => session.getSnapshot().floors[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  return { f, session, floor, apply };
}

/** Room A (0, 0)-(5, 3) on a floor of exterior 0.2 and interior 0.4 walls (G20's fixture). */
function facing(options = {}) {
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
  const apply = (operation) => session.apply({ floorId, ...operation });
  assert.equal(
    apply({ type: 'create_room', rectangle: { x: 0, y: 0, width: 5, height: 3 } }).status,
    'applied'
  );
  return { session, floorId, apply };
}

test('a refusal keeps its English and carries its sentence and what it names', () => {
  const t = example();
  const issue = conflict(t.apply({ type: 'split_face', faceId: t.f.faceA, offset: 1 }));
  assert.equal(
    issue.message,
    'This cut crosses Shared door. Choose an opening edge or another position.'
  );
  assert.equal(
    issue.text,
    'This cut crosses {opening}. Choose an opening edge or another position.'
  );
  assert.equal(issue.params.opening.kind, 'opening');
});

test("the facing walls' overlap: the distance as the canvas writes lengths, in the form's units", () => {
  const room = { type: 'create_room', rectangle: { x: 2, y: 3.3, width: 2, height: 3 } };
  assert.equal(
    conflict(facing().apply(room)).message,
    'W5 would overlap W3 by 0.10 m. Move it at least 0.10 m further away, or close enough to share the wall.'
  );
  assert.equal(
    conflict(facing(IMPERIAL).apply(room)).message,
    'W5 would overlap W3 by 3 15/16". Move it at least 3 15/16" further away, or close enough to share the wall.'
  );
});

test("Rejoin's two thicknesses as the thickness field shows them, in imperial", () => {
  const t = example(IMPERIAL);
  const cut = t.apply({ type: 'split_face', faceId: t.f.faceA, offset: 1.5 }).created.id;
  const other = t
    .floor()
    .rooms[0].faces.find(
      (face) => face.lineage?.editingOriginFaceId === t.f.faceA && face.id !== t.f.faceA
    );
  t.apply({ type: 'set_property', faceId: other.id, property: 'wall_thickness', value: 0.3 });
  assert.match(
    conflict(t.apply({ type: 'rejoin_cut', cutId: cut })).message,
    /have different thicknesses \((7\.9 in and 11\.8 in|11\.8 in and 7\.9 in)\)/
  );
});

test("the plan's problems give their heights, in the form's units", () => {
  const metric = bands();
  applied(metric.answer('lintel'));
  applied(
    metric.keep(
      metric.floorValues({ floor_lintel_band_underside: 1.9, floor_lintel_band_depth: 0.25 })
    )
  );
  const plan = metric.session.getSnapshot();
  assert.deepEqual(
    getBuildingPlanProblems(plan, metric.f.floorId).map((problem) => problem.message),
    ["Shared door's head (2 m) is above Lintel band's underside (1.9 m)."]
  );
  assert.deepEqual(
    getBuildingPlanProblems(plan, metric.f.floorId, IMPERIAL).map((problem) => problem.message),
    ["Shared door's head (6.56 ft) is above Lintel band's underside (6.23 ft)."]
  );
  // The canvas snapshot's problems, in the canvas's units.
  const record = writeBuildingPlanRecord({ meta: metric.f.meta, plan });
  const controller = new BuildingPlanCanvasController({
    meta: metric.f.meta,
    readRecord: () => record,
    writeRecord: () => {},
    ...IMPERIAL,
  });
  assert.deepEqual(
    controller.getSnapshot().problems.map((problem) => problem.message),
    ["Shared door's head (6.56 ft) is above Lintel band's underside (6.23 ft)."]
  );
});

test("a window over a band gives its sill, two bands the lower one's top, a band its wall's height", () => {
  const t = bands();
  applied(t.answer('sill'));
  applied(t.window('W1', 0.5, 0.9, 1.2, 'Window 1'));
  applied(t.keep(t.floorValues({ floor_sill_band_underside: 0.8, floor_sill_band_depth: 0.2 })));
  assert.deepEqual(
    t.problems().map((problem) => problem.message),
    ["Window 1's sill (0.9 m) is below Sill band's top (1 m)."]
  );
  const s = bands();
  applied(s.answer('ring'));
  applied(s.answer('lintel'));
  applied(s.floorValues({ floor_lintel_band_underside: 2.6, floor_lintel_band_depth: 0.25 }));
  const [overlap] = s.problems();
  assert.match(overlap.message, /^Lintel band's top \(2\.85 m\) is above Ring beam's underside/);
  const a = bands();
  applied(a.answer('lintel'));
  applied(a.floorValues({ floor_lintel_band_underside: 3.4 }));
  assert.equal(
    a.problems()[0].message,
    "Lintel band's top (3.55 m) is above its wall's height (3 m)."
  );
});

/** An editor on the example (two Bedrooms sharing W3) in `locale`, its second room renamed. */
function sharedWall(locale, secondName) {
  const f = createBuildingPlanExample();
  let record = f.record;
  if (secondName !== undefined) {
    const session = createBuildingPlanSession({
      snapshot: f.snapshot,
      properties: f.meta.properties,
    });
    const floor = session.getSnapshot().floors[0];
    const other = secondName ? [{ value: secondName, label: secondName }] : [];
    session.apply({
      type: 'set_values',
      floorId: floor.id,
      nodeKey: 'rooms',
      roomId: floor.rooms[1].id,
      elementId: floor.rooms[1].id,
      values: { room_name: { choice: [], other } },
    });
    record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  }
  const editor = createBuildingPlanEditor({ meta: f.meta, record, locale });
  const key = (nodeKey) => f.meta.repeatablesByNodeKey[nodeKey].preferredKey;
  const height = f.meta.repeatablesByNodeKey.walls.fields.find(
    (entry) => entry.binding?.property === 'wall_height'
  ).dataName;
  const floorRow = editor.getRecord().repeatable[key('floors')][0];
  const roomRow = floorRow.repeatable[key('rooms')][0];
  const states = roomRow.repeatable[key('walls')].map((row) =>
    editor.fieldState(
      [
        { key: key('floors'), id: floorRow.id },
        { key: key('rooms'), id: roomRow.id },
        { key: key('walls'), id: row.id },
      ],
      height
    )
  );
  const state = states.find((entry) => entry.sharedWith.length);
  return createBuildingPlanPresentation({ locale }).fieldNote(state);
}

test("the Shared wall note names its rooms in the plan's language", () => {
  // Two Bedrooms: told apart by position, the name as its field shows it.
  assert.deepEqual(sharedWall('fr'), {
    title: 'Partagé avec Chambre (pièce 2)',
    body: 'Ce mur sépare les deux pièces : une valeur saisie ici s’applique aussi à Chambre (pièce 2).',
  });
  // A room without a name, by its position; a typed name as typed.
  assert.equal(sharedWall('fr', '').title, 'Partagé avec Pièce 2');
  assert.equal(sharedWall('it', 'Cucina').title, 'Condivisa con Cucina');
  assert.equal(sharedWall('es').title, 'Compartido con Dormitorio (habitación 2)');
});
