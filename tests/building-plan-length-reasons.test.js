import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildingPlanCanvasSnapshot,
  buildingPlanColumnLengths,
  buildingPlanLinearLengths,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { roomLengths } from '../src/building-plan/canvas/room-lengths.js';
import {
  linearRestLengths,
  columnRestLengths,
} from '../src/building-plan/canvas/element-lengths.js';
import { lengthReasonKey } from '../src/building-plan/canvas/length-reasons.js';
import { updateLengthTip } from '../src/building-plan/canvas/length-tip.js';
import { planText } from '../src/building-plan/canvas/plan-text.js';
import { applied, example } from './helpers/building-plan-bands.js';

// The small web items, 1 (agreed 2026-12-29): the tooltip on a length that can't be typed says why:
// it ends at a split point, both its corners stay (pinned walls, or where a shared wall ends), a
// free wall, beam or column rests on something at both ends, a free wall bends or is split, or it
// is a wall beam's or band's chain. Worked out for the length under the pointer only.

const reasonsOf = (dimensions, canvas = {}) =>
  dimensions.map((dimension) => (dimension.ends ? null : lengthReasonKey(canvas, dimension)));

/** The example's Bedroom in the canvas snapshot, and its lengths with `options`. */
function bedroom(t) {
  const snapshot = () => {
    const [plan, { meta }] = [t.session.getSnapshot(), t.f];
    const record = writeBuildingPlanRecord({ meta, plan });
    return buildingPlanCanvasSnapshot({ meta, plan, record, gridSize: 100 });
  };
  const room = () => snapshot().rooms[0];
  const rows = () => snapshot().walls.filter((wall) => wall.roomId === room().id);
  const row = (label) =>
    rows().find((wall) => wall.autoLabel === label || wall.displayLabel === label);
  const lengths = (options = {}) => roomLengths(room(), { minLength: 0.1, ...options }).dimensions;
  return { snapshot, room, rows, row, lengths };
}

test('a portion that ends at a split point; the whole side can be typed', () => {
  const t = example();
  const plan = bedroom(t);
  applied(t.apply({ type: 'split_face', faceId: plan.row('W1').id, offset: 2 }));
  const chain = plan.lengths({ faceId: plan.row('W1').id }).slice(0, 3);
  assert.deepEqual(reasonsOf(chain), ['split', 'split', null]);
});

test('both corners pinned; one of them free: typed from the other end', () => {
  const t = example();
  const plan = bedroom(t);
  const [left, right] = [plan.row('W4').id, plan.row('W2').id];
  const top = (pinned) => plan.lengths({ pinnedFaceIds: pinned })[0];
  assert.equal(top([left]).ends.keep, 'from');
  const held = top([left, right]);
  assert.equal(held.ends, null);
  const walls = [left, right].map((id) => ({ id, pinned: true }));
  assert.equal(lengthReasonKey({ walls }, held), 'pinned');
});

test('where a shared wall ends, its corner stays: at both ends, or with a pinned one', () => {
  const corner = (vertexId, moves, bend) => ({
    refs: [{ kind: 'corner', vertexId }],
    moves,
    ...(bend && { bend }),
  });
  const between = (a, b) => ({ ends: null, between: [a, b] });
  const walls = [{ id: 'w', pinned: true }, { id: 'v' }];
  const bend = (id) => corner(id, [], true);
  assert.equal(lengthReasonKey({ walls }, between(bend('a'), bend('b'))), 'bend');
  assert.equal(lengthReasonKey({ walls }, between(bend('a'), corner('b', ['w']))), 'pinnedBend');
  assert.equal(lengthReasonKey({ walls }, between(corner('a', ['w']), bend('b'))), 'pinnedBend');
  // Something else: the words for every reason.
  assert.equal(lengthReasonKey({ walls }, between(corner('a', []), corner('b', []))), 'readOnly');
  assert.equal(lengthReasonKey({ walls }, { ends: null }), 'readOnly');
});

test('a free wall or beam resting at both ends; a bent or split free wall', () => {
  const sides = [
    { pieces: [{ from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, faceId: 'top' }] },
    { pieces: [{ from: { x: 500, y: 300 }, to: { x: 0, y: 300 }, faceId: 'bottom' }] },
  ];
  const at = (kind, from, to, options) =>
    linearRestLengths(
      {
        lengths: buildingPlanLinearLengths(
          sides,
          { kind, id: 'e', start: { x: 200, y: from }, end: { x: 200, y: to }, half: 10 },
          { minLength: 0.5, ...options }
        ),
      },
      { pixel: 1 }
    );
  assert.deepEqual(reasonsOf(at('free_wall', 0, 300)), ['resting']);
  assert.deepEqual(reasonsOf(at('beam', 0, 300)), ['resting']);
  assert.deepEqual(reasonsOf(at('free_wall', 50, 200)), [null, null]);
  assert.deepEqual(reasonsOf(at('free_wall', 50, 200, { fixed: true })), ['bent']);
});

test('a column between two walls', () => {
  const sides = [
    { pieces: [{ from: { x: 0, y: 0 }, to: { x: 0, y: 300 }, faceId: 'left' }] },
    { pieces: [{ from: { x: 30, y: 300 }, to: { x: 30, y: 0 }, faceId: 'right' }] },
  ];
  const rect = { x: 0, y: 100, width: 30, height: 30 };
  const lengths = buildingPlanColumnLengths(sides, { id: 'c', rect }, { minLength: 0.5 });
  assert.deepEqual(reasonsOf(columnRestLengths({ lengths })), ['standing', null]);
});

test("a wall beam's chain and a band's", () => {
  const t = example();
  const plan = bedroom(t);
  applied(t.answer('sill'));
  const { wallBeams } = plan.snapshot();
  const band = wallBeams.find((beam) => beam.wallId === plan.row('W1').id || beam.band === 'sill');
  const chain = plan.lengths({ beamId: band.subjectId });
  const own = chain.filter((dimension) => dimension.beamId);
  assert.ok(own.length, JSON.stringify(chain.map(({ id }) => id)));
  assert.deepEqual([...new Set(reasonsOf(own, { wallBeams }))], ['band']);
  const byHand = wallBeams.map((beam) => ({ ...beam, band: null }));
  assert.deepEqual([...new Set(reasonsOf(own, { wallBeams: byHand }))], ['beam']);
});

test('the tooltip says it, worked out for the length under the pointer only', () => {
  let asked = 0;
  const pill = (x, dimension) => ({
    centre: { x, y: 0 },
    angle: 0,
    width: 40,
    height: 18,
    dimension,
  });
  const split = { ends: null, key: null };
  Object.defineProperty(split, 'between', {
    get: () => {
      asked += 1;
      return [{ refs: [{ kind: 'split' }] }, { refs: [{ kind: 'corner' }] }];
    },
  });
  const told = [];
  const canvas = {
    mode: 'select',
    readOnly: false,
    controller: { previewLength() {}, scope: { roomId: 'r' }, canEdit: () => true },
    px: (value) => value,
    worldToScreen: (point) => point,
    lengthPills: [
      pill(0, { id: 'a', ...{ ends: null } }),
      pill(200, Object.assign(split, { id: 'b' })),
    ],
    tell: (name, detail) => told.push(detail?.text),
  };
  updateLengthTip(canvas, { x: 1, y: 0 });
  assert.equal(asked, 0);
  updateLengthTip(canvas, { x: 201, y: 0 });
  updateLengthTip(canvas, { x: 202, y: 0 });
  assert.equal(asked, 1);
  assert.deepEqual(told, [planText('plan.length.readOnly'), planText('plan.length.split')]);
});

test('every reason has its words, each its own', () => {
  const keys = [
    'readOnly',
    'split',
    'pinned',
    'bend',
    'pinnedBend',
    'resting',
    'standing',
    'bent',
    'beam',
    'band',
  ];
  const words = keys.map((key) => planText(`plan.length.${key}`));
  assert.ok(
    words.every((text) => text.startsWith("Can't be typed")),
    words.join('\n')
  );
  assert.equal(new Set(words).size, keys.length);
});
