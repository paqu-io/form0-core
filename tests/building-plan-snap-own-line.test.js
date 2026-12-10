import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, writeBuildingPlanRecord } from '../src/index.js';
import { fixture } from './helpers/building-plan-reconciliation.js';
import { sharedFacePair } from './helpers/building-plan-v2.js';

// G31 (2026-12-10): a stretch of the top-left room's bottom wall moved up 0.3 could not be dragged
// back onto the room's line (y 3) with magnets on. A 0.5 wall meeting the stretch end to end
// captured every release across its band and lined up centrelines (the stretch's face at 2.85);
// the room's own 0.5 wall in line pulled centrelines too (3.15). Exterior 0.5, interior 0.2.

/** The canvas controller on the fixture's plan, its top-left room's bottom face over `span`. */
function canvas(f, span) {
  let record = writeBuildingPlanRecord({ meta: f.meta, plan: f.domain.getSnapshot() });
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  const g = controller.gridSize;
  const view = controller.getSnapshot();
  const roomId = view.rooms[0].id;
  const face = view.walls.find(
    (wall) =>
      wall.roomId === roomId &&
      wall.points.length === 2 &&
      Math.abs(wall.points[0].y - wall.points[1].y) < 1e-6 &&
      wall.points[0].y > g &&
      Math.abs(Math.min(...wall.points.map((point) => point.x)) - span[0] * g) < 1e-6 &&
      Math.abs(Math.max(...wall.points.map((point) => point.x)) - span[1] * g) < 1e-6
  );
  assert.ok(face, `the top-left room's bottom face over ${span}`);
  return { controller, face, roomId, g };
}

/** Where a continuous drag of `face` released at `y` (metres) lands, as the hosts snap it. */
function release({ controller, face, roomId, g }, y, zoom) {
  controller.interaction.begin();
  let points;
  for (let step = 1; step <= 24; step++)
    points = controller.interaction.snapWallTranslation(
      face.points.map((point) => ({
        ...point,
        y: point.y + ((y * g - face.points[0].y) * step) / 24,
      })),
      {
        roomId,
        faceId: face.id,
        physicalWallId: face.physicalWallId,
        originalPoints: face.points,
        zoom,
      }
    );
  return Math.round((points[0].y / g) * 1000) / 1000;
}

test('move_wall, "Keep previous values": the moved stretch drags back onto the room line (G31)', () => {
  const f = fixture(0.5, 0.2, { sharedWallDrag: 'move_wall' });
  f.domain.setEditingPolicy({ inheritedChangePolicy: 'ask', sharedWallDrag: 'move_wall' });
  const faceId = sharedFacePair(f.domain.getSnapshot().floors[0])[0];
  let result = f.domain.apply({ type: 'resize_face', floorId: f.floorId, faceId, distance: -0.3 });
  assert.equal(result.status, 'pending');
  result = f.domain.resolveUIRequest(result.uiOperations[0].params.requestId, {
    value: 'preserve',
  });
  assert.equal(result.status, 'applied');
  const view = canvas(f, [3, 5]);
  try {
    for (const zoom of [1, 4]) {
      for (const y of [2.95, 3, 3.05])
        assert.equal(release(view, y, zoom), 3, `zoom ${zoom}, released at ${y}`);
      // The 0.5 wall meeting it end to end still lines up its centreline when released near it.
      assert.equal(release(view, 2.87, zoom), 2.85, `zoom ${zoom}`);
    }
  } finally {
    view.controller.dispose();
  }
});

test("web's settings: a 0.5 wall moved up drags back beside the 0.2 shared wall (G31)", () => {
  const f = fixture(0.5, 0.2);
  const before = canvas(f, [0, 3]);
  before.controller.dispose();
  f.move(before.face.id, -0.3);
  const view = canvas(f, [0, 3]);
  try {
    assert.equal(view.face.points[0].y / view.g, 2.7);
    for (const zoom of [1, 4])
      for (const y of [2.95, 3, 3.05])
        assert.equal(release(view, y, zoom), 3, `zoom ${zoom}, released at ${y}`);
  } finally {
    view.controller.dispose();
  }
});
