import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { frontTransform } from '../src/building-plan/canvas/front/front-camera.js';
import { frontShapes } from '../src/building-plan/canvas/front/front-shapes.js';

// Windows, Front (aligned 2026-12-17): a single casement gets the door's mark, two thin lines
// from the handle side's top and bottom corners meeting at the middle of the hinge side; a double
// casement two half marks meeting at the outer jambs, and a thin centre line where its sashes
// meet. Solid when it opens toward the viewer (into this room), dashed when away; the centre
// line always solid. Before the CLI unit (aligned 2026-12-17): the marks only with the option
// (`FormRenderer`'s `buildingPlanWindowSwing`, off by default); without it a double casement
// keeps its centre line. Core gives the swing as seen from inside the room (`swing: { hinge: 'left' |
// 'right' | null, toward, sashes }`). A 5 × 3 m wall in a 960 × 484 panel draws at 100 px/m from
// x 210, the floor at y 348; a window 1–2.2 m along, from 0.9 to 2.1 m, is the box x 310..430,
// y 138..258.

const BOX = { width: 960, height: 484 };

function wall(swing) {
  return {
    roomId: 'bedroom',
    faceId: 'f1',
    freeWall: false,
    length: 5,
    folds: [],
    pieces: [{ faceId: 'f1', label: 'W1', from: 0, to: 5, height: 3, drawnHeight: 3, shown: true }],
    openings: [
      {
        subjectId: 'window',
        faceId: 'f1',
        kind: 'window',
        name: 'W1',
        from: 1,
        to: 2.2,
        bottom: 0.9,
        top: 2.1,
        ...(swing ? { swing } : {}),
      },
    ],
    beams: [],
    problems: [],
    levels: [0, 0.9, 2.1, 3],
    fit: { length: 5, height: 3 },
  };
}
const markOf = (swing, windowSwing = true) => {
  const view = wall(swing);
  return frontShapes(view, frontTransform(view, BOX), { windowSwing }).openings[0].swing;
};

describe("a window's elevation mark", () => {
  it('a single casement hinged on the left, opening toward the viewer: solid, as a door’s', () => {
    assert.deepEqual(markOf({ hinge: 'left', toward: true, sashes: 1 }), {
      d: 'M430 138 L310 198 L430 258',
      away: false,
    });
  });

  it('a single casement hinged on the right, opening away: dashed', () => {
    assert.deepEqual(markOf({ hinge: 'right', toward: false, sashes: 1 }), {
      d: 'M310 138 L430 198 L310 258',
      away: true,
    });
  });

  it('a double casement: two half marks meeting at the outer jambs, and the centre line', () => {
    assert.deepEqual(markOf({ hinge: null, toward: false, sashes: 2 }), {
      d: 'M370 138 L310 198 L370 258 M370 138 L430 198 L370 258',
      away: true,
      centre: 'M370 138 L370 258',
    });
  });

  it('none without its swing', () => {
    assert.equal(markOf(null), null);
  });

  it('without the option: none for a single casement; a double keeps its centre line', () => {
    assert.equal(markOf({ hinge: 'left', toward: true, sashes: 1 }, false), null);
    assert.deepEqual(markOf({ hinge: null, toward: false, sashes: 2 }, false), {
      centre: 'M370 138 L370 258',
    });
    // Off by default.
    const view = wall({ hinge: 'left', toward: true, sashes: 1 });
    assert.equal(frontShapes(view, frontTransform(view, BOX)).openings[0].swing, null);
  });
});
