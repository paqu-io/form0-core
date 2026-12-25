import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'acorn';

import * as canvas from '../src/building-plan/canvas/index.js';

const ENTRY = new URL('../src/building-plan/canvas/index.js', import.meta.url);
// What runs a form's code stays out of what a canvas loads.
const ENGINE = /\/src\/(index\.js|security\/|builtins\/|engine\/form-engine\.js)/;
// What only a browser has: the web's canvas and mobile's both use this entry. `window` is left
// out: here it is a building's.
const BROWSER_ONLY = ['document', 'HTMLElement', 'CustomEvent', 'getComputedStyle', 'matchMedia'];

const names = (node, found = new Set()) => {
  if (Array.isArray(node)) for (const entry of node) names(entry, found);
  else if (node && typeof node === 'object') {
    if (node.type === 'Identifier') found.add(node.name);
    for (const [key, value] of Object.entries(node))
      if (typeof value === 'object' && !(key === 'property' && !node.computed)) names(value, found);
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
      const used = names(tree);
      for (const name of BROWSER_ONLY) assert.ok(!used.has(name), `${name} in ${url.href}`);
    }
    for (const { source } of tree.body) {
      if (!source) continue;
      assert.ok(source.value.startsWith('.'), `package import ${source.value} in ${url.href}`);
      visit(new URL(source.value, url), [...above, url.href]);
    }
  };
  visit(ENTRY);
  assert.ok(done.size > 40);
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
