import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { newFreeWallFace, newFreeWallWidth } from '../src/building-plan/free-wall-lines.js';

// Step 2, 2b (decisions D1 and D2, 2026-11-23): the canvas snapshot's plaster surfaces, every
// visible face of the floor's wall material with the plaster that finishes it. Checked as
// invariants (every surface has an owner; each room's outline, doors and windows left out, is
// covered exactly once) and on the hand test's cases: a cap continues the row in line with it, a
// wall's exposed end the outside face round its corner. The example's Bedroom is 0..5 × 0..3 m;
// the room below shares W3.1 (y 3..3.2, x 3..5); walls are 20 cm.

const plastered = { choice: [{ value: 'plastered', label: 'Plastered' }], other: [] };
const G = 100;

function plan(steps = () => {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `s-${++serial}`,
    editingPolicy: {
      inheritedChangePolicy: 'apply',
      thicknessAnchor: 'room_face',
      sharedWallDrag: 'widen',
    },
  });
  const floor = () => session.getSnapshot().floors[0];
  const faceOf = (label, roomIndex = 0) =>
    floor().rooms[roomIndex].faces.find(
      (face) => floor().walls.find((wall) => wall.id === face.wallId).autoLabel === label
    ).id;
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  };
  steps({ apply, faceOf, floor, f });
  let record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.setGridSize(G);
  return { controller, snapshot: controller.getSnapshot(), floor: floor(), f };
}

const length = (s) => Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y);
const sameLine = (a, b) => {
  const u = { x: (a.to.x - a.from.x) / length(a), y: (a.to.y - a.from.y) / length(a) };
  const cross = (p) => u.x * (p.y - a.from.y) - u.y * (p.x - a.from.x);
  return Math.abs(cross(b.from)) < 0.5 && Math.abs(cross(b.to)) < 0.5;
};
const along = (a, p) =>
  ((p.x - a.from.x) * (a.to.x - a.from.x) + (p.y - a.from.y) * (a.to.y - a.from.y)) / length(a);

const offSegment = (p, a, b) => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

/**
 * Every surface lies along a wall body's edge and has an owner; each room's outline, its openings
 * left out, is covered once.
 */
function assertCovered(snapshot, freeWallIds = new Set()) {
  const surfaces = snapshot.plasterSurfaces;
  const edges = snapshot.wallFootprints.flatMap((wall) =>
    wall.polygons.flatMap((points) => points.map((p, i) => [p, points[(i + 1) % points.length]]))
  );
  for (const { from, to } of surfaces)
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      const off = Math.min(...edges.map(([a, b]) => offSegment(p, a, b)));
      assert.ok(off < 0.0025 * G, `(${p.x}, ${p.y}) lies ${off / G} m off the walls`);
    }
  // A free wall's free end is the one surface left without an owner (no plaster there).
  assert.deepEqual(
    surfaces.filter((surface) => !surface.sideId && !freeWallIds.has(surface.wallId)),
    [],
    'every surface has an owner'
  );
  for (const room of snapshot.rooms) {
    const v = room.vertices;
    let perimeter = 0;
    for (let i = 0; i < v.length; i++)
      perimeter += Math.hypot(v[(i + 1) % v.length].x - v[i].x, v[(i + 1) % v.length].y - v[i].y);
    const openings = [...snapshot.doors, ...snapshot.windows]
      .filter((opening) => opening.roomId === room.id)
      .reduce((total, opening) => total + opening.width * G, 0);
    const own = surfaces.filter(
      (surface) => surface.roomId === room.id && !freeWallIds.has(surface.wallId)
    );
    const covered = own.reduce((total, surface) => total + length(surface), 0);
    assert.ok(
      Math.abs(covered - (perimeter - openings)) < 0.5,
      `${room.displayLabel}: covered ${covered}, outline ${perimeter - openings}`
    );
    for (const a of own)
      for (const b of own) {
        if (a === b || !sameLine(a, b)) continue;
        const [lo, hi] = [along(a, b.from), along(a, b.to)].sort((x, y) => x - y);
        assert.ok(
          Math.min(hi, length(a)) - Math.max(lo, 0) < 0.5,
          `${room.displayLabel}: two surfaces overlap`
        );
      }
  }
}

test('the example plan: every surface has an owner, each room outline is covered once', () => {
  const t = plan();
  assert.ok(t.snapshot.plasterSurfaces.length > 0);
  assertCovered(t.snapshot);
  // Nothing plastered yet: no thickness anywhere.
  assert.ok(t.snapshot.plasterSurfaces.every((surface) => surface.thickness === null));
  t.controller.dispose();
});

const setPlaster = (apply, faceId, outside, thickness) => {
  apply({ type: 'set_property', faceId, outside, property: 'wall_plaster', value: plastered });
  apply({
    type: 'set_property',
    faceId,
    outside,
    property: 'wall_plaster_thickness',
    value: thickness,
  });
};
const within = (snapshot, x0, y0, x1, y1) =>
  snapshot.plasterSurfaces.filter((surface) =>
    [surface.from, surface.to].every(
      (p) =>
        p.x >= x0 * G - 0.5 && p.x <= x1 * G + 0.5 && p.y >= y0 * G - 0.5 && p.y <= y1 * G + 0.5
    )
  );
// The hand test (captures state-2026-11-23T09-20-15-314Z, 09-57-13-507Z): W3 (35 mm inside, 30
// outside) dragged 0.752 down, then up to y 2.05; W3.1 15 mm.
const handTest =
  (up) =>
  ({ apply, faceOf }) => {
    setPlaster(apply, faceOf('W3.1'), false, 0.015);
    setPlaster(apply, faceOf('W3'), false, 0.035);
    setPlaster(apply, faceOf('W3'), true, 0.03);
    apply({ type: 'resize_face', faceId: faceOf('W3'), distance: 0.752 });
    if (up) apply({ type: 'resize_face', faceId: faceOf('W3'), distance: -1.702 });
  };

test('a cap continues the row in line with it, the stretch a drag leaves behind too', () => {
  const t = plan(handTest(false));
  assertCovered(t.snapshot);
  const bedroom = t.snapshot.rooms[0].id;
  // The cap from (2.8, 3) to (2.8, 3.2) has no row: it continues the return below it, in line.
  const cap = within(t.snapshot, 2.8, 3, 2.8, 3.2).filter((s) => s.roomId === bedroom);
  const ret = within(t.snapshot, 2.8, 3.2, 2.8, 3.752).filter((s) => s.roomId === bedroom);
  assert.equal(cap.length, 1);
  assert.equal(cap[0].own, false);
  assert.equal(cap[0].sideId, ret[0].sideId);
  // The 20 cm left at y 3 has no row either: W3 goes on below with its 35 mm (chunk 6, rule (b)),
  // and the stretch continues W3.1 in line, with its 15 mm.
  const leftover = within(t.snapshot, 2.8, 3, 3, 3).filter((s) => s.roomId === bedroom);
  const shared = within(t.snapshot, 3, 3, 5, 3).filter((s) => s.roomId === bedroom && s.own);
  assert.equal(leftover.length, 1);
  assert.equal(leftover[0].own, false);
  assert.equal(leftover[0].sideId, shared[0].sideId);
  assert.equal(leftover[0].thickness, 0.015);
  const beyond = within(t.snapshot, 0, 3.752, 2.8, 3.752).filter((s) => s.roomId === bedroom);
  assert.ok(beyond.length > 0 && beyond.every((s) => s.thickness === 0.035), 'W3 keeps its own');
  t.controller.dispose();
});

// Room 2's top-left corner raised to y 2.6 slants the shared wall W3.1; W3 dragged 0.6 up then leaves
// 0.22 m of W3.1 without a row beside the new step. It took the step's plaster (none) until 2026-12-22.
test("a slanted wall's covered stretch has its own wall's plaster, not the wall's beside it", () => {
  const t = plan(({ apply, faceOf, floor }) => {
    const room = floor().rooms[1];
    const corner = room.vertices.find((v) => v.x === 3 && v.y === 3.2);
    const point = { x: 3, y: 2.6 };
    apply({ type: 'move_corner', roomId: room.id, vertexId: corner.id, point });
    setPlaster(apply, faceOf('W3.1'), false, 0.015);
    apply({ type: 'resize_face', faceId: faceOf('W3'), distance: -0.6 });
  });
  assertCovered(t.snapshot);
  const bedroom = t.snapshot.rooms[0].id;
  const wall = t.snapshot.walls.find((w) => w.roomId === bedroom && w.displayLabel === 'W3.1');
  // In two pieces: the walls' bodies meet at a slant there.
  const stretch = within(t.snapshot, 2.79, 2.37, 3.03, 2.41).filter(
    (s) => s.roomId === bedroom && !s.own && Math.abs(s.normal.y) > 0.9
  );
  const total = stretch.reduce((sum, surface) => sum + length(surface), 0);
  assert.ok(Math.abs(total - 0.225 * G) < 0.5, `${total}`);
  for (const surface of stretch) {
    assert.equal(surface.wallId, wall.physicalWallId);
    assert.equal(surface.thickness, 0.015);
  }
  // The row beside it, up to the shared door (3.5 m from the wall's end that stayed, as before the
  // corner was raised), along the slanted wall: it was drawn level, on the line of a 2 cm corner
  // piece, up to 7 cm off the wall.
  const row = t.snapshot.plasterSurfaces.filter(
    (s) => s.own && s.wallId === wall.physicalWallId && s.roomId === bedroom && s.from.x < 4 * G
  );
  assert.equal(row.length, 1);
  assert.ok(Math.abs(length(row[0]) - 0.636 * G) < 0.5);
  assert.equal(row[0].thickness, 0.015);
  t.controller.dispose();
});

test("a wall's exposed end takes the outside face round its corner", () => {
  const t = plan(handTest(true));
  assertCovered(t.snapshot);
  // The return's band ends at y 3.2 over open ground: no side of its own, an outside face's.
  const end = within(t.snapshot, 2.6, 3.2, 2.8, 3.2);
  assert.equal(end.length, 1);
  assert.equal(end[0].roomId, null, 'an outside face');
  assert.equal(end[0].own, false);
  assert.ok(end[0].sideId);
  t.controller.dispose();
});

test("a free wall's two faces and its ends are surfaces of its room", () => {
  let freeWallIds = new Set();
  const t = plan(({ apply, floor, f }) => {
    const room = floor().rooms[0];
    apply({
      type: 'create_wall',
      roomId: room.id,
      vertices: newFreeWallFace(
        [
          { x: 1, y: 1.5 },
          { x: 3, y: 1.5 },
        ],
        newFreeWallWidth(floor(), room.id, f.meta.properties)
      ),
      values: {},
    });
  });
  const bedroom = t.snapshot.rooms[0].id;
  const free = t.floor.rooms[0].faces.find((face) => face.freePath);
  freeWallIds = new Set([free.wallId]);
  assertCovered(t.snapshot, freeWallIds);
  const faces = t.snapshot.plasterSurfaces.filter((surface) => surface.wallId === free.wallId);
  // Two long faces (one per side), facing into the Bedroom; its two free ends bare (no owner, no
  // plaster: 2b hand test, 2026-11-23).
  const long = faces.filter((surface) => Math.abs(length(surface) - 2 * G) < 0.5);
  assert.equal(long.length, 2);
  assert.equal(new Set(long.map((s) => s.sideId)).size, 2);
  assert.ok(long.every((surface) => surface.own && surface.roomId === bedroom));
  const ends = faces.filter((surface) => !long.includes(surface));
  assert.equal(ends.length, 2);
  assert.ok(ends.every((end) => end.sideId === null && end.thickness === null));
  t.controller.dispose();
});

test('a preview snapshot has its own surfaces, covered as the plan', () => {
  const t = plan();
  const faceId = t.floor.rooms[0].faces.find(
    (face) => t.floor.walls.find((wall) => wall.id === face.wallId).autoLabel === 'W3'
  ).id;
  const proposal = t.controller.previewOperation({
    type: 'resize_face',
    floorId: t.f.floorId,
    faceId,
    distance: 0.5,
  });
  assert.equal(proposal.status, 'ready', JSON.stringify(proposal.issues));
  const preview = t.controller.getSnapshot();
  assert.notDeepEqual(preview.rooms[0].vertices, t.snapshot.rooms[0].vertices);
  assertCovered(preview);
  t.controller.dispose();
});
