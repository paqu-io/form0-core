import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { frontTransform } from '../src/building-plan/canvas/front/front-camera.js';
import { frontChains } from '../src/building-plan/canvas/front/front-chains.js';
import { beamName } from '../src/building-plan/canvas/front/front-names.js';
import { frontShapes } from '../src/building-plan/canvas/front/front-shapes.js';

// Front at a phone's width (2026-12-27): nothing written on it crosses anything else. The boxes are
// in px; the wall is 5 m long and 3 m high, at 60 px/m from x 0, its floor at y 180.

const BOX = { width: 300, height: 180 };
const NONE = { left: 0, right: 0, top: 0, bottom: 0 };
const wall = (overrides = {}) => ({
  faceId: 'f1',
  length: 5,
  folds: [],
  pieces: [{ faceId: 'f1', label: 'W1', from: 0, to: 5, height: 3, drawnHeight: 3, shown: true }],
  openings: [],
  beams: [],
  problems: [],
  levels: [0, 3],
  fit: { length: 5, height: 3 },
  ...overrides,
});
const place = (view) => frontTransform(view, BOX, undefined, NONE);

describe("a beam's name on Front", () => {
  const band = { x: 0, y: 40, w: 300, h: 18 };
  const y = 52.5;
  const at = (others, name = { width: 60, atEnd: true }) => beamName(band, name, others);

  it('stands at its usual place while nothing crosses it there', () => {
    assert.deepEqual(at([]), { x: 294, y, anchor: 'end' });
    assert.deepEqual(at([], { width: 60, atEnd: false }), { x: 150, y, anchor: 'middle' });
    // A window that ends under the letters, a door elsewhere along it.
    assert.equal(at([{ x: 200, y: 56, w: 90, h: 80 }]).x, 294);
    assert.equal(at([{ x: 20, y: 30, w: 60, h: 150 }]).x, 294);
  });

  it('moves along it to a stretch that is clear and wide enough', () => {
    const near = { x: 210, y: 45, w: 50, h: 90 };
    assert.deepEqual(at([near]), { x: 204, y, anchor: 'end' });
    // The stretch before that one is too short for it.
    assert.equal(at([near, { x: 150, y: 45, w: 30, h: 90 }]).x, 144);
    const middle = { x: 120, y: 45, w: 60, h: 90 };
    assert.equal(at([middle], { width: 60, atEnd: false }).x, 60);
  });

  it('stays where it is looked for when no stretch is wide enough', () => {
    const everywhere = [0, 60, 120, 180, 240].map((x) => ({ x: x + 20, y: 45, w: 30, h: 90 }));
    assert.equal(at(everywhere).x, 294);
  });

  it("is moved in the wall's layout by a window that reaches into its band", () => {
    const view = wall({
      beams: [
        { subjectId: 'lintel', faceId: 'f1', band: 'lintel', name: 'Lintel band' },
        { subjectId: 'ring', faceId: 'f1', band: 'ring', name: 'Ring beam' },
      ].map((beam, i) => ({ ...beam, from: 0, to: 5, bottom: 2.1 + i * 0.6, top: 2.4 + i * 0.6 })),
      openings: [
        { subjectId: 'w', faceId: 'f1', kind: 'window', name: 'WN1' },
        // Under its band: not in the way.
        { subjectId: 'd', faceId: 'f1', kind: 'door', name: 'D1', from: 0.5, to: 1.4, top: 2.1 },
      ].map((opening) => ({ from: 3.2, to: 4.2, bottom: 0.9, top: 2.3, ...opening })),
    });
    const [lintel, ring] = frontShapes(view, place(view)).beams;
    assert.equal(lintel.label.x, 3.2 * 60 - 6);
    assert.equal(ring.label.x, 294);
  });
});

describe('the lengths along the bottom', () => {
  const pillsOf = (stops, format) => {
    const openings = [];
    for (let i = 0; i + 1 < stops.length; i += 2)
      openings.push({ faceId: 'f1', subjectId: `o${i}`, from: stops[i], to: stops[i + 1] });
    const view = wall({ openings });
    return frontChains(view, place(view), format).bottom.pills;
  };
  const covers = (a, b) =>
    Math.abs(a.y - b.y) < 18 && Math.abs(a.x - b.x) < (a.width + b.width) / 2;

  it('take the chain itself when both sides of it are taken', () => {
    // As wide as feet and inches with a sixteenth.
    const pills = pillsOf([0.7, 1.4, 2.1, 2.8], () => `2' 11 7/16"`);
    assert.equal(pills.length, 5);
    assert.deepEqual(
      pills.map((pill) => pill.y - 214),
      // The last has room on it for itself.
      [-20, 20, 0, -20, 0]
    );
    for (const pill of pills)
      for (const other of pills) assert.ok(pill === other || !covers(pill, other));
  });

  it('keep to up and down where that is enough', () => {
    const pills = pillsOf([0.2, 2.4, 2.6, 4.8], (metres) => metres.toFixed(2));
    assert.deepEqual(
      pills.map((pill) => pill.y - 214),
      [-20, 0, 20, 0, -20]
    );
  });
});
