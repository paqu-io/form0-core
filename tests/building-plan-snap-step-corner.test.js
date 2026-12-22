import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// A dragged wall is pulled to the corner where its step closes, also when the wall beyond the step
// is slanted (chunk 6; agreed 2026-12-22). Parallel, the wall beyond pulls it already. On c0 (Room
// 2's north-west corner at y 2.6) the Bedroom's W3 (y 3, x 0 to 2.8) stands a step below the end of
// the slanted W3.1; on c1 (its north-east corner) W3 meets W3.1 at a bend.

const f = createBuildingPlanExample();
/** W3.1's end over W3 on c0 (`building-plan-derived-slanted-step.test.js`): 0.625435 m up. */
const CORNER = { x: 2.8, y: 2.374565 };
const UP = CORNER.y - 3;
/** Where W3.1 meets the room side of Room 2's left wall. */
const INNER = { x: 3, y: 2.398565 };
/** The test page's zoom at 97 %, where the 8 px a pull reaches are 0.082 m, held 0.134 m. */
const ZOOM = 4.85;

/** The canvas on the example, slanted: the walls by label, and a drag as a host makes it. */
function canvas(name) {
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
  });
  const room2 = session.getSnapshot().floors[0].rooms[1];
  const vertex = room2.vertices.find((v) => v.x === (name === 'c1' ? 8 : 3) && v.y === 3.2);
  const moved = session.apply({
    floorId: f.floorId,
    type: 'move_corner',
    roomId: room2.id,
    vertexId: vertex.id,
    point: { x: vertex.x, y: 2.6 },
  });
  assert.equal(moved.status, 'applied', JSON.stringify(moved.issues));
  let record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  let issues = [];
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
    reportIssues: (found) => (issues = found),
    editingPolicy: { inheritedChangePolicy: 'apply' },
  });
  const g = controller.gridSize;
  const row = (label) => {
    const view = controller.getSnapshot();
    const wall = view.walls.find(
      (entry) => entry.roomId === view.rooms[0].id && entry.displayLabel === label
    );
    assert.ok(wall, `the Bedroom's ${label}`);
    return wall;
  };
  /** The wall dragged `by` metres down on screen in small moves: its points, not released. */
  const drag = (label, by, options = {}) => {
    const face = row(label);
    controller.interaction.begin();
    let points;
    for (let step = 1; step <= 40; step++)
      points = controller.interaction.snapWallTranslation(
        face.points.map((point) => ({ ...point, y: point.y + (by * g * step) / 40 })),
        {
          roomId: face.roomId,
          faceId: face.id,
          physicalWallId: face.physicalWallId,
          originalPoints: face.points,
          zoom: ZOOM,
          ...options,
        }
      );
    return { face, points, by: (points[0].y - face.points[0].y) / g };
  };
  const drop = async (label, by, options) => {
    const { face, points } = drag(label, by, options);
    assert.ok(await controller.updateWall(face.id, points), JSON.stringify(issues));
    controller.interaction.reset();
  };
  const outline = () =>
    controller.getSnapshot().rooms[0].vertices.map(({ x, y }) => ({ x: x / g, y: y / g }));
  return { controller, drag, drop, outline, g };
}

const near = (a, b) => Math.abs(a - b) < 1e-5;
const has = (outline, point) => outline.some((v) => near(v.x, point.x) && near(v.y, point.y));

test('W3 dragged up near the end of the slanted W3.1 goes into line with it', () => {
  const { controller, drag } = canvas('c0');
  try {
    for (const by of [-0.55, -0.6, -0.64, -0.7])
      assert.ok(near(drag('W3', by).by, UP), `released ${by}: ${drag('W3', by).by}`);
    // Past the pull's reach it goes on the centimetre, as anywhere.
    for (const by of [-0.4, -0.5, -0.8, -1.2])
      assert.ok(near(drag('W3', by).by, by), `released ${by}: ${drag('W3', by).by}`);
  } finally {
    controller.dispose();
  }
});

test('the guide runs along W3 up to that corner', () => {
  const { controller, drag, g } = canvas('c0');
  try {
    drag('W3', -0.6);
    const [guide, ...others] = controller.interaction.getGuides();
    assert.deepEqual(others, []);
    const ends = [guide.from, guide.to].map(({ x, y }) => ({ x: x / g, y: y / g }));
    assert.ok(has(ends, CORNER), JSON.stringify(ends));
    assert.ok(has(ends, { x: 0, y: CORNER.y }), JSON.stringify(ends));
  } finally {
    controller.dispose();
  }
});

test('Alt drops this pull too', () => {
  const { controller, drag } = canvas('c0');
  try {
    assert.ok(near(drag('W3', -0.6, { bypass: true }).by, -0.6));
  } finally {
    controller.dispose();
  }
});

test('released there W3 has no step, and from there it goes on, or back, with one', async () => {
  for (const [then, step] of [
    // Up, in line with Room 2's wall (x 2.8 to 3.0) from its room side; down, from the other.
    [-0.3, [INNER, { x: 3, y: CORNER.y - 0.3 }]],
    [0.3, [CORNER, { x: 2.8, y: CORNER.y + 0.3 }]],
  ]) {
    const { controller, drop, outline } = canvas('c0');
    try {
      await drop('W3', -0.6);
      assert.ok(has(outline(), CORNER) && has(outline(), { x: 0, y: CORNER.y }), 'in line');
      assert.equal(outline().filter((v) => near(v.x, 2.8)).length, 1, 'no step');
      await drop('W3', then);
      assert.ok(
        step.every((point) => has(outline(), point)),
        JSON.stringify(outline())
      );
      // And back: the same pull, from either side.
      await drop('W3', -then * 0.9);
      assert.ok(
        [CORNER, { x: 0, y: CORNER.y }].every((point) => has(outline(), point)),
        JSON.stringify(outline())
      );
    } finally {
      controller.dispose();
    }
  }
});

test('on c1, W3 dragged up and saved is pulled back to the bend where it was', async () => {
  const { controller, drop, outline } = canvas('c1');
  try {
    const before = outline();
    await drop('W3', -0.4);
    assert.ok(!has(outline(), { x: 0, y: 3 }));
    await drop('W3', 0.36);
    assert.equal(outline().length, before.length);
    assert.ok(
      before.every((point) => has(outline(), point)),
      JSON.stringify(outline())
    );
  } finally {
    controller.dispose();
  }
});

test('the slanted shared wall itself is not pulled down onto W3', () => {
  // Landed on W3's end it couldn't be dragged back.
  const { controller, drag } = canvas('c0');
  try {
    const { points, face } = drag('W3.1', 0.6);
    const free = drag('W3.1', 0.6, { bypass: true });
    assert.ok(near(points[0].y, free.points[0].y), `${points[0].y - face.points[0].y}`);
  } finally {
    controller.dispose();
  }
});
