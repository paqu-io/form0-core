/**
 * What a plan lists as its issues and marks on its elements, and what the Show menu says, for every
 * frontend (from form0-react, 2026-12-27).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PLAN_LAYERS,
  planFindings,
  findingsInScope,
  indexPathOf,
  isFindingFixed,
  locatePlanRow,
  nextPlanRefusals,
  NO_PLAN_REFUSALS,
  planHidesSome,
  planIssues,
  planIssueView,
  planProblemIssues,
  planRefusalIssues,
  planShowItems,
  planSideStates,
  withPlanRefusals,
} from '../src/building-plan/canvas/internals.js';

const metadata = [{ repeatablesByNodeKey: { floors: { preferredKey: 'floors' } } }];
const walls = [
  { id: 'w1', values: {} },
  { id: 'w2', values: {}, repeatable: { windows: [{ id: 'o1', values: {} }] } },
];
const rooms = [{ id: 'r1', repeatable: { walls } }];
const record = { repeatable: { floors: [{ id: 'f1', repeatable: { rooms } }] } };
const part = (repeatableKey, instanceId, index) => ({
  repeatableKey,
  instanceId,
  identity: 'id',
  index,
});
const inRoom = [part('floors', 'f1', 0), part('rooms', 'r1', 0)];
const issues = [
  {
    id: 'a',
    fieldName: 'window_height',
    label: 'Height [m]',
    instancePath: [...inRoom, part('walls', 'w2', 1), part('windows', 'o1', 0)],
    recordPathLabel: 'Ground Floor / Kitchen / W2 / Window 1',
    messages: ['This field is required'],
  },
  {
    id: 'b',
    fieldName: 'wall_note',
    label: 'Wall note',
    instancePath: [...inRoom, { repeatableKey: 'walls', identity: 'index', index: 0 }],
    recordPathLabel: 'Ground Floor / Kitchen / W1',
    messages: ['This field is required'],
  },
  { id: 'c', fieldName: 'title', instancePath: [], messages: ['Required'] },
  { id: 'd', hidden: true, instancePath: [part('floors', 'f1', 0)], messages: ['x'] },
];
const findings = planFindings({ metadata, record, issues });
const floorScope = [{ key: 'floors', id: 'f1' }];
const roomScope = [...floorScope, { key: 'rooms', id: 'r1' }];
const at = (...indexes) =>
  indexes.map((index, depth) => ({ key: ['floors', 'rooms', 'walls', 'windows'][depth], index }));

test('findings are those on plan rows, as id paths from the floor, with one name per row', () => {
  assert.deepEqual(
    findings.map((finding) => finding.id),
    ['a', 'b']
  );
  assert.deepEqual(findings[1].idPath, [...roomScope, { key: 'walls', id: 'w1' }]);
  assert.deepEqual(findings[0].names, ['Ground Floor', 'Kitchen', 'W2', 'Window 1']);
});

test('findings in a scope: the floor shown, an entry’s floor or room', () => {
  assert.equal(findingsInScope(findings, floorScope).length, 2);
  assert.deepEqual(findingsInScope(findings, [...floorScope, { key: 'rooms', id: 'r2' }]), []);
});

test('an item is named by the rows below the scope, innermost first; each row is marked once', () => {
  const view = planIssueView([...findings, findings[0]], {
    scopeDepth: 2,
    repeatable: record.repeatable,
  });
  assert.deepEqual(
    view.items.map((item) => item.title),
    ['Window 1 · W2', 'W1', 'Window 1 · W2']
  );
  assert.equal(view.items[0].detail, 'Height [m]: This field is required');
  assert.equal(view.items[0].fieldName, 'window_height');
  assert.deepEqual(view.items[1].indexPath, at(0, 0, 0));
  assert.equal(view.markers.length, 2);
  // The room of a room's entry is named by itself.
  const room = { ...findings[1], idPath: roomScope, names: ['Ground Floor', 'Kitchen'] };
  const own = planIssueView([room], { scopeDepth: 2, repeatable: record.repeatable });
  assert.equal(own.items[0].title, 'Kitchen');
});

test('a row the record no longer has is dropped', () => {
  assert.equal(indexPathOf(record.repeatable, [{ key: 'floors', id: 'gone' }]), null);
  assert.deepEqual(planIssueView(findings, { repeatable: { floors: [] } }).items, []);
});

const draft = (window) => ({
  floors: [
    {
      id: 'f1',
      repeatable: {
        rooms: [
          {
            id: 'r1',
            repeatable: { walls: [{ id: 'w2', repeatable: { windows: window ? [window] : [] } }] },
          },
        ],
      },
    },
  ],
});
const evaluated = (value, extra = {}) => ({
  id: 'o1',
  values: { window_height: value },
  required: { window_height: true },
  ...extra,
});

test('a finding is fixed once the entry’s draft shows the field filled, or the row gone', () => {
  const [finding] = findings;
  // Not evaluated yet: kept.
  assert.equal(isFindingFixed(finding, draft({ id: 'o1', values: {} })), false);
  assert.equal(isFindingFixed(finding, draft(evaluated(null))), false);
  assert.equal(isFindingFixed(finding, draft(evaluated(1.2))), true);
  const refused = evaluated(1.2, { errors: { window_height: 'Too tall' } });
  assert.equal(isFindingFixed(finding, draft(refused)), false);
  const kind = { id: 'o1', values: { kind: { choice: [], other: [] } }, required: { kind: true } };
  assert.equal(isFindingFixed({ ...finding, fieldName: 'kind' }, draft(kind)), false);
  // The state of the wall's own row, on the copy its room's side has of it.
  const copied = { id: 'o1', values: {}, required: { window_height_of_wall: true } };
  assert.equal(isFindingFixed(finding, draft(copied)), false);
  assert.equal(isFindingFixed(finding, draft(null)), true);
});

const problem = {
  id: 'opening_into_band|o1|b1',
  code: 'opening_into_band',
  message: 'Its head is above the band.',
  wallName: 'W2',
  elements: [{ name: 'Window 1' }, { name: 'Lintel band' }],
  paths: [at(0, 0, 1, 1)],
  markPaths: [at(0, 0, 1, 0)],
};

test('a plan lists its problems first, then the findings left, and marks each row once', () => {
  const all = { problems: [problem], findings, scopePath: roomScope };
  const shown = planIssues({ ...all, readRepeatable: () => record.repeatable });
  assert.deepEqual(
    shown.items.map(({ title, detail }) => `${title}: ${detail}`),
    [
      'Window 1 and Lintel band · Plan: W2: Its head is above the band.',
      'Window 1 · W2: Height [m]: This field is required',
      'W1: Wall note: This field is required',
    ]
  );
  // The problem and the first finding are about one window.
  assert.deepEqual(shown.markers, [at(0, 0, 1, 0), at(0, 0, 0)]);

  const filled = { findings, scopePath: roomScope, readRepeatable: () => draft(evaluated(1.2)) };
  assert.equal(planIssues({ ...filled, draft: true }).items.length, 0);
  assert.equal(planIssues(filled).items.length, 1);
});

test('the record isn’t read while there is nothing to list', () => {
  const readRepeatable = () => assert.fail('read');
  const elsewhere = [{ key: 'floors', id: 'f2' }];
  const none = planIssues({ findings, scopePath: elsewhere, readRepeatable });
  assert.deepEqual(none, { items: [], markers: [] });
  // The same one each time, so a frontend redraws nothing.
  assert.equal(planIssues({ scopePath: roomScope, readRepeatable }), none);
  assert.equal(planIssues({ findings, scopePath: null, readRepeatable }), none);
});

const sided = [
  {
    ...metadata[0],
    repeatables: [
      {
        fields: [
          { dataName: 'finish', binding: { scope: 'wall_face' } },
          { dataName: 'finish_outside', binding: { scope: 'wall_face', outside: true } },
        ],
      },
    ],
  },
];
const wallPath = issues[1].instancePath;

test('a finding’s row is found from the floor, with the floors that hold it', () => {
  assert.deepEqual(locatePlanRow(record, wallPath, new Set(['floors'])), {
    idPath: findings[1].idPath,
    floorDepth: 0,
    floors: record.repeatable.floors,
  });
  assert.equal(locatePlanRow(record, wallPath, new Set(['other'])), null);
});

test('an outside copy’s state is read through one editor per plan, nothing for the rest', () => {
  const made = [];
  const states = planSideStates({
    metadata: sided,
    record,
    createEditor: (meta, repeatable) => {
      made.push(repeatable);
      return { fieldState: (path, dataName) => ({ path, dataName, outside: true }) };
    },
  });
  assert.equal(states('finish', wallPath), null);
  assert.deepEqual(states('finish_outside', wallPath), {
    path: findings[1].idPath,
    dataName: 'finish_outside',
    outside: true,
  });
  states('finish_outside', wallPath);
  assert.deepEqual(made, [{ floors: record.repeatable.floors }]);
  // A plan without outside copies makes no editor.
  const plain = planSideStates({ metadata, record, createEditor: () => made.push('plain') });
  assert.equal(plain('finish_outside', wallPath), null);
  assert.equal(made.length, 1);
});

test('a refused value is its field’s error and an issue of the entry, until the row applies', () => {
  const conflict = {
    status: 'conflict',
    refusedFields: [{ dataName: 'band_underside', issues: [{ code: 'x', message: 'Too high.' }] }],
  };
  const refusals = nextPlanRefusals(NO_PLAN_REFUSALS, conflict);
  assert.deepEqual(refusals, { band_underside: ['Too high.'] });
  assert.equal(nextPlanRefusals(refusals, { status: 'draft' }), refusals);
  assert.equal(nextPlanRefusals(refusals, null), refusals);
  assert.equal(nextPlanRefusals(refusals, { status: 'applied' }), NO_PLAN_REFUSALS);
  assert.deepEqual(withPlanRefusals({ other: 'No' }, refusals), {
    other: 'No',
    band_underside: 'Too high.',
  });
  const untied = nextPlanRefusals(refusals, { status: 'conflict', issues: [{ message: 'No.' }] });
  const [field, plan] = planRefusalIssues(
    { ...refusals, ...untied },
    {
      fieldLookup: { byDataName: new Map([['band_underside', { label: 'Underside' }]]) },
      presentField: (one) => ({ label: `${one.label} [m]` }),
      fieldToSectionPath: { band_underside: ['size'] },
    }
  );
  assert.deepEqual(
    [field.label, field.fieldName, field.sectionPath, field.messages],
    ['Underside [m]', 'band_underside', ['size'], ['Too high.']]
  );
  assert.deepEqual([plan.label, plan.fieldName, plan.messages], ['Plan', null, ['No.']]);
});

test('a floor’s problems are issues of its entry that lead to the plan', () => {
  const [issue] = planProblemIssues([problem]);
  assert.deepEqual(
    [issue.label, issue.recordPathLabel, issue.messages, issue.fieldName],
    ['Window 1 and Lintel band · Plan', 'W2', ['Its head is above the band.'], null]
  );
  assert.equal(issue.planProblem, problem);
});

test('Show’s switches: bands off without a mark, a floor without one below says so', () => {
  const items = planShowItems({ layers: DEFAULT_PLAN_LAYERS, below: null, inEntry: true });
  const keys = ['lengths', 'plaster', 'floorBelow', 'beams', 'bands'];
  assert.deepEqual(
    items.map((item) => item.key),
    keys
  );
  assert.equal(items[2].disabled, true);
  assert.equal(items[2].hint, 'No floor below this one');
  assert.equal(planHidesSome(items), false);
  const without = { ...DEFAULT_PLAN_LAYERS, plaster: false };
  assert.equal(planHidesSome(planShowItems({ layers: without, below: null })), true);
});
