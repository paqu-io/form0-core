import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, writeBuildingPlanRecord } from '../src/index.js';
import { drawWallBeams } from '../src/building-plan/canvas/draw/wall-beams.js';
import { cutOutline } from '../src/building-plan/canvas/front/cut-outline.js';
import { drawFrontShapes } from '../src/building-plan/canvas/front/front-draw.js';
import { frontShapes } from '../src/building-plan/canvas/front/front-shapes.js';
import { buildingPlanFrontView } from '../src/building-plan/front-view.js';
import { applied, example } from './helpers/building-plan-bands.js';

// Sill bands clear of openings (decided 2026-12-29): one rule for doors and windows. A sill band is
// one row the length of its wall; where a door or a window reaches into it, it is cut there, as the
// IFC export cuts it. That is no problem to fix. A window's sill lowered into its band still pushes
// it down ("push, never pull", 2026-11-24), unless the band would go under the floor; a band edit
// that runs it into windows still asks (2026-11-25), its "Keep" cutting the band. The example's W1
// is 5 m, W3.1 2 m with the Shared door 0.5 to 1.4 m along it; the band 0.75 to 0.9 m high.

const pending = (result) => {
  assert.equal(result.status, 'pending', JSON.stringify(result.issues));
  return result.uiOperations[0].params;
};
const reply = (t, result, value) =>
  t.session.resolveUIRequest(pending(result).requestId, { value });
const windows = (t) => t.wall('W1').windows;
const band = (t, label = 'W1') => {
  const row = t.band(label, 'sill');
  return [row.underside, row.ownValues || []];
};
function withSill(...sills) {
  const t = example();
  applied(t.answer('sill'));
  sills.forEach((sill, i) =>
    applied(t.window('W1', 0.5 + 1.5 * i, sill, 2.1 - sill, `Window ${i + 1}`))
  );
  return t;
}
const setSill = (t, index, sill) =>
  t.apply({
    type: 'update_opening',
    wallId: t.wall('W1').id,
    openingId: windows(t)[index].id,
    sillHeight: sill,
    height: 2.1 - sill,
  });

test('a window reaching into a sill band is no problem, as a door is none', () => {
  const t = withSill(0.4);
  assert.deepEqual(t.listed(), []);
  assert.deepEqual(band(t), [0.75, []]);
  assert.equal(t.band('W1', 'sill').length, 5, 'one row, the length of its wall');
  // A lintel band and the ring beam are as they were: a problem.
  applied(t.answer('lintel'));
  applied(t.keep(t.floorValues({ floor_lintel_band_underside: 1.9 })));
  assert.deepEqual(t.listed(), [
    'W1 opening_into_band Window 1 + Lintel band',
    'W3.1 opening_into_band Shared door + Lintel band',
  ]);
});

test("a window's sill lowered into its band pushes it down, but never under the floor", () => {
  const t = withSill(0.9, 0.9);
  applied(setSill(t, 0, 0.6));
  assert.deepEqual(band(t), [0.45, ['underside']]);
  // As low as the floor, the band 15 cm deep.
  applied(setSill(t, 0, 0.15));
  assert.deepEqual(band(t), [0, ['underside']]);
  assert.deepEqual(t.listed(), []);

  // Lower than the band is deep: the band stays where it was, cut at the window.
  for (const sill of [0.1, 0]) {
    const s = withSill(0.9, 0.9);
    applied(setSill(s, 0, sill));
    assert.deepEqual(band(s), [0.75, []], `a sill at ${sill}`);
    assert.deepEqual(s.listed(), []);
  }
});

test('a band run into windows asks: fit them, cut the band, or cancel', () => {
  const raise = (t) =>
    t.floorValues({ floor_sill_band_underside: 0.8, floor_sill_band_depth: 0.2 });
  const cut = withSill(0.9, 0.9);
  const asked = raise(cut);
  assert.equal(
    pending(asked).message,
    'This edit runs Sill band into 2 openings: Window 1 (W1) and Window 2 (W1).'
  );
  assert.deepEqual(
    pending(asked).buttons.map(({ id, label }) => [id, label]),
    [
      ['fit', 'Fit the openings'],
      ['keep', 'Cut the band'],
      ['cancel', 'Cancel'],
    ]
  );
  applied(reply(cut, asked, 'keep'));
  assert.deepEqual(band(cut), [0.8, []]);
  assert.deepEqual(
    windows(cut).map((window) => window.sillHeight),
    [0.9, 0.9]
  );
  assert.deepEqual(cut.listed(), []);
  // Cut there already: raised again, it doesn't ask.
  applied(cut.floorValues({ floor_sill_band_underside: 0.85 }));

  const fit = withSill(0.9, 0.9);
  applied(reply(fit, raise(fit), 'fit'));
  assert.deepEqual(
    windows(fit).map((window) => [window.sillHeight, window.height]),
    [
      [1, 1.1],
      [1, 1.1],
    ]
  );
});

test('a band pushed down put back at its height: cut at the low window', () => {
  const t = withSill(0.9, 0.9);
  applied(setSill(t, 0, 0.6));
  const back = t.edit('W1', 'sill', { underside: 0.75 });
  assert.match(pending(back).message, /into 1 opening: Window 1 \(W1\)/);
  applied(reply(t, back, 'keep'));
  assert.equal(band(t)[0], 0.75);
  assert.deepEqual(t.listed(), []);
});

test('a lintel band run into an opening keeps its words and its problem', () => {
  const t = example();
  applied(t.answer('lintel'));
  const asked = t.floorValues({ floor_lintel_band_underside: 1.9 });
  assert.equal(pending(asked).buttons[1].label, "Keep them, I'll fix them");
  // Both at once: what is kept is a problem for one of them.
  const s = withSill(0.9);
  applied(s.answer('lintel'));
  const both = s.floorValues({ floor_lintel_band_underside: 2, floor_sill_band_underside: 0.8 });
  assert.match(pending(both).message, /Sill band/);
  assert.match(pending(both).message, /Lintel band/);
  assert.equal(pending(both).buttons[1].label, "Keep them, I'll fix them");
});

/** The canvas's snapshot of the session's plan. */
function snapshot(t) {
  const record = writeBuildingPlanRecord({ meta: t.f.meta, plan: t.session.getSnapshot() });
  return new BuildingPlanCanvasController({
    meta: t.f.meta,
    readRecord: () => record,
    writeRecord: () => true,
  }).getSnapshot();
}
const round = (value) => Math.round(value * 1000) / 1000;

test('the canvas has where a sill band is cut through; not where some of it is left', () => {
  const t = withSill(0.4, 0.8);
  const { wallBeams } = snapshot(t);
  const cuts = (label) =>
    wallBeams
      .filter((entry) => entry.physicalWallId === t.wall(label).id && entry.band === 'sill')
      .map((entry) => entry.cuts.map((cut) => cut.map(round)));
  // Window 1, 0.5 to 1.5 m of 5; Window 2's sill is inside the band, which goes on under it.
  assert.deepEqual(cuts('W1'), [[[0.1, 0.3]]]);
  // The Shared door, the same from both rooms.
  assert.deepEqual(cuts('W3.1'), [[[0.25, 0.7]], [[0.25, 0.7]]]);
  applied(t.answer('lintel'));
  const lintel = snapshot(t).wallBeams.filter((entry) => entry.band === 'lintel');
  assert.ok(lintel.length && lintel.every((entry) => entry.cuts.length === 0));
});

test("the plan's dashes stop where the band is cut through", () => {
  const box = (from, to) => [
    { x: from, y: 10 },
    { x: to, y: 10 },
    { x: to, y: -10 },
    { x: from, y: -10 },
  ];
  const drawn = (tone, cuts) => {
    const xs = [];
    const ctx = new Proxy(
      {},
      {
        get: (_, name) => (x) => (name === 'moveTo' || name === 'lineTo') && xs.push(round(x)),
        set: () => true,
      }
    );
    const entry = {
      physicalWallId: 'w',
      axisPoints: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
      points: box(0, 200),
      cuts,
    };
    const style = { theme: {}, pixel: 1, gapsOf: () => [] };
    drawWallBeams(ctx, [{ entry, level: 'full', tone }], style);
    return [...new Set(xs)].sort((a, b) => a - b);
  };
  for (const tone of ['plain', 'accent']) {
    assert.deepEqual(drawn(tone, []), [2.5, 197.5]);
    assert.deepEqual(drawn(tone, [[0.25, 0.7]]), [2.5, 47.5, 142.5, 197.5]);
    // From the wall's end, and nothing left of it.
    assert.deepEqual(drawn(tone, [[0, 0.5]]), [102.5, 197.5]);
    assert.deepEqual(drawn(tone, [[0, 1]]), []);
  }
});

test('Front draws a sill band cut at the openings, in its own entry too', () => {
  const t = withSill(0.4, 0.8);
  const face = t.floor().rooms[0].faces.find((entry) => entry.wallId === t.wall('W1').id);
  const view = buildingPlanFrontView(t.floor(), face.id);
  const [beam] = view.beams;
  assert.deepEqual(
    beam.cuts.map(({ from, to, bottom, top }) => [from, to, bottom, top]),
    [
      [0.5, 1.5, 0.75, 0.9],
      [2, 3, 0.8, 0.9],
    ]
  );
  assert.deepEqual(view.problems, []);
  const at = { scale: 100, x: (m) => m * 100, y: (m) => 300 - m * 100 };
  const [shape] = frontShapes(view, at).beams;
  // Two pieces: left of Window 1; right of it, lower by 10 cm under Window 2.
  const ring = (text) =>
    text
      .replace(/[MLZ]/g, ' ')
      .trim()
      .split(/\s+/)
      .map((value) => round(Number(value)));
  const pieces = shape.outline.split('Z').filter(Boolean).map(ring);
  assert.equal(pieces.length, 2);
  assert.deepEqual([Math.min(...evens(pieces[0])), Math.max(...evens(pieces[0]))], [0, 50]);
  assert.equal(pieces[1].length, 16, 'eight corners');
  assert.deepEqual([Math.min(...evens(pieces[1])), Math.max(...evens(pieces[1]))], [150, 500]);

  // In the band's own entry it is drawn last, over the windows: never as its whole box.
  const own = { collection: 'wallBeams', id: 'own' };
  const shapes = frontShapes({ ...view, beams: [{ ...beam, ref: own }] }, at, { subject: own });
  assert.equal(shapes.beams[0].subject, true);
  const boxes = [];
  const ctx = new Proxy(
    {},
    {
      get: (_, name) => (x, y, w, h) =>
        ['fillRect', 'strokeRect'].includes(name) && boxes.push([x, y, w, h].map(round)),
      set: () => true,
    }
  );
  drawFrontShapes(ctx, shapes, {});
  assert.ok(boxes.length, 'the wall and the windows');
  assert.ok(!boxes.some(([, , w, h]) => w === 500 && h === 15), JSON.stringify(boxes));
});
const evens = (list) => list.filter((_, index) => index % 2 === 0);

test("a box's outline with parts cut out", () => {
  const box = { x: 0, y: 0, w: 10, h: 4 };
  assert.equal(cutOutline(box, []), 'M0 0 L10 0 L10 4 L0 4 Z');
  assert.equal(cutOutline(box, [{ x: -1, y: -1, w: 20, h: 9 }]), '');
  assert.equal(
    cutOutline(box, [{ x: 4, y: 0, w: 2, h: 4 }]),
    'M0 0 L4 0 L4 4 L0 4 Z M6 0 L10 0 L10 4 L6 4 Z'
  );
  assert.equal(
    cutOutline(box, [{ x: 4, y: 0, w: 2, h: 3 }]),
    'M0 0 L4 0 L4 3 L6 3 L6 0 L10 0 L10 4 L0 4 Z'
  );
});
