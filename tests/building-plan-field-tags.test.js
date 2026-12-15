import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanEditor,
  createBuildingPlanPresentation,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { TAG_TEXTS } from '../src/building-plan/presentation-tag-texts.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// A plan field's tag and source (G35, 2026-12-15), chosen in core for the web, mobile and the CLI
// preview. The tag after the label says where the field sits, in pairs: Room side / Exterior
// side, This side / Other side (a free wall), Whole wall / Shared wall. Inside the field, only
// what isn't obvious: the inherited source (Floor, Room, Wall or Form default, an empty one
// included) or Reset; a value set on the row with nothing to return to shows nothing. In the
// plan's language.

const en = createBuildingPlanPresentation();
const presentation = (locale) => createBuildingPlanPresentation({ locale });

const side = (extra = {}) => ({
  scope: 'wall_face',
  source: { mode: 'inherit', scope: 'schema' },
  ...extra,
});
const whole = (sharedWith = [], extra = {}) => ({
  scope: 'physical_wall',
  source: { mode: 'inherit', scope: 'floor' },
  sharedWith,
  ...extra,
});
const room = (name) => ({ roomId: name, name });

test('the tag names where the field sits, in pairs', () => {
  assert.equal(en.fieldTag(side()), 'Room side');
  assert.equal(en.fieldTag(side({ outside: true })), 'Exterior side');
  assert.equal(en.fieldTag(whole()), 'Whole wall');
  assert.equal(en.fieldTag(whole([room('Kitchen')])), 'Shared wall');
  // A free wall: both sides face its room; nothing shares it, so its own fields carry no tag.
  assert.equal(en.fieldTag(side({ freeWall: true })), 'This side');
  assert.equal(en.fieldTag(side({ freeWall: true, opposite: true })), 'Other side');
  assert.equal(en.fieldTag(whole([], { freeWall: true })), null);
  // A far side facing the same room is the other side, whatever the row says.
  assert.equal(en.fieldTag(side({ opposite: true })), 'Other side');
});

test('no tag where the field sits on no side', () => {
  assert.equal(en.fieldTag(null), null);
  // A room's own field following the floor (its elevation, 2026-12-13).
  assert.equal(en.fieldTag({ scope: 'node', source: { mode: 'inherit', scope: 'floor' } }), null);
  // A band row's value (bands unit 3): its source shows, no position tag.
  assert.equal(en.fieldTag(side({ untagged: true })), null);
  // A side's field with no source (not routed here).
  assert.equal(en.fieldTag({ scope: 'wall_face', source: null }), null);
});

test('inside the field: the inherited source, Reset, or nothing', () => {
  const inherited = (scope) => en.fieldSource(side({ source: { mode: 'inherit', scope } }));
  assert.deepEqual(inherited('floor'), {
    mode: 'inherit',
    label: 'Floor default',
    description: 'Inherited: Floor default',
  });
  assert.equal(inherited('room').label, 'Room default');
  // A value following its wall's (a door's field, a band's width): the wall's default.
  assert.equal(inherited('physical_wall').label, 'Wall default');
  assert.equal(inherited('wall_face').label, 'Wall default');
  // The form's default, an empty one too: the value is inherited all the same (5 a).
  assert.equal(inherited('schema').label, 'Form default');

  const own = { mode: 'override', scope: 'wall_face' };
  assert.deepEqual(en.fieldSource(side({ source: own, inheritable: true })), {
    mode: 'reset',
    label: 'Reset',
    description: 'Reset to inheritance',
  });
  // Set on the row with nothing to return to, or read-only: an ordinary field, no chip.
  assert.equal(en.fieldSource(side({ source: own, inheritable: false })), null);
  assert.equal(en.fieldSource(side({ source: own, inheritable: true }), { readOnly: true }), null);
  assert.equal(
    en.fieldSource(whole([], { source: { mode: 'override', scope: 'physical_wall' } })),
    null
  );
  assert.equal(en.fieldSource(side({ source: null })), null);
  // Read-only leaves an inherited source as it is.
  assert.equal(en.fieldSource(side(), { readOnly: true }).label, 'Form default');
});

test('a shared wall’s note names the rooms that share it, and only then', () => {
  assert.deepEqual(en.fieldNote(whole([room('Bedroom (room 2)')])), {
    title: 'Shared with Bedroom (room 2)',
    body: 'This wall stands between both rooms, so a value set here applies to Bedroom (room 2) too.',
  });
  assert.deepEqual(en.fieldNote(whole([room('Kitchen'), room('Hall'), room('Bath')])), {
    title: 'Shared with Kitchen, Hall and Bath',
    body: 'This wall stands between these rooms, so a value set here applies to Kitchen, Hall and Bath too.',
  });
  assert.equal(en.fieldNote(whole()), null);
  assert.equal(en.fieldNote(side({ sharedWith: [room('Kitchen')] })), null);
  assert.equal(en.fieldNote(whole([room('Kitchen')], { freeWall: true })), null);
});

test('in the plan’s language, the sources short', () => {
  const words = {
    fr: ['Côté pièce', 'Côté extérieur', 'Mur partagé', 'Valeur du niveau', 'Réinitialiser'],
    it: ['Lato locale', 'Lato esterno', 'Parete condivisa', 'Valore del piano', 'Ripristina'],
    es: [
      'Lado de la habitación',
      'Lado exterior',
      'Muro compartido',
      'Valor de la planta',
      'Restablecer',
    ],
  };
  for (const [locale, expected] of Object.entries(words)) {
    const p = presentation(locale);
    const own = side({ source: { mode: 'override', scope: 'wall_face' }, inheritable: true });
    assert.deepEqual(
      [
        p.fieldTag(side()),
        p.fieldTag(side({ outside: true })),
        p.fieldTag(whole([room('Cocina')])),
        p.fieldSource(whole()).label,
        p.fieldSource(own).label,
      ],
      expected,
      locale
    );
  }
  assert.equal(
    presentation('es-AR').fieldSource(side()).description,
    'Heredado: Valor del formulario'
  );
  assert.deepEqual(presentation('it').fieldNote(whole([room('Cucina'), room('Bagno')])), {
    title: 'Condivisa con Cucina e Bagno',
    body: 'Questa parete separa questi locali, quindi un valore inserito qui vale anche per Cucina e Bagno.',
  });
});

test('every word has its three translations, each source label short', () => {
  const english = Object.keys(TAG_TEXTS.fr);
  for (const language of ['it', 'es'])
    assert.deepEqual(Object.keys(TAG_TEXTS[language]).sort(), [...english].sort(), language);
  for (const language of ['fr', 'it', 'es']) {
    for (const [key, text] of Object.entries(TAG_TEXTS[language])) {
      assert.ok(text && text !== key, `${language}: ${key}`);
      // The same placeholders as the English.
      assert.deepEqual(
        text.match(/\{\w+\}/g) || [],
        key.match(/\{\w+\}/g) || [],
        `${language}: ${key}`
      );
    }
    for (const key of ['Floor default', 'Room default', 'Wall default', 'Form default'])
      assert.ok(TAG_TEXTS[language][key].length <= 22, `${language}: ${TAG_TEXTS[language][key]}`);
  }
});

/** The example with a free wall in its first Bedroom: the room's wall paths, and its fields. */
function withFreeWall() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
  });
  const floor = session.getSnapshot().floors[0];
  const result = session.apply({
    type: 'create_wall',
    floorId: floor.id,
    roomId: floor.rooms[0].id,
    vertices: [
      { x: 1, y: 1.5 },
      { x: 4, y: 1.5 },
    ],
  });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  const editor = createBuildingPlanEditor({ meta: f.meta, record });
  const key = (nodeKey) => f.meta.repeatablesByNodeKey[nodeKey].preferredKey;
  const floorRow = editor.getRecord().repeatable[key('floors')][0];
  const roomRow = floorRow.repeatable[key('rooms')][0];
  const paths = roomRow.repeatable[key('walls')].map((row) => [
    { key: key('floors'), id: floorRow.id },
    { key: key('rooms'), id: roomRow.id },
    { key: key('walls'), id: row.id },
  ]);
  const walls = f.meta.repeatablesByNodeKey.walls;
  const field = (name) => walls.fields.find((entry) => entry.originalDataName === name).dataName;
  return { editor, paths, field };
}

test('core says which wall is a free wall; its fields read This side / Other side', () => {
  const t = withFreeWall();
  const free = t.paths.filter((path) => Array.isArray(t.editor.resolveRow(path).model?.freePath));
  assert.equal(free.length, 1, 'the free wall’s row');
  const state = (path, name) => t.editor.fieldState(path, t.field(name));
  const freePath = free[0];
  assert.equal(state(freePath, 'finish').freeWall, true);
  assert.equal(en.fieldTag(state(freePath, 'finish')), 'This side');
  assert.equal(en.fieldTag(state(freePath, 'finish_outside')), 'Other side');
  assert.equal(en.fieldTag(state(freePath, 'material')), null);
  // A room's wall is no free wall: Room side, and Exterior side on the outside wall.
  const roomWalls = t.paths.filter((path) => path !== freePath);
  for (const path of roomWalls) assert.equal(state(path, 'finish').freeWall, false);
  assert.ok(
    roomWalls.some((path) => en.fieldTag(state(path, 'finish_outside')) === 'Exterior side')
  );
  assert.ok(roomWalls.every((path) => en.fieldTag(state(path, 'finish')) === 'Room side'));
});
