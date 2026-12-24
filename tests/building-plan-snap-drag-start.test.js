import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, writeBuildingPlanRecord } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { managedCanvas } from './helpers/managed-canvas.js';
import { plan as examplePlan } from './helpers/example-rounds.js';

// In an open entry, a wall or corner dragged on is pulled to where it stood before the drags it
// goes on with (chunk 6; agreed 2026-12-23): back near its start it lands on it. On a slant no
// other wall lies in line with the start, nor beside an outside wall on the square plan.
// The example: the Bedroom (0..5 × 0..3) over Room 2 (3..8 × 3.2..6.2), W3.1 their shared wall (x
// 3..5). c1: Room 2's top-right corner at y 2.6, so W3.1 rises to the right.

/** The test page's zoom at 97 %, where the 8 px a pull reaches are 0.082 m, held 0.134 m. */
const ZOOM = 4.85;
const NEAR = [0, 0.01, 0.03, 0.05, -0.02, -0.05];

/**
 * An entry's canvas on the plan `name`, in room `index`: drags as a host makes them. `before`:
 * drags of the plan before the entry opens.
 */
function entry(name, index, before = () => {}) {
  const drawn = examplePlan(name);
  before(drawn);
  const host = managedCanvas({ snapshot: drawn.session.getSnapshot() });
  host.open(index);
  let issues = [];
  const controller = host.controller({ reportIssues: (found) => (issues = found) });
  const g = controller.gridSize;
  const room = () => controller.getSnapshot().rooms[index];
  const rows = () => controller.getSnapshot().walls.filter((wall) => wall.roomId === room().id);
  const idOf = (label) => rows().find((wall) => wall.displayLabel === label).id;
  /** The row dragged `by` metres down on screen in small moves: where it would land. */
  const drag = (id, by, options = {}) => {
    const wall = rows().find((row) => row.id === id);
    controller.interaction.begin();
    let points;
    for (let step = 1; step <= 40; step++)
      points = controller.interaction.snapWallTranslation(
        wall.points.map((point) => ({ ...point, y: point.y + (by * g * step) / 40 })),
        {
          roomId: wall.roomId,
          faceId: id,
          physicalWallId: wall.physicalWallId,
          originalPoints: wall.points,
          zoom: ZOOM,
          ...options,
        }
      );
    return { points, by: (points[0].y - wall.points[0].y) / g };
  };
  const drop = async (id, by, options) => {
    const { points } = drag(id, by, options);
    assert.ok(await controller.updateWall(id, points), JSON.stringify(issues));
    controller.interaction.reset();
  };
  const cornerAt = (x, y) =>
    controller
      .getSnapshot()
      .corners.find(
        ({ roomId, point }) =>
          roomId === room().id && Math.hypot(point.x / g - x, point.y / g - y) < 1e-3
      );
  const dragCorner = (corner, by, options = {}) => {
    controller.interaction.begin();
    let point;
    for (let step = 1; step <= 40; step++)
      point = controller.interaction.snapCorner(
        { x: corner.point.x, y: corner.point.y + (by * g * step) / 40 },
        {
          roomId: corner.roomId,
          vertexId: corner.id,
          originalPoint: corner.point,
          zoom: ZOOM,
          ...options,
        }
      );
    return { point, by: (point.y - corner.point.y) / g };
  };
  const dropCorner = async (corner, by) => {
    const { point } = dragCorner(corner, by);
    const done = await controller.updateCorner(corner.roomId, corner.id, point);
    assert.ok(done, JSON.stringify(issues));
    controller.interaction.reset();
  };
  const outlines = () =>
    host.plan().floors[0].rooms.map(({ vertices }) => vertices.map(({ x, y }) => [x, y]));
  return { ...host, controller, g, idOf, drag, drop, cornerAt, dragCorner, dropCorner, outlines };
}
const near = (a, b, told) => assert.ok(Math.abs(a - b) < 1e-5, `${told}: ${a}, not ${b}`);

test('a slanted shared wall dragged back near its start lands on it', async () => {
  for (const [room, away] of [
    [0, -0.3],
    [1, 0.3],
    [0, -1.2],
  ]) {
    const p = entry('c1', room);
    try {
      const start = p.outlines();
      const id = p.idOf('W3.1');
      await p.drop(id, away);
      for (const off of NEAR)
        near(p.drag(id, -away + off).by, -away, `room ${room}, ${away}, back ${off} off`);
      // Past the pull's reach it goes on the centimetre, as anywhere.
      near(p.drag(id, -away / 2).by, -away / 2, `room ${room}, half way back`);
      await p.drop(id, -away + 0.03);
      assert.deepEqual(p.outlines(), start);
    } finally {
      p.controller.dispose();
    }
  }
});

test('an outside wall does too, and after several drags the start is the first one’s', async () => {
  const p = entry('square', 0);
  try {
    const start = p.outlines();
    const id = p.idOf('W1');
    await p.drop(id, -0.4);
    await p.drop(id, 0.15);
    near(p.drag(id, 0.21).by, 0.25, 'back in two');
    await p.drop(id, 0.29);
    assert.deepEqual(p.outlines(), start);
  } finally {
    p.controller.dispose();
  }
});

test('a wall the rooms’ parting gave another id is pulled as well', async () => {
  const p = entry('c1', 1);
  try {
    const start = p.outlines();
    await p.drop(p.idOf('W3.1'), 0.9);
    const id = p.idOf('W3.2');
    near(p.drag(id, -0.86).by, -0.9, 'the moved side, W3.2 now');
    await p.drop(id, -0.93);
    assert.deepEqual(p.outlines(), start);
  } finally {
    p.controller.dispose();
  }
});

test('a corner dragged back near its start lands on it', async () => {
  const p = entry('c1', 1);
  try {
    const start = p.outlines();
    await p.dropCorner(p.cornerAt(8, 2.6), -0.3);
    const corner = p.cornerAt(8, 2.3);
    for (const off of [0, 0.01, -0.02, -0.05])
      near(p.dragCorner(corner, 0.3 + off).by, 0.3, `back ${off} off`);
    // Another corner, 3.7 cm past the start: the nearest pulls.
    near(p.dragCorner(corner, 0.33).by, 0.336786, 'past the start, by the other corner');
    near(p.dragCorner(corner, 0.15).by, 0.15, 'half way back');
    await p.dropCorner(corner, 0.26);
    assert.deepEqual(p.outlines(), start);
  } finally {
    p.controller.dispose();
  }
});

test('a wall in line pulls it too: the nearest of the two', async () => {
  // Room 2's W5 5 cm lower than W3.1 beside it, before the entry.
  const lowered = (drawn) => {
    const wall = drawn.floor().walls.find((entry) => entry.autoLabel === 'W5');
    const face = drawn.floor().rooms[1].faces.find((entry) => entry.wallId === wall.id);
    drawn.applied(face.id, -0.05);
  };
  const p = entry('square', 1, lowered);
  try {
    const id = p.idOf('W5');
    await p.drop(id, -0.4);
    for (const [by, to] of [
      [0.34, 0.35],
      [0.36, 0.35],
      [0.39, 0.4],
      [0.43, 0.4],
    ])
      near(p.drag(id, by).by, to, `back ${by}`);
  } finally {
    p.controller.dispose();
  }
});

test('dragged further away, it isn’t pulled back', async () => {
  const p = entry('c1', 0);
  try {
    const id = p.idOf('W3.1');
    await p.drop(id, -0.2, { bypass: true });
    await p.drop(id, 0.15, { bypass: true });
    // 5 cm off its start, and dragged away from it: past the hold on where this drag began.
    for (const by of [-0.15, -0.2]) near(p.drag(id, by).by, by, `${by} further`);
    near(p.drag(id, 0.02).by, 0.05, 'towards it, it lands on it');
  } finally {
    p.controller.dispose();
  }
});

test('the guide runs along the wall where it stood', async () => {
  const p = entry('c1', 0);
  try {
    const id = p.idOf('W3.1');
    await p.drop(id, -0.3);
    p.drag(id, 0.27);
    const [guide, ...others] = p.controller.interaction.getGuides();
    assert.deepEqual(others, []);
    const ends = [guide.from, guide.to].sort((a, b) => a.x - b.x);
    for (const [end, x, y] of [
      [ends[0], 2.988, 3],
      [ends[1], 5, 2.7586],
    ])
      assert.ok(Math.hypot(end.x / p.g - x, end.y / p.g - y) < 1e-3, JSON.stringify(guide));
  } finally {
    p.controller.dispose();
  }
});

test('Alt, or snapping turned off, drops the pull', async () => {
  const p = entry('c1', 0);
  try {
    const id = p.idOf('W3.1');
    await p.drop(id, -0.3);
    near(p.drag(id, 0.27, { bypass: true }).by, 0.27, 'Alt');
    p.controller.setEditingPolicy({ ...p.controller.editingPolicy, snapping: false });
    near(p.drag(id, 0.27).by, 0.27, 'snapping off');
  } finally {
    p.controller.dispose();
  }
});

test('what ends the row ends the pull: another wall’s drag, an Undo, a wall pinned', async () => {
  const between = {
    'another wall': (p) => p.drop(p.idOf('W1'), -0.2),
    'an Undo': async (p) => {
      await p.drop(p.idOf('W3.1'), -0.3);
      p.editor.undo({ scopeId: 'room-entry' });
      p.controller.syncFromState();
    },
    'a wall pinned': (p) => p.controller.toggleWallPin(p.idOf('W1')),
  };
  for (const [what, act] of Object.entries(between)) {
    const p = entry('c1', 0);
    try {
      const id = p.idOf('W3.1');
      await p.drop(id, -0.3);
      await act(p);
      near(p.drag(id, 0.27).by, 0.27, what);
    } finally {
      p.controller.dispose();
    }
  }
});

test('outside an entry a wall is pulled to nothing it left', async () => {
  const f = createBuildingPlanExample();
  let record = writeBuildingPlanRecord({
    meta: f.meta,
    plan: examplePlan('c1').session.getSnapshot(),
  });
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  try {
    assert.deepEqual(controller.dragStart({ faceId: [...controller.walls.keys()][0] }), []);
  } finally {
    controller.dispose();
  }
});
