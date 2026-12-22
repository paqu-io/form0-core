import test from 'node:test';
import assert from 'node:assert/strict';
import { writeBuildingPlanRecord } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { buildingPlanCanvasSnapshot } from '../src/building-plan/canvas-controller.js';
import { plan } from './helpers/example-rounds.js';

// A covered stretch of a room's line (a cap, rule F4) has no row: a canvas picks and lights up its
// wall over it from the snapshot's `extentPoints` (2026-12-22). So over any plan, each cap must lie
// on exactly one of its room's rows' extents, and that row must be its own wall's. Its plaster is that
// wall's too: what a click selects and what is drawn there agree.

const { meta } = createBuildingPlanExample();

/** Whether `point` lies on the straight line from the first to the last of `points`, in metres. */
function lies(point, points, within = 1e-4) {
  const [a, b] = [points[0], points.at(-1)];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
  const along = (point.x - a.x) * ux + (point.y - a.y) * uy;
  const off = Math.abs((point.x - a.x) * uy - (point.y - a.y) * ux);
  return off < within && along > -within && along < length + within;
}

/** The plan's caps, each with the rows of its room whose extent runs over it, and whose plaster. */
function caps(session) {
  const snapshot = session.getSnapshot();
  const without = (room) => {
    const bound = new Set(room.faces.flatMap((face) => face.edgeIds));
    return room.edges.filter((edge) => !bound.has(edge.id));
  };
  if (!snapshot.floors[0].rooms.some((room) => without(room).length)) return [];
  const record = writeBuildingPlanRecord({
    meta,
    plan: snapshot,
    record: { values: {}, repeatable: {} },
  });
  const { walls, plasterSurfaces } = buildingPlanCanvasSnapshot({
    meta,
    plan: snapshot,
    record,
    gridSize: 1,
  });
  return snapshot.floors[0].rooms.flatMap((room) => {
    const vertex = (id) => room.vertices.find((entry) => entry.id === id);
    return without(room).map((edge) => {
      const [a, b] = [vertex(edge.startId), vertex(edge.endId)];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      return {
        wallId: edge.profile?.wallId,
        rows: walls.filter(
          (wall) => wall.roomId === room.id && wall.extentPoints && lies(middle, wall.extentPoints)
        ),
        // Over all of it; the walls' bodies meet within 2 mm of the room's line at a slant.
        plaster: [0.1, 0.5, 0.9].map((t) => {
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const point = { x: a.x + dx * t, y: a.y + dy * t };
          const over = plasterSurfaces.filter(
            (entry) =>
              entry.roomId === room.id &&
              Math.abs(entry.normal.x * dx + entry.normal.y * dy) < 0.2 * Math.hypot(dx, dy) &&
              lies(point, [entry.from, entry.to], 0.002)
          );
          return [...new Set(over.map((entry) => entry.wallId))].join();
        }),
      };
    });
  });
}

test('every covered stretch lies on the extent of one row of its room, its own wall’s', () => {
  let seen = 0;
  for (const name of ['square', 'c0', 'c1'])
    for (const answers of [true, false]) {
      const { rooms } = plan(name, 'move_wall', false, answers).floor();
      for (const [roomIndex, room] of rooms.entries())
        for (const [faceIndex] of room.faces.entries())
          for (const distance of [-0.18, 0.3, 0.6]) {
            const p = plan(name, 'move_wall', false, answers);
            const face = p.floor().rooms[roomIndex].faces[faceIndex];
            if (p.drag(face.id, distance).status !== 'applied') continue;
            for (const { wallId, rows, plaster } of caps(p.session)) {
              const where = `${name}, room ${roomIndex + 1}, row ${faceIndex + 1}, ${distance} m`;
              assert.ok(wallId, `${where}: a stretch without a row has a source wall`);
              assert.deepEqual(
                rows.map((row) => row.physicalWallId),
                [wallId],
                where
              );
              assert.deepEqual(plaster, [wallId, wallId, wallId], `${where}: its plaster`);
              seen += 1;
            }
          }
    }
  assert.ok(seen > 50, `only ${seen} covered stretches in these plans`);
});
