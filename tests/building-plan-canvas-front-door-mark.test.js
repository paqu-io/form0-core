import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { frontTransform } from '../src/building-plan/canvas/front/front-camera.js';
import { frontShapes } from '../src/building-plan/canvas/front/front-shapes.js';

// Door swing, Front (aligned 2026-12-17): a door's elevation mark, two thin lines from the
// handle side's top and bottom corners meeting at the middle of the hinge side; solid when it
// opens toward the viewer (into this room), dashed when away. Core gives the swing as seen from
// inside the room (`swing: { hinge: 'left' | 'right', toward }`). A 5 × 3 m wall in a 960 × 484
// panel draws at 100 px/m from x 210, the floor at y 348; a door 1–2 m along, 2 m high is the box
// x 310..410, y 148..348.

const BOX = { width: 960, height: 484 };

function wall(swing, kind = 'door') {
  return {
    roomId: 'bedroom',
    faceId: 'f1',
    freeWall: false,
    length: 5,
    folds: [],
    pieces: [{ faceId: 'f1', label: 'W1', from: 0, to: 5, height: 3, drawnHeight: 3, shown: true }],
    openings: [
      {
        subjectId: 'door',
        faceId: 'f1',
        kind,
        name: 'D1',
        from: 1,
        to: 2,
        bottom: 0,
        top: 2,
        ...(swing ? { swing } : {}),
      },
    ],
    beams: [],
    problems: [],
    levels: [0, 2, 3],
    fit: { length: 5, height: 3 },
  };
}
const markOf = (swing, kind) => {
  const view = wall(swing, kind);
  return frontShapes(view, frontTransform(view, BOX)).openings[0].swing;
};

describe("a door's elevation mark", () => {
  it('hinged on the left, opening toward the viewer: solid, meeting at the left side', () => {
    assert.deepEqual(markOf({ hinge: 'left', toward: true }), {
      d: 'M410 148 L310 248 L410 348',
      away: false,
    });
  });

  it('hinged on the right, opening away: dashed, meeting at the right side', () => {
    assert.deepEqual(markOf({ hinge: 'right', toward: false }), {
      d: 'M310 148 L410 248 L310 348',
      away: true,
    });
  });

  // A window's mark: building-plan-front-window-mark.test.js (windows, 2026-12-17).
  it('none for a door without its swing', () => {
    assert.equal(markOf(null), null);
  });
});
