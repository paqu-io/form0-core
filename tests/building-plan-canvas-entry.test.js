import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'acorn';

import * as canvas from '../src/building-plan/canvas/internals.js';

const ENTRY = new URL('../src/building-plan/canvas/internals.js', import.meta.url);
// What runs a form's code stays out of what a canvas loads.
const ENGINE = /\/src\/(index\.js|security\/|builtins\/|engine\/form-engine\.js)/;
// What only a browser has: the web's canvas and mobile's both use this entry. `window` is left
// out: here it is a building's.
const BROWSER_ONLY = [
  'document',
  'HTMLElement',
  'CustomEvent',
  'getComputedStyle',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
];
// What only an element or its events have: the canvas object is asked instead (`index.js`).
const ELEMENT_ONLY = [
  ...BROWSER_ONLY,
  'dispatchEvent',
  'addEventListener',
  'getBoundingClientRect',
  'setPointerCapture',
  'releasePointerCapture',
  'preventDefault',
  'style',
];

const collect = (node, found = { names: new Set(), members: new Set() }) => {
  if (Array.isArray(node)) for (const entry of node) collect(entry, found);
  else if (node && typeof node === 'object') {
    if (node.type === 'Identifier') found.names.add(node.name);
    for (const [key, value] of Object.entries(node)) {
      if (key === 'property' && !node.computed) found.members.add(value?.name);
      else if (typeof value === 'object') collect(value, found);
    }
  }
  return found;
};

test('the canvas entry has no circular import, no package, no form engine and no DOM', () => {
  const done = new Set();
  const visit = (url, above = []) => {
    assert.ok(!above.includes(url.href), `circular: ${[...above, url.href].join(' -> ')}`);
    if (done.has(url.href)) return;
    done.add(url.href);
    assert.doesNotMatch(url.href, ENGINE);
    const tree = parse(readFileSync(url, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
    if (url.href.startsWith(new URL('./', ENTRY).href)) {
      const { names, members } = collect(tree);
      for (const name of BROWSER_ONLY) assert.ok(!names.has(name), `${name} in ${url.href}`);
      for (const name of ELEMENT_ONLY) assert.ok(!members.has(name), `.${name} in ${url.href}`);
    }
    for (const { source } of tree.body) {
      if (!source) continue;
      assert.ok(source.value.startsWith('.'), `package import ${source.value} in ${url.href}`);
      visit(new URL(source.value, url), [...above, url.href]);
    }
  };
  visit(ENTRY);
  assert.ok(done.size > 50);
});

test('the plan draws on any 2D context, without a browser', () => {
  const calls = [];
  const ctx = new Proxy(
    {},
    { get: (own, key) => own[key] ?? ((...args) => calls.push([key, ...args])), set: Reflect.set }
  );
  canvas.drawColumnSymbol(
    ctx,
    { x: 0, y: 0, width: 30, height: 30 },
    { theme: canvas.DEFAULT_PLAN_THEME, pixel: 1 }
  );
  assert.ok(calls.some(([name]) => name === 'stroke' || name === 'strokeRect'));
});
