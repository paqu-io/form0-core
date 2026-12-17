import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlanIssueMessages, groupBuildingPlanIssues } from '../src/index.js';
import * as browser from '../src/building-plan/browser.js';
import { example } from './helpers/building-plan-bands.js';

// One sentence once (aligned 2026-12-17): a refusal carries one issue per element it touches,
// so the floor's clear height at 0 gave nine copies of one sentence under the field. Hosts show
// each distinct sentence once, in the order they came, through these helpers; the issues stay
// whole, so a canvas can still outline every element a sentence names.

test('the floor’s clear height at 0 says each sentence once', () => {
  const t = example(undefined, { locale: 'fr' });
  const result = t.floorValues({ floor_structural_clear_height: 0 });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues.length, 10);
  assert.deepEqual(buildingPlanIssueMessages(result.issues), [
    'Les dimensions d’un mur doivent être supérieures à zéro.',
    'L’allège et la hauteur de l’ouverture doivent tenir dans la hauteur de son mur.',
  ]);
  const groups = groupBuildingPlanIssues(result.issues);
  assert.deepEqual(
    groups.map((group) => group.issues.length),
    [9, 1]
  );
  assert.ok(groups[0].issues.every((issue) => issue.subject?.type === 'wall'));
});

test('sentences keep their first order; a missing message falls back to the code', () => {
  const issues = [
    { code: 'b', message: 'Second.' },
    { code: 'a', message: ' First. ' },
    { code: 'b', message: 'Second.' },
    { code: 'only_code' },
    { code: '', message: '' },
    null,
    { code: 'a', message: 'First.' },
  ];
  assert.deepEqual(buildingPlanIssueMessages(issues), ['Second.', 'First.', 'only_code']);
  assert.deepEqual(
    groupBuildingPlanIssues(issues).map((group) => [group.message, group.issues.length]),
    [
      ['Second.', 2],
      ['First.', 2],
      ['only_code', 1],
    ]
  );
  assert.deepEqual(buildingPlanIssueMessages(undefined), []);
  assert.deepEqual(groupBuildingPlanIssues('not a list'), []);
});

test('the browser entry exports them for the hosts', () => {
  assert.equal(browser.buildingPlanIssueMessages, buildingPlanIssueMessages);
  assert.equal(browser.groupBuildingPlanIssues, groupBuildingPlanIssues);
});
