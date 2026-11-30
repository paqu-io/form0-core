import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanLinearLengths,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import {
  faceCentreline,
  newFreeWallFace,
  newFreeWallWidth,
} from '../src/building-plan/free-wall-lines.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4d-3 (F1 to F5; 2026-11-30): openings on free walls. A straight free wall's lengths break
// at its openings' edges, as a room side's chain (4a): the gaps and widths (tier 0), its whole
// length outermost (tier 1), its clearances after them. One end stays (T3): the start unless the
// far end can't move; an opening's edge always can, a free wall's end when nothing holds it. An
// opening's edge typed is an `update_opening`; a free end typed moves that end (`update_wall`), its
// openings keeping their place. A split or bent free wall's chain is read-only. The lengths stand
// on the side away from the nearer face across (F4). The example's Bedroom is 0..5 × 0..3; free
// walls 20 cm thick, given by their centreline.

const near = (actual, expected, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label} ${actual} is not ${expected}`);
const size = (entry) => Math.hypot(entry.to.x - entry.from.x, entry.to.y - entry.from.y);

function plan() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const floor = () => session.getSnapshot().floors[0];
  const room = () => floor().rooms[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const freeWall = (points) => {
    const before = new Set(room().faces.map((face) => face.id));
    applied(
      apply({
        type: 'create_wall',
        roomId: room().id,
        vertices: newFreeWallFace(
          points.map(([x, y]) => ({ x, y })),
          newFreeWallWidth(floor(), room().id, f.meta.properties)
        ),
        values: {},
      })
    );
    return room().faces.find((face) => face.freePath && !before.has(face.id)).id;
  };
  const wallOf = (faceId) =>
    floor().walls.find(
      (wall) => wall.id === room().faces.find((face) => face.id === faceId).wallId
    );
  const opening = (faceId, kind, offset, width) => {
    const before = new Set([...wallOf(faceId).doors, ...wallOf(faceId).windows].map((o) => o.id));
    applied(
      apply({
        type: 'create_opening',
        kind,
        wallId: wallOf(faceId).id,
        offset,
        width,
        height: kind === 'door' ? 2.1 : 1.2,
        ...(kind === 'window' ? { sillHeight: 0.9 } : {}),
        values: {},
      })
    );
    return [...wallOf(faceId).doors, ...wallOf(faceId).windows].find((o) => !before.has(o.id)).id;
  };
  const centre = (faceId) =>
    faceCentreline(
      floor(),
      room(),
      room().faces.find((face) => face.id === faceId)
    );
  // The lengths the canvas snapshot gives a free wall row, in metres (grid size 1).
  const lengthsOf = (id) => {
    let record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
    const controller = new BuildingPlanCanvasController({
      meta: f.meta,
      derivedCommands: true,
      readRecord: () => record,
      writeRecord: (next) => ((record = next), true),
    });
    controller.setGridSize(1);
    const entry = controller.getSnapshot().walls.find((item) => item.id === id);
    controller.dispose();
    return entry?.lengths;
  };
  const chainOf = (id) => lengthsOf(id).filter((entry) => entry.kind === 'length');
  const setLength = (from, to, length, keep) =>
    apply({ type: 'set_length', roomId: room().id, from, to, length, keep });
  const refused = (result, code) => {
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, code, JSON.stringify(result.issues));
  };
  const typed = (entry, length, keep = entry.ends.keep) =>
    applied(setLength(entry.ends.from, entry.ends.to, length, keep));
  const runs = () =>
    room()
      .faces.filter((face) => face.freePath)
      .map((face) => face.id);
  return {
    apply,
    freeWall,
    opening,
    centre,
    lengthsOf,
    chainOf,
    runs,
    setLength,
    applied,
    refused,
    typed,
  };
}

const xs = (points) => points.map((p) => p.x).sort((a, b) => a - b);

test("a free wall's chain: its ends and its openings' edges, the whole length outermost", () => {
  const t = plan();
  const id = t.freeWall([
    [1, 1.2],
    [3, 1.2],
  ]);
  const door = t.opening(id, 'door', 0.5, 0.8);
  const lengths = t.lengthsOf(id);
  assert.deepEqual(
    lengths.map((entry) => [entry.kind, entry.tier ?? null]),
    [
      ['length', 0],
      ['length', 0],
      ['length', 0],
      ['length', 1],
      ['clearance', null],
      ['clearance', null],
    ]
  );
  const [gap, width, rest, whole] = lengths;
  assert.deepEqual(
    [gap, width, rest, whole].map(size).map((v) => Math.round(v * 1e6) / 1e6),
    [0.5, 0.8, 0.7, 2]
  );
  const wall = (end) => ({ kind: 'free_wall', faceId: id, end });
  const edge = (edgeName) => ({ kind: 'opening', openingId: door, edge: edgeName });
  // The start stays unless the far end can't move; here every end can.
  assert.deepEqual(gap.ends, {
    from: wall('start'),
    to: edge('start'),
    keep: 'from',
    movable: { from: true, to: true },
  });
  assert.deepEqual(width.ends, {
    from: edge('start'),
    to: edge('end'),
    keep: 'from',
    movable: { from: true, to: true },
  });
  assert.deepEqual(rest.ends, {
    from: edge('end'),
    to: wall('end'),
    keep: 'from',
    movable: { from: true, to: true },
  });
  assert.deepEqual(whole.ends.from, wall('start'));
  // F4: its lengths stand below it, away from the top face (1.1 up, nearer than 1.7 down).
  for (const entry of [gap, width, rest, whole]) assert.equal(Math.sign(entry.normal.y), 1);
});

test('typing the chain: an opening slides or widens; a free end moves, its openings kept', () => {
  const t = plan();
  const id = t.freeWall([
    [1, 1.2],
    [3, 1.2],
  ]);
  t.opening(id, 'door', 0.5, 0.8);
  const sizes = () => t.chainOf(id).map((entry) => Math.round(size(entry) * 1e6) / 1e6);
  // The gap from the start: the door slides.
  t.typed(t.chainOf(id)[0], 0.8);
  assert.deepEqual(sizes(), [0.8, 0.8, 0.4, 2]);
  // Its width: its start edge stays.
  t.typed(t.chainOf(id)[1], 1);
  assert.deepEqual(sizes(), [0.8, 1, 0.2, 2]);
  // The gap to the free end: the door stays, the end moves.
  t.typed(t.chainOf(id)[2], 0.5);
  assert.deepEqual(sizes(), [0.8, 1, 0.5, 2.3]);
  assert.deepEqual(xs(t.centre(id)), [1, 3.3]);
  // Kept the other way: the end stays, the door slides.
  t.typed(t.chainOf(id)[2], 0.3, 'to');
  assert.deepEqual(sizes(), [1, 1, 0.3, 2.3]);
  // The whole length from its start: the door keeps its place.
  t.typed(t.chainOf(id)[3], 2.5);
  assert.deepEqual(sizes(), [1, 1, 0.5, 2.5]);
  assert.deepEqual(xs(t.centre(id)), [1, 3.5]);
});

test('an end on a face stays; a gap between two openings slides the later one', () => {
  const t = plan();
  // Down from the top face (its inside at y 0) to y 2.2.
  const id = t.freeWall([
    [2, 0],
    [2, 2.2],
  ]);
  const door = t.opening(id, 'door', 0.3, 0.8);
  const window = t.opening(id, 'window', 1.4, 0.5);
  const [gap, , between, , rest] = t.chainOf(id);
  assert.deepEqual(gap.ends.movable, { from: false, to: true });
  assert.equal(gap.ends.keep, 'from');
  // Moving the end on the face is refused; the door slides instead.
  t.refused(t.setLength(gap.ends.from, gap.ends.to, 0.5, 'to'), 'length_end_fixed');
  assert.deepEqual(between.ends.from, { kind: 'opening', openingId: door, edge: 'end' });
  assert.deepEqual(between.ends.to, { kind: 'opening', openingId: window, edge: 'start' });
  t.typed(between, 0.5);
  const sizes = () => t.chainOf(id).map((entry) => Math.round(size(entry) * 1e6) / 1e6);
  assert.deepEqual(sizes(), [0.3, 0.8, 0.5, 0.5, 0.1, 2.2]);
  // The free end, at the far end: its gap moves it.
  assert.deepEqual(rest.ends.movable, { from: true, to: true });
});

test("an opening named without its edge: the edge nearer the other end, as on a room's side", () => {
  const t = plan();
  const id = t.freeWall([
    [1, 1.2],
    [3, 1.2],
  ]);
  const door = t.opening(id, 'door', 0.5, 0.8);
  const start = { kind: 'free_wall', faceId: id, end: 'start' };
  const end = { kind: 'free_wall', faceId: id, end: 'end' };
  t.applied(t.setLength(start, { kind: 'opening', openingId: door }, 0.6, 'from'));
  t.applied(t.setLength({ kind: 'opening', openingId: door }, end, 0.4, 'to'));
  const sizes = t.chainOf(id).map((entry) => Math.round(size(entry) * 1e6) / 1e6);
  assert.deepEqual(sizes, [0.8, 0.8, 0.4, 2]);
  // Its width, both edges left out: the start edge stays.
  t.applied(
    t.setLength(
      { kind: 'opening', openingId: door },
      { kind: 'opening', openingId: door },
      0.9,
      'from'
    )
  );
  assert.deepEqual(
    t.chainOf(id).map((entry) => Math.round(size(entry) * 1e6) / 1e6),
    [0.8, 0.9, 0.3, 2]
  );
});

test("a split free wall's chain is read-only", () => {
  const t = plan();
  const id = t.freeWall([
    [1, 1.2],
    [4, 1.2],
  ]);
  t.opening(id, 'door', 0.3, 0.8);
  t.applied(t.apply({ type: 'split_face', faceId: id, offset: 2 }));
  // Each run has its own; the door's run breaks at it, nothing typeable.
  const runs = t.runs().map((faceId) => t.chainOf(faceId));
  const withDoor = runs.find((chain) => chain.length > 1);
  assert.equal(withDoor.length, 4);
  assert.deepEqual(
    withDoor.map((entry) => entry.ends),
    [null, null, null, null]
  );
});

test('the pure lengths: openings break the chain; no openings, one length as before', () => {
  const sides = [
    [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
    ],
    [
      { x: 5, y: 0 },
      { x: 5, y: 3 },
    ],
    [
      { x: 5, y: 3 },
      { x: 0, y: 3 },
    ],
    [
      { x: 0, y: 3 },
      { x: 0, y: 0 },
    ],
  ].map(([from, to], index) => ({ pieces: [{ from, to, faceId: `f${index}` }] }));
  // At y 2, nearer the bottom face: its lengths stand above it.
  const element = {
    kind: 'free_wall',
    id: 'a',
    start: { x: 3, y: 2 },
    end: { x: 1, y: 2 },
    half: 0.1,
    // Given either way round: its edges are named from the free wall's start.
    openings: [{ id: 'd', from: { x: 1.5, y: 2 }, to: { x: 2.4, y: 2 } }],
  };
  const lengths = buildingPlanLinearLengths(sides, element, { minLength: 0.005 });
  const chain = lengths.filter((entry) => entry.kind === 'length');
  assert.deepEqual(
    chain.map((entry) => Math.round(size(entry) * 1e6) / 1e6),
    [0.6, 0.9, 0.5, 2]
  );
  assert.deepEqual(chain[0].ends.to, { kind: 'opening', openingId: 'd', edge: 'start' });
  for (const entry of chain) assert.equal(Math.sign(entry.normal.y), -1);
  const plain = buildingPlanLinearLengths(
    sides,
    { ...element, openings: [] },
    { minLength: 0.005 }
  );
  assert.equal(plain.filter((entry) => entry.kind === 'length').length, 1);
  assert.equal(plain[0].tier ?? 0, 0);
  const fixed = buildingPlanLinearLengths(sides, element, { minLength: 0.005, fixed: true });
  assert.deepEqual(
    fixed.map((entry) => entry.ends),
    [null, null, null, null]
  );
});
