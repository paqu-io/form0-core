// Authors' events in plan entries (step 6, 2, decided 2026-12-12, option A): core translates the
// names an author writes in the form's events code (ON and OFF targets, `$field` references, the
// field SETVALUE names as text) to the plan's internal ones, as for calculations. A name events use
// must name one thing in the form, or the schema is refused. Element names (`rooms`, `walls`,
// `doors`…) mean what people open: a room's wall and the doors, windows and wall beams it shows.
// A name the form doesn't have, and SETVALUE on a field the plan writes, are reported when the
// form loads and by the authoring check.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFormEventCode,
  createFormEngine,
  expandBuildingPlanSchema,
  WarningSystem,
} from '../src/index.js';

const BASE = {
  display: 'default',
  description: null,
  description_mode: null,
  required: false,
  required_conditions: null,
  visible: true,
  visible_conditions: null,
  read_only: false,
  read_only_conditions: null,
};
const text = (name) => ({
  ...BASE,
  type: 'TextField',
  key: name,
  data_name: name,
  label: name,
  default_value: null,
  pattern: null,
  pattern_description: null,
  supporting_image: false,
  supporting_image_path: null,
  supporting_image_display: null,
});
const repeatable = (name, elements) => ({
  type: 'RepeatableSection',
  key: name,
  data_name: name,
  label: name,
  display: 'drilldown',
  description: null,
  description_mode: null,
  visible: true,
  visible_conditions: null,
  location_enabled: false,
  location_required: false,
  elements,
});
const plan = (key = 'plan', overrides = {}) => ({
  type: 'BuildingPlanSection',
  key,
  data_name: key,
  label: 'Plan',
  description: null,
  description_mode: null,
  visible: true,
  visible_conditions: null,
  read_only: false,
  read_only_conditions: null,
  node_overrides: overrides,
});
const OVERRIDES = {
  rooms: { extra_elements: [text('room_note')] },
  walls: { extra_elements: [text('wall_note')] },
  doors: { extra_elements: [text('door_note')] },
};
const form = (code, elements = [plan('plan', structuredClone(OVERRIDES))]) => ({
  form: { name: 'Events', elements, events: { code } },
});

const meta = expandBuildingPlanSchema(form('')).buildingPlanMeta[0];
const node = (key) => meta.repeatablesByNodeKey[key];
const internal = (key, name) => node(key).fieldsByOriginalDataName[name].dataName;
const translated = (code, elements) =>
  expandBuildingPlanSchema(form(code, elements)).schema.form.events.code;

test('ON targets, $ references and SETVALUE names become the plan internal names', () => {
  const code = [
    "ON('change', 'room_note', function () { SETVALUE('room_note', $room_name); });",
    "OFF('change', 'room_note');",
    "ON('edit-repeatable', 'rooms', function () {});",
    "ON('new-repeatable', `floors`, function () {});",
  ].join('\n');
  assert.equal(
    translated(code),
    [
      `ON('change', '${internal('rooms', 'room_note')}', function () { SETVALUE('${internal('rooms', 'room_note')}', $${internal('rooms', 'room_name')}); });`,
      `OFF('change', '${internal('rooms', 'room_note')}');`,
      `ON('edit-repeatable', '${node('rooms').dataName}', function () {});`,
      `ON('new-repeatable', \`${node('floors').dataName}\`, function () {});`,
    ].join('\n')
  );
});

test('a room wall and its doors mean the copies people open, not the physical wall', () => {
  const code = [
    "ON('edit-repeatable', 'walls', function () {});",
    "ON('change', 'wall_note', function () { return $wall_height; });",
    "ON('edit-repeatable', 'doors', function () { SETVALUE('door_note', $door_width); });",
    "ON('save-repeatable', 'windows', function () {});",
    "ON('load-repeatable', 'wall_beams', function () {});",
  ].join('\n');
  const result = translated(code);
  assert.equal(node('walls').role, 'room_faces');
  assert.match(result, new RegExp(`'${node('walls').dataName}'`));
  assert.match(result, new RegExp(`'${internal('walls', 'wall_note')}'`));
  assert.match(result, new RegExp(`\\$${internal('walls', 'wall_height')};`));
  assert.match(result, new RegExp(`'${node('face_doors').dataName}'`));
  assert.match(result, new RegExp(`'${internal('face_doors', 'door_note')}'`));
  assert.match(result, new RegExp(`\\$${internal('face_doors', 'door_width')}\\)`));
  assert.match(result, new RegExp(`'${node('face_windows').dataName}'`));
  assert.match(result, new RegExp(`'${node('face_beams').dataName}'`));
  for (const key of ['physical_walls', 'doors', 'windows', 'wall_beams'])
    assert.doesNotMatch(result, new RegExp(node(key).dataName), key);
});

test('text, comments, property names, local names and names built while running stay as written', () => {
  const code = [
    "ALERT('room_note', '$room_note'); // $room_note, ON('change', 'room_note')",
    'const values = { $room_note: 1 }; values.$room_note = 2;',
    'function local($room_note) { return $room_note; }',
    "const field = 'room_' + 'note'; SETVALUE(field, 1); ON('change', field, local);",
    "const type = 'change'; ON(type, 'room_note', local);",
    "function nested() { const SETVALUE = (name) => name; return SETVALUE('room_note'); }",
    "SETVALUE('room\\u005fnote', 1);",
  ].join('\n');
  assert.equal(translated(code), code);
});

test('a $ name written as a shorthand property keeps its key', () => {
  assert.equal(
    translated('const values = { $room_note };'),
    `const values = { $room_note: $${internal('rooms', 'room_note')} };`
  );
});

test('internal names keep working, so expanding an expanded schema changes nothing', () => {
  const code = "ON('change', 'room_note', function () { SETVALUE('room_note', $room_note); });";
  const once = expandBuildingPlanSchema(form(code)).schema;
  const twice = expandBuildingPlanSchema(once).schema;
  assert.equal(twice.form.events.code, once.form.events.code);
});

test('a form without a plan keeps its events code as it is', () => {
  const schema = form("ON('change', 'note', function () {});", [text('note')]);
  assert.equal(expandBuildingPlanSchema(schema).schema.form.events, schema.form.events);
});

test('a name events use that names two things is refused, naming them', () => {
  const twoElements = [
    plan('plan', {
      rooms: { extra_elements: [text('note')] },
      walls: { extra_elements: [text('note')] },
    }),
  ];
  assert.throws(() => translated("ON('change', 'note', function () {});", twoElements), {
    message:
      'Form events use "note", which is a field of the plan\'s rooms and of the plan\'s walls. A name used in events must belong to one field of the form.',
  });
  assert.throws(
    () =>
      translated('SETVALUE("room_note", 1);', [
        text('room_note'),
        plan('plan', structuredClone(OVERRIDES)),
      ]),
    /"room_note", which is a field of the plan's rooms and of the form outside the plan\./
  );
  assert.throws(
    () =>
      translated("ON('edit-repeatable', 'rooms', function () {});", [
        repeatable('rooms', [text('room_label')]),
        plan(),
      ]),
    /"rooms", which names the plan's rooms and a repeatable section outside the plan\./
  );
  assert.throws(
    () => translated('return $room_name;', [plan('survey'), plan('annex')]),
    /"room_name", which is a field of rooms in the plan "survey" and of rooms in the plan "annex"\./
  );
  // Not used by events: nothing to refuse.
  assert.doesNotThrow(() => translated("ON('change', 'room_name', function () {});", twoElements));
});

test('a two-plan form translates the names that are its own in one plan', () => {
  const elements = [
    plan('survey', { rooms: { extra_elements: [text('survey_note')] } }),
    plan('annex'),
  ];
  const survey = expandBuildingPlanSchema(form('', elements)).buildingPlanMeta[0];
  assert.equal(
    translated("ON('change', 'survey_note', function () {});", elements),
    `ON('change', '${survey.repeatablesByNodeKey.rooms.fieldsByOriginalDataName.survey_note.dataName}', function () {});`
  );
});

test("an author's handler runs on the plan field it names and sets one by its name", () => {
  const engine = createFormEngine({
    schema: form("ON('change', 'room_note', function () { SETVALUE('room_note', 'seen'); });"),
  });
  const operations = engine.trigger('change', internal('rooms', 'room_note'));
  assert.deepEqual(
    operations.map((operation) => [operation.operation, operation.params.fieldDataName]),
    [['SETVALUE', internal('rooms', 'room_note')]]
  );
});

function loadWarnings(schema, eventScope) {
  const warnings = [];
  const warningSystem = new WarningSystem({ enableConsoleWarnings: false });
  warningSystem.addWarningHandler((warning) => warnings.push(warning));
  createFormEngine({ schema, warningSystem, ...(eventScope ? { eventScope } : {}) });
  return warnings.filter((warning) => warning.type === 'EVENT_CODE_WARNING');
}

test('names the form does not have, and SETVALUE on a field the plan writes, warn when it loads', () => {
  const code = [
    "ON('change', 'room_notes', function () { SETVALUE('room_model', $room_nam); });",
    "ON('edit-repeatable', 'room', function () { SETVALUE('room_note', 1); });",
  ].join('\n');
  assert.deepEqual(
    loadWarnings(form(code)).map((warning) => [warning.reason, warning.message]),
    [
      ['unknown_name', 'ON() names "room_notes", a field this form doesn\'t have.'],
      [
        'plan_written_field',
        'SETVALUE() names "room_model", a field the building plan writes; events can\'t set it.',
      ],
      ['unknown_name', "Form events read $room_nam, a field this form doesn't have."],
      ['unknown_name', 'ON() names "room", a repeatable section this form doesn\'t have.'],
    ]
  );
});

test('an ordinary form warns too, once: an entry engine does not repeat it', () => {
  const schema = form("ON('change', 'nope', function () { SETVALUE('missing', 1); });", [
    repeatable('rows', [text('row_note')]),
  ]);
  assert.deepEqual(
    loadWarnings(schema).map((warning) => warning.message),
    [
      'ON() names "nope", a field this form doesn\'t have.',
      'SETVALUE() names "missing", a field this form doesn\'t have.',
    ]
  );
  const row = { repeatableKey: 'rows', index: 0, identity: 'position', instanceId: null };
  assert.deepEqual(loadWarnings(schema, { instancePath: [row] }), []);
  assert.deepEqual(
    loadWarnings(form("ON('change', 'row_note', function () {});", schema.form.elements)),
    []
  );
});

test("the authoring check knows a plan's names and reports the others", () => {
  const issues = (code, elements) =>
    analyzeFormEventCode({ code, schema: form(code, elements) }).issues.map((issue) => [
      issue.code,
      issue.symbol,
    ]);
  assert.deepEqual(
    issues(
      "ON('change', 'room_note', function () { SETVALUE('door_note', CHOICEVALUE($room_name)); }); ON('edit-repeatable', 'doors', function () {});"
    ),
    []
  );
  assert.deepEqual(
    issues(
      "ON('change', 'nope', function () { SETVALUE('room_vertices', 1); SETVALUE('gone', 2); });"
    ),
    [
      ['unknown_event_target', 'nope'],
      ['plan_written_field', 'room_vertices'],
      ['unknown_event_target', 'gone'],
    ]
  );
  assert.deepEqual(
    issues("ON('change', 'note', function () {});", [
      text('note'),
      plan('plan', { rooms: { extra_elements: [text('note')] } }),
    ]),
    [['ambiguous_event_name', 'note']]
  );
  assert.deepEqual(issues("if ($room_name === 'bedroom') ALERT('x');"), [
    ['choice_value_accessor_required', '$room_name'],
  ]);
});
