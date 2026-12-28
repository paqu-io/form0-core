import assert from 'node:assert/strict';
import test from 'node:test';

import { hear, show } from './fixtures/building-plan-canvas-shown.js';

// When the plan is drawn: a phone spends 10 ms and more on each drawing.

test('before it has a size the view tells what there is, and draws nothing', () => {
  const { view } = show({}, { onePanel: true }, { sized: false });
  let cleared = 0;
  view.ctx = new Proxy(view.ctx, {
    get: (own, key) => (key === 'clearRect' ? () => (cleared += 1) : own[key]),
  });
  view.open({ roomId: view.rooms[0].id });
  assert.equal(hear(view, 'panel').heard.at(-1).title, 'Bedroom');
  assert.equal(cleared, 0);
  // A frontend may size its canvas itself; one told it has no room, as in a test's page, draws too.
  Object.assign(view.canvas, { width: 800, height: 600 });
  view.render();
  assert.equal(cleared, 1);
  view.setSize(0, 0, 1);
  assert.equal(cleared, 2);
  view.destroy();
});

test('the same rows marked again are not drawn again', () => {
  const { view } = show();
  let drawn = 0;
  const { render } = view;
  view.render = () => ((drawn += 1), render.call(view));
  const row = () => [{ key: 'floors', index: 0 }];
  view.setFindingMarkers([row()]);
  assert.equal(drawn, 1);
  view.setFindingMarkers([row()]);
  assert.equal(drawn, 1);
  view.setFindingMarkers([]);
  view.setFindingMarkers(null);
  assert.equal(drawn, 2);
  view.destroy();
});
