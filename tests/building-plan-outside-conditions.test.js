import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD_SPECS, expandBuildingPlanSchema } from '../src/index.js';

// A room's wall shows each per-side field twice: for the side facing the room, and a copy for the
// other side of an exterior wall (`<name>_outside`). The copy's conditions read the outside side
// (2026-12-13, found with the survey template), as core's own plaster thickness already does; a
// per-wall field has one copy, so a condition on it stays as written.

function field(type, name, extra = {}) {
  const required = {};
  for (const [key, attr] of Object.entries(FIELD_SPECS[type].attributes)) {
    if (!attr.required) continue;
    required[key] =
      attr.value ??
      (attr.nullable
        ? null
        : (attr.allowedValues?.[0] ??
          { string: '', boolean: false, array: [], object: {}, number: 0 }[attr.type]));
  }
  return { ...required, type, key: name, data_name: name, label: name, visible: true, ...extra };
}

const bad = { field_id: 'condition', operator: 'equal_to', value: 'bad' };
const brick = { field_id: 'material', operator: 'equal_to', value: 'brick' };

function walls() {
  const schema = {
    form: {
      name: 'Sides',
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
          node_overrides: {
            walls: {
              extra_elements: [
                field('TextField', 'material', { building_plan: { scope: 'physical_wall' } }),
                field('SingleChoiceField', 'condition', {
                  choices: [
                    { value: 'good', label: 'Good' },
                    { value: 'bad', label: 'Bad' },
                  ],
                }),
                field('TextField', 'details', {
                  visible: false,
                  visible_conditions: bad,
                  required_conditions: bad,
                  read_only_conditions: { and: [bad, brick] },
                }),
              ],
            },
          },
        },
      ],
    },
  };
  return expandBuildingPlanSchema(schema).buildingPlanMeta[0].repeatablesByNodeKey.walls
    .fieldsByOriginalDataName;
}

const names = (condition) => JSON.stringify(condition);

test("an outside copy's conditions read the outside side's fields", () => {
  const fields = walls();
  const outside = fields.details_outside.field;
  for (const attribute of ['visible_conditions', 'required_conditions', 'read_only_conditions']) {
    assert.ok(names(outside[attribute]).includes(`"${fields.condition_outside.key}"`), attribute);
    assert.ok(!names(outside[attribute]).includes(`"${fields.condition.key}"`), attribute);
  }
});

test('the room side reads its own fields, and both sides read the one per-wall field', () => {
  const fields = walls();
  const inside = fields.details.field;
  for (const attribute of ['visible_conditions', 'required_conditions', 'read_only_conditions']) {
    assert.ok(names(inside[attribute]).includes(`"${fields.condition.key}"`), attribute);
    assert.ok(!names(inside[attribute]).includes(`"${fields.condition_outside.key}"`), attribute);
  }
  for (const copy of [inside, fields.details_outside.field])
    assert.ok(names(copy.read_only_conditions).includes(`"${fields.material.key}"`));
});
