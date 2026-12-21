import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Diagonals G4, the page's finding 1 (2026-12-20): the Bedroom's face of the wall it shares with
// Room 2, dragged towards Room 2, stayed where it was for any drag shallower than the wall (plus
// the 8 px tolerance), on the square plan too; only Alt moved it. Room 2's W5 lies in line with
// the shared wall's far face, and the snap's capture across the band (opposing faces bound the
// same material) held the face at W5's face less the wall's width: where it already was.

const f = createBuildingPlanExample();

/** The canvas controller on the example (`slanted`: Room 2's north-east corner to y 2.6). */
function canvas(slanted) {
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
  });
  if (slanted) {
    const room2 = session.getSnapshot().floors[0].rooms[1];
    const vertex = room2.vertices.find((v) => v.x === 8 && v.y === 3.2);
    const moved = session.apply({
      floorId: f.floorId,
      type: 'move_corner',
      roomId: room2.id,
      vertexId: vertex.id,
      point: { x: 8, y: 2.6 },
    });
    assert.equal(moved.status, 'applied', JSON.stringify(moved.issues));
  }
  let record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  const view = controller.getSnapshot();
  const [bedroom, room2] = view.rooms;
  // The Bedroom's face of the shared wall: its physical wall is also one of Room 2's.
  const face = view.walls.find(
    (wall) =>
      wall.roomId === bedroom.id &&
      wall.points.length === 2 &&
      view.walls.some(
        (other) => other.roomId === room2.id && other.physicalWallId === wall.physicalWallId
      )
  );
  assert.ok(face, "the Bedroom's face of the shared wall");
  return { controller, face, roomId: bedroom.id, g: controller.gridSize };
}

/** How far (metres, down on screen) a continuous drag of `face` released `by` lower lands. */
function release({ controller, face, roomId, g }, by, zoom) {
  controller.interaction.begin();
  let points;
  for (let step = 1; step <= 24; step++)
    points = controller.interaction.snapWallTranslation(
      face.points.map((point) => ({ ...point, y: point.y + (by * g * step) / 24 })),
      {
        roomId,
        faceId: face.id,
        physicalWallId: face.physicalWallId,
        originalPoints: face.points,
        zoom,
      }
    );
  return Math.round(((points[0].y - face.points[0].y) / g) * 1000) / 1000;
}

for (const slanted of [false, true])
  test(`the shared wall's face drags into the room across it (${slanted ? 'slanted' : 'square'})`, () => {
    const view = canvas(slanted);
    try {
      // 4.85: the test page's zoom at 97 %; 4: a little further out. Within 8 px of where it
      // started (13 px once caught: 0.13 m at 4.85, 0.16 m at 4) any wall goes back there; past
      // that, before this fix, Room 2's W5 held it there up to 0.3 m.
      for (const zoom of [4, 4.85])
        for (const by of [0.2, 0.25, 0.3])
          assert.equal(release(view, by, zoom), by, `zoom ${zoom}, released ${by} m lower`);
      assert.equal(release(view, 0.15, 4.85), 0.15);
    } finally {
      view.controller.dispose();
    }
  });

test("released near where it started, the shared wall's face still returns there", () => {
  for (const slanted of [false, true]) {
    const view = canvas(slanted);
    try {
      for (const by of [0.01, 0.1, -0.01, -0.1])
        assert.equal(release(view, by, 4.85), 0, `${slanted} ${by}`);
    } finally {
      view.controller.dispose();
    }
  }
});
