import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFormSession,
  expandBuildingPlanSchema,
  getFormEventReferenceCatalog,
} from '../src/index.js';
import { field, repeatable } from './helpers/session-fields.js';
import { planSchema } from './helpers/plan-commands.js';
import { surveyWithPlan } from './helpers/form-by-commands.js';

// A list an author adds to a wall is by default one for each side, so a room's wall shows it twice:
// the room side's, and the outside's (`<name>_outside`). Both are lists of the same fields, which
// stopped the form from opening: their keys were the same (2026-12-27).

const isLarge = { field_id: 'spread', operator: 'equal_to', value: 5 };
const isBrick = { field_id: 'finish', operator: 'equal_to', value: 'brick' };
const stains = () => ({
  ...repeatable('stains', [
    field('NumericField', 'spread'),
    field('CalculatedField', 'doubled', { calculate: '$spread * 2' }),
    field('TextField', 'cause', { visible: false, visible_conditions: isLarge }),
    field('TextField', 'mortar', { visible: false, visible_conditions: isBrick }),
    repeatable('shots', [field('TextField', 'shot_note')]),
  ]),
  title_field: {
    type: 'TitleField',
    key: '@title',
    data_name: 'title',
    label: 'Title',
    display: 'default',
    enabled: true,
    visible: true,
    visible_conditions: null,
    read_only: true,
    read_only_conditions: null,
    elements: ['cause'],
  },
});
const walls = { extra_elements: [field('TextField', 'finish'), stains()] };
const nodes = () => planSchema({ walls }).buildingPlanMeta[0].repeatablesByNodeKey;
const childrenOf = (list) =>
  Object.fromEntries(list.children.map((child) => [child.originalDataName, child]));

test('the two lists have the same fields, each stored under keys of its own', () => {
  const { stains: room, stains_outside: outside } = nodes().walls.fieldsByOriginalDataName;
  const [ofRoom, ofOutside] = [room, outside].map(childrenOf);
  assert.deepEqual(Object.keys(ofRoom), Object.keys(ofOutside));
  for (const name of Object.keys(ofRoom)) {
    assert.notEqual(ofRoom[name].key, ofOutside[name].key, name);
    assert.notEqual(ofRoom[name].dataName, ofOutside[name].dataName, name);
  }
  assert.notEqual(ofRoom.shots.children[0].key, ofOutside.shots.children[0].key);
  // Both are read from the wall's side, by the names it has there.
  const kept = childrenOf(nodes().wall_sides.fieldsByOriginalDataName.stains);
  for (const children of [ofRoom, ofOutside])
    assert.equal(children.spread.sourceDataName, kept.spread.dataName);
});

test('an outside list’s fields read each other, and the outside of the wall', () => {
  const { finish, finish_outside, stains, stains_outside } = nodes().walls.fieldsByOriginalDataName;
  for (const [list, side] of [
    [stains, finish],
    [stains_outside, finish_outside],
  ]) {
    const { spread, doubled, cause, mortar } = childrenOf(list);
    assert.equal(doubled.field.calculate, `$${spread.dataName} * 2`);
    assert.equal(cause.field.visible_conditions.field_id, spread.key);
    assert.equal(mortar.field.visible_conditions.field_id, side.key);
    assert.deepEqual(list.field.title_field.elements, [cause.key]);
  }
});

test('events name the room side’s fields as written, and the outside’s with `_outside`', () => {
  const form = surveyWithPlan({ node_overrides: { walls } }).form;
  const references = new Map(
    getFormEventReferenceCatalog({ schema: { form } }).map((entry) => [entry.dataName, entry])
  );
  const wall = ['floors', 'rooms', 'walls'];
  assert.deepEqual(references.get('spread')?.parentPath, [...wall, 'stains']);
  assert.deepEqual(references.get('spread_outside')?.parentPath, [...wall, 'stains_outside']);
  assert.deepEqual(references.get('shot_note_outside')?.parentPath, [
    ...wall,
    'stains_outside',
    'shots_outside',
  ]);
  const code = `ON('change', 'spread', function () { SETVALUE('reference', 'x'); });
ON('change', 'spread_outside', function () {});`;
  const { schema, buildingPlanMeta } = expandBuildingPlanSchema({
    form: { ...form, events: { code } },
  });
  const { stains: room, stains_outside: outside } =
    buildingPlanMeta[0].repeatablesByNodeKey.walls.fieldsByOriginalDataName;
  for (const list of [room, outside])
    assert.ok(schema.form.events.code.includes(`'${childrenOf(list).spread.dataName}'`));
});

test('a form with such a list opens', async () => {
  const { schema } = expandBuildingPlanSchema(surveyWithPlan({ node_overrides: { walls } }));
  const session = await createFormSession({ schema });
  assert.ok(session.state());
  session.dispose();
});
