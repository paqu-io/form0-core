import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'acorn';

import * as main from '../src/index.js';
import * as runtime from '../src/runtime.js';

const SOURCE = new URL('../src/', import.meta.url);
const RUNTIME = new URL('runtime.js', SOURCE);
// What makes a form, or works on one from outside: an app that shows forms doesn't ship it.
const TOOLS =
  /^(index\.js|authoring\/|form-session\/|form-commands\/|building-plan\/commands\/index\.js|utilities\/(ai-metadata|calculation-editor|form-event-editor)\.js)/;

test('the runtime entry loads none of the tools', () => {
  const from = new Map();
  const follow = (url, parent) => {
    if (from.has(url.href)) return;
    from.set(url.href, parent);
    const { body } = parse(readFileSync(url, 'utf8'), {
      ecmaVersion: 'latest',
      sourceType: 'module',
    });
    for (const { source } of body)
      if (source?.value.startsWith('.')) follow(new URL(source.value, url), url.href);
  };
  follow(RUNTIME, null);
  const reached = [...from]
    .map(([file, parent]) => [file, parent].map((href) => href?.replace(SOURCE.href, '')))
    .filter(([file]) => TOOLS.test(file))
    .map(([file, parent]) => `${file}, from ${parent}`);
  assert.deepEqual(reached, []);
});

test('the main entry has all that the runtime entry has, the same things', () => {
  for (const [name, value] of Object.entries(runtime)) assert.equal(main[name], value, name);
});

test('an app that shows forms finds what it needs in the runtime entry', () => {
  for (const name of [
    'createFormEngine',
    'createRecordEvaluator',
    'validateSchema',
    'validateSubmission',
    'createStructuredRecordAsync',
    'normalizeStructuredRecord',
    'buildDatasetDescriptors',
    'expandBuildingPlanSchema',
    'readBuildingPlanRecord',
  ])
    assert.equal(typeof runtime[name], 'function', name);
});
