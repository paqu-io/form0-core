import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanLengthEnds,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4a (2026-11-30): each side of a room lists its stations, where its chain of lengths
// breaks (its corners, its rows' split points, its openings' edges), each with what is there, so
// a host can build a typed length's `set_length` by ids without working out geometry; and which of
// a length's ends stays when it is typed (T3: the start, unless the far end can't move). The
// example's Bedroom is 0..5 × 0..3 m; its bottom side runs from (5, 3) to (0, 3): W3 (x 5..3, its
// door at x 4.5..3.6) and W3.2 (x 3..0), two walls in line. Room 2's top side runs from (3, 3.2)
// to (8, 3.2) and sees the same door the other way round.

const G = 100;

function plan(steps = () => {}) {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const floor = () => session.getSnapshot().floors[0];
  const wallOf = (label) => floor().walls.find((wall) => wall.autoLabel === label);
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  };
  steps({ apply, wallOf });
  let record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    derivedCommands: true,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.setGridSize(G);
  const snapshot = controller.getSnapshot();
  controller.dispose();
  const vertexAt = (room, x, y) =>
    floor()
      .rooms.find((entry) => entry.id === room.id)
      .vertices.find((v) => Math.abs(v.x - x) < 1e-9 && Math.abs(v.y - y) < 1e-9).id;
  const faceOf = (label, roomIndex = 0) =>
    floor().rooms[roomIndex].faces.find((face) => face.wallId === wallOf(label).id).id;
  return { snapshot, door: wallOf('W3').doors[0], vertexAt, faceOf };
}

const close = (p, x, y) => Math.hypot(p.x - x * G, p.y - y * G) < 0.5;
const sideAt = (room, x0, y0, x1, y1) =>
  room.sides.find((side) => close(side.start, x0, y0) && close(side.end, x1, y1));
const along = (side, p) => {
  const length = Math.hypot(side.end.x - side.start.x, side.end.y - side.start.y);
  return (
    ((p.x - side.start.x) * (side.end.x - side.start.x) +
      (p.y - side.start.y) * (side.end.y - side.start.y)) /
    length
  );
};
const summary = (side) =>
  side.stations.map((station) => [Math.round(along(side, station.at)), station.refs]);

test("the Bedroom's bottom side: its corners, the door's edges and the split point, in order", () => {
  const { snapshot, door, vertexAt } = plan();
  const [bedroom, other] = snapshot.rooms;
  const corner = (x, y) => ({ kind: 'corner', vertexId: vertexAt(bedroom, x, y) });
  assert.deepEqual(summary(sideAt(bedroom, 5, 3, 0, 3)), [
    [0, [corner(5, 3)]],
    [50, [{ kind: 'opening', openingId: door.id, edge: 'start' }]],
    [140, [{ kind: 'opening', openingId: door.id, edge: 'end' }]],
    [200, [{ kind: 'split', vertexId: vertexAt(bedroom, 3, 3) }]],
    [500, [corner(0, 3)]],
  ]);
  // A side with one row: its two corners.
  assert.deepEqual(summary(sideAt(bedroom, 0, 0, 5, 0)), [
    [0, [corner(0, 0)]],
    [500, [corner(5, 0)]],
  ]);
  // Room 2 sees the door from its own start: its edges swap.
  assert.deepEqual(summary(sideAt(other, 3, 3.2, 8, 3.2)), [
    [0, [{ kind: 'corner', vertexId: vertexAt(other, 3, 3.2) }]],
    [60, [{ kind: 'opening', openingId: door.id, edge: 'start' }]],
    [150, [{ kind: 'opening', openingId: door.id, edge: 'end' }]],
    [200, [{ kind: 'split', vertexId: vertexAt(other, 5, 3.2) }]],
    [500, [{ kind: 'corner', vertexId: vertexAt(other, 8, 3.2) }]],
  ]);
});

test('a door flush with the split point shares its station', () => {
  const { snapshot, door, vertexAt } = plan(({ apply, wallOf }) =>
    apply({
      type: 'update_opening',
      wallId: wallOf('W3').id,
      openingId: wallOf('W3').doors[0].id,
      offset: 1.1,
    })
  );
  const [bedroom] = snapshot.rooms;
  assert.deepEqual(summary(sideAt(bedroom, 5, 3, 0, 3)).slice(1, 3), [
    [110, [{ kind: 'opening', openingId: door.id, edge: 'start' }]],
    [
      200,
      [
        { kind: 'opening', openingId: door.id, edge: 'end' },
        { kind: 'split', vertexId: vertexAt(bedroom, 3, 3) },
      ],
    ],
  ]);
});

test("a corner's station names the rows that move with it: the side beyond it (4b)", () => {
  const { snapshot, faceOf } = plan();
  const [bedroom] = snapshot.rooms;
  const bottom = sideAt(bedroom, 5, 3, 0, 3);
  // Its start, (5, 3): the right side, W2; its end, (0, 3): the left side, W4.
  assert.deepEqual(bottom.stations[0].moves, [faceOf('W2')]);
  assert.deepEqual(bottom.stations.at(-1).moves, [faceOf('W4')]);
  // The right side's end is the same corner: there it moves the bottom side, both its rows.
  const right = sideAt(bedroom, 5, 0, 5, 3);
  assert.deepEqual(right.stations.at(-1).moves, [faceOf('W3'), faceOf('W3.2')]);
  // Other stations move nothing with them.
  assert.equal(bottom.stations[1].moves, undefined);
});

test('which end stays: the start, unless the far end cannot move; a width is its edges', () => {
  const { snapshot, door, vertexAt, faceOf } = plan();
  const [bedroom] = snapshot.rooms;
  const [corner, start, end, split, far] = sideAt(bedroom, 5, 3, 0, 3).stations;
  const doorEdge = (edge) => ({ kind: 'opening', openingId: door.id, edge });
  const cornerRef = { kind: 'corner', vertexId: vertexAt(bedroom, 5, 3) };
  const splitRef = { kind: 'split', vertexId: vertexAt(bedroom, 3, 3) };
  // Corner to the door: the corner stays, the door slides; the corner could move instead (4b).
  assert.deepEqual(buildingPlanLengthEnds(corner, start), {
    from: cornerRef,
    to: doorEdge('start'),
    keep: 'from',
    movable: { from: true, to: true },
  });
  // Its wall pinned, the corner can't move.
  const pinned = { pinnedFaceIds: [faceOf('W2')] };
  assert.deepEqual(buildingPlanLengthEnds(corner, start, pinned).movable, {
    from: false,
    to: true,
  });
  // The door's width: its start stays, either end may.
  assert.deepEqual(buildingPlanLengthEnds(start, end), {
    from: doorEdge('start'),
    to: doorEdge('end'),
    keep: 'from',
    movable: { from: true, to: true },
  });
  // The door to the split point: a split point doesn't move (T4), so it stays.
  assert.deepEqual(buildingPlanLengthEnds(end, split), {
    from: doorEdge('end'),
    to: splitRef,
    keep: 'to',
    movable: { from: true, to: false },
  });
  // A row's own stretch: read-only, though its corner could move (T4).
  assert.equal(buildingPlanLengthEnds(split, far), null);
  // The whole side: its start stays, its end moves the left side (4b); pinned, the start moves.
  assert.deepEqual(buildingPlanLengthEnds(corner, far), {
    from: cornerRef,
    to: { kind: 'corner', vertexId: vertexAt(bedroom, 0, 3) },
    keep: 'from',
    movable: { from: true, to: true },
  });
  assert.equal(buildingPlanLengthEnds(corner, far, { pinnedFaceIds: [faceOf('W4')] }).keep, 'to');
  assert.equal(
    buildingPlanLengthEnds(corner, far, { pinnedFaceIds: [faceOf('W2'), faceOf('W4')] }),
    null
  );
});

test("a shared station gives the length the end that bounds it: the door's, not the split's", () => {
  const { snapshot, door } = plan(({ apply, wallOf }) =>
    apply({
      type: 'update_opening',
      wallId: wallOf('W3').id,
      openingId: wallOf('W3').doors[0].id,
      offset: 1.1,
    })
  );
  const [bedroom] = snapshot.rooms;
  const [corner, start, shared, far] = sideAt(bedroom, 5, 3, 0, 3).stations;
  assert.deepEqual(buildingPlanLengthEnds(start, shared).to, {
    kind: 'opening',
    openingId: door.id,
    edge: 'end',
  });
  assert.equal(buildingPlanLengthEnds(corner, start).keep, 'from');
  // W3.2's stretch starts at the door's end, but the door doesn't bound it: read-only.
  assert.equal(buildingPlanLengthEnds(shared, far), null);
});
