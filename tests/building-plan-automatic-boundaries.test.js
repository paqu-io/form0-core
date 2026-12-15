import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { createBuildingPlanSession } from '../src/index.js';
import { at, segmentFrame, polygonIssue } from '../src/building-plan/geometry.js';
import { buildingPlanBoundaryClearanceIssues } from '../src/building-plan/footprints.js';

function fixture(provider, angle = 0, sign = 1) {
  const f = createBuildingPlanExample();
  let session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    editingPolicy: { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true },
  });
  assert.equal(
    session.apply({
      type: 'set_provider',
      floorId: f.floorId,
      nodeKey: 'floors',
      fieldName: `floor_${provider}_wall_thickness`,
      property: 'wall_thickness',
      value: 0.5,
    }).status,
    'applied'
  );
  const point = ({ x, y, ...rest }) => ({
    ...rest,
    x: sign * x * Math.cos(angle) - y * Math.sin(angle),
    y: sign * x * Math.sin(angle) + y * Math.cos(angle),
  });
  if (angle || sign < 0) {
    const snapshot = session.getSnapshot();
    for (const floor of snapshot.floors) {
      for (const room of floor.rooms) {
        room.vertices = room.vertices.map(point);
        for (const edge of room.edges) if (edge.profile) edge.profile.sideSign *= sign;
        for (const face of room.faces) for (const binding of face.bindings) binding.side *= sign;
      }
      for (const wall of floor.walls) {
        for (const side of wall.sides) side.sign *= sign;
        for (const span of wall.segments) {
          span.start = point(span.start);
          span.end = point(span.end);
        }
      }
    }
    session = createBuildingPlanSession({
      snapshot,
      properties: f.meta.properties,
      editingPolicy: { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true },
    });
  }
  session.setEditingPolicy({ inheritedChangePolicy: 'ask' });
  const floor = () => session.getSnapshot().floors[0];
  const w2 = () =>
    floor().rooms[0].faces.find(
      (face) => floor().walls.find((wall) => wall.id === face.wallId).autoLabel === 'W2'
    );
  const move = (distance, choice) => {
    let result = session.apply({
      type: 'resize_face',
      floorId: f.floorId,
      faceId: w2().id,
      distance,
    });
    if (result.status === 'pending') {
      assert.equal(result.uiOperations.length, 1);
      result = session.resolveUIRequest(result.uiOperations[0].params.requestId, { value: choice });
    }
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
    assert.deepEqual(buildingPlanBoundaryClearanceIssues(floor()), []);
    for (const room of floor().rooms) assert.equal(polygonIssue(room.vertices), null);
    return result;
  };
  return { ...f, session, floor, point, move };
}

// A door's two ends, whichever way its wall runs: a wall written in W3's direction may run the
// other way after an edit, the door staying where it is (G17, accepted 2026-12-02).
const openings = (floor) =>
  floor.walls.flatMap((wall) =>
    wall.doors.map((opening) => {
      const frame = segmentFrame(wall.segments[0].start, wall.segments[0].end);
      const ends = [at(frame, opening.offset), at(frame, opening.offset + opening.width)];
      return {
        id: opening.id,
        width: opening.width,
        ends: ends.sort((p, q) => (Math.abs(p.x - q.x) > 1e-9 ? p.x - q.x : p.y - q.y)),
      };
    })
  );

for (const provider of ['interior', 'exterior'])
  for (const choice of ['apply', 'preserve'])
    for (const [angle, sign] of [
      [0, 1],
      [0.37, -1],
    ]) {
      test(`automatic boundaries support repeated outward and return drags (${provider}, ${choice}, ${angle}, ${sign})`, () => {
        const f = fixture(provider, angle, sign),
          initial = f.floor(),
          oldOpenings = openings(initial);
        // Every call is a new geometry edit, rather than snapshot-based Undo.
        for (const distance of [4, -2, -2, 5, -5]) {
          const before = f.session.getSnapshot();
          f.move(distance, choice);
          const accepted = f.session.getSnapshot();
          for (const old of oldOpenings) {
            const current = openings(f.floor()).find((opening) => opening.id === old.id);
            assert.ok(current, 'The existing door keeps its identity.');
            assert.equal(current.width, old.width);
            for (const [index, end] of old.ends.entries())
              assert.ok(
                Math.hypot(current.ends[index].x - end.x, current.ends[index].y - end.y) < 1e-6,
                'The door stays where it is.'
              );
          }
          for (const old of f.snapshot.floors[0].rooms[1].vertices
            .filter((vertex) => vertex.y > 4)
            .map(f.point)) {
            const current = f.floor().rooms[1].vertices.find((vertex) => vertex.id === old.id);
            assert.deepEqual(current, old, 'The stationary room retains its far corners.');
          }
          assert.equal(f.session.undo().status, 'undone');
          assert.deepEqual(f.session.getSnapshot(), before);
          assert.equal(f.session.redo().status, 'redone');
          assert.deepEqual(f.session.getSnapshot(), accepted);
        }
        const final = f.floor();
        assert.equal(final.values[`floor_${provider}_wall_thickness`], 0.5);
        assert.ok(
          final.rooms[0].vertices.some(
            (vertex) =>
              Math.hypot(
                vertex.x - f.point({ x: 5, y: 0 }).x,
                vertex.y - f.point({ x: 5, y: 0 }).y
              ) < 1e-6
          )
        );
      });
    }

/**
 * The Bedroom's bottom wall past Room 2 (x >= 8): an exterior wall at the exterior width on the
 * derived core, so its axis lies half that width below the face at y 3.
 */
function outsideTail(f) {
  return f
    .floor()
    .walls.find(
      (wall) =>
        wall.exposure === 'exterior' &&
        wall.segments.every(
          (span) =>
            span.start.x >= 8 &&
            span.end.x >= 8 &&
            Math.abs(span.start.y - span.end.y) < 1e-6 &&
            Math.abs(span.start.y - (3 + wall.properties.wall_thickness / 2)) < 1e-6
        )
    );
}

test('reversal collapsing a deliberately cut tail retires the cut with it (I3)', () => {
  const f = fixture('exterior');
  f.move(4, 'preserve');
  const wall = outsideTail(f),
    face = f.floor().rooms[0].faces.find((face) => face.wallId === wall.id);
  assert.equal(
    f.session.apply({ type: 'split_face', floorId: f.floorId, faceId: face.id, offset: 0.5 })
      .status,
    'applied'
  );
  const before = f.session.getSnapshot();
  const target = f
    .floor()
    .rooms[0].faces.find(
      (face) => f.floor().walls.find((wall) => wall.id === face.wallId).autoLabel === 'W2'
    );
  const result = f.session.apply({
    type: 'resize_face',
    floorId: f.floorId,
    faceId: target.id,
    distance: -4,
  });
  // I3 (b): the cut retires with the tail it divided, which has no answers of its own; the
  // inherited values are asked about first (the fixture asks).
  assert.equal(result.status, 'pending', JSON.stringify(result.issues));
  assert.deepEqual(f.session.getSnapshot(), before);
  const done = f.session.resolveUIRequest(result.uiOperations[0].params.requestId, {
    value: 'preserve',
  });
  assert.equal(done.status, 'applied', JSON.stringify(done.issues));
  const room = f.floor().rooms[0];
  assert.ok(!room.vertices.some((vertex) => vertex.editingCutId));
  assert.ok(room.vertices.every((vertex) => vertex.x <= 5 + 1e-9));
});

for (const content of ['material', 'rows'])
  test(`automatic contraction asks before removing distinct custom ${content}`, () => {
    const f = fixture('exterior');
    f.move(4, 'preserve');
    const wall = outsideTail(f);
    let session = f.session;
    if (content === 'material')
      assert.equal(
        session.apply({
          type: 'set_property',
          floorId: f.floorId,
          wallId: wall.id,
          property: 'material',
          value: 'Distinct masonry',
        }).status,
        'applied'
      );
    else {
      const snapshot = session.getSnapshot();
      snapshot.floors[0].walls.find((value) => value.id === wall.id).repeatable = {
        inspection: [{ id: 'inspection-row', values: { note: 'Evidence' }, repeatable: {} }],
      };
      session = createBuildingPlanSession({ snapshot, properties: f.meta.properties });
    }
    const before = session.getSnapshot(),
      floor = before.floors[0],
      face = floor.rooms[0].faces.find(
        (face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel === 'W2'
      );
    const result = session.apply({
      type: 'resize_face',
      floorId: f.floorId,
      faceId: face.id,
      distance: -4,
    });
    // Queue item 1 (2026-12-15): it refused; now it asks, and kept, the plan is as before.
    assert.equal(result.status, 'pending', JSON.stringify(result.issues));
    const question = result.uiOperations[0].params;
    assert.equal(question.title, `${wall.autoLabel} no longer in the plan`);
    const kept = session.resolveUIRequest(question.requestId, { value: 'cancel' });
    assert.equal(kept.status, 'unchanged');
    assert.deepEqual(session.getSnapshot(), before);
  });

test('a door on disappearing automatic coverage uses the existing explicit removal recovery', () => {
  const f = fixture('exterior');
  f.move(4, 'preserve');
  const wall = outsideTail(f);
  const created = f.session.apply({
    type: 'create_opening',
    floorId: f.floorId,
    wallId: wall.id,
    kind: 'door',
    offset: 0.1,
    width: 0.5,
    height: 2,
  });
  assert.equal(created.status, 'applied', JSON.stringify(created.issues));
  const before = f.session.getSnapshot(),
    floor = before.floors[0],
    face = floor.rooms[0].faces.find(
      (face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel === 'W2'
    );
  const operation = { type: 'resize_face', floorId: f.floorId, faceId: face.id, distance: -4 };
  const result = f.session.apply(operation);
  assert.equal(result.status, 'conflict');
  const recovery = result.issues.find(
    (issue) => issue.code === 'opening_cut_requires_confirmation'
  );
  assert.ok(recovery, JSON.stringify(result.issues));
  assert.deepEqual(f.session.getSnapshot(), before);
  assert.deepEqual(recovery.openingIds, [created.created.id]);
  let accepted = f.session.apply({ ...operation, removeOpeningIds: recovery.openingIds });
  if (accepted.status === 'pending')
    accepted = f.session.resolveUIRequest(accepted.uiOperations[0].params.requestId, {
      value: 'preserve',
    });
  assert.equal(accepted.status, 'applied', JSON.stringify(accepted.issues));
  assert.deepEqual(f.session.validate(), []);
});

// G18 (switch triage, 2026-12-03): not a gap. The old engine refused because its own reshape
// changed W6 where the shoulder reached its corner; the derived drag leaves W6 as it is (R1: the
// Bedroom runs along Room 2's bottom at W5's current width, W5 wholly shared, its face unmoved),
// so its pin holds. A pinned wall a drag would change still refuses: W5, divided by a shorter
// drag's shoulder.
test('a stationary pinned wall remains a constraint when an automatic shoulder reaches its corner', () => {
  const f = fixture('interior'),
    before = f.session.getSnapshot(),
    floor = before.floors[0];
  const roomFace = (index, label) =>
    floor.rooms[index].faces.find(
      (face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel === label
    );
  const face = roomFace(0, 'W2');
  const operation = (pinned, distance = 4) => ({
    type: 'resize_face',
    floorId: f.floorId,
    faceId: face.id,
    distance,
    pinnedFaceIds: [pinned.id],
  });
  const refused = f.session.apply(operation(roomFace(1, 'W5'), 1));
  assert.equal(refused.status, 'conflict');
  assert.ok(
    refused.issues.some((issue) => issue.code === 'pinned_wall_conflict'),
    JSON.stringify(refused.issues)
  );
  assert.deepEqual(f.session.getSnapshot(), before);

  const pinned = roomFace(1, 'W6');
  const wallOf = (snapshot) =>
    snapshot.floors[0].walls.find(
      (wall) =>
        wall.id === snapshot.floors[0].rooms[1].faces.find((entry) => entry.id === pinned.id).wallId
    );
  let result = f.session.apply(operation(pinned));
  // Under 'ask' the new contact is reviewed (the G5 family); either answer gives this plan.
  if (result.status === 'pending')
    result = f.session.resolveUIRequest(result.uiOperations[0].params.requestId, {
      value: 'apply',
    });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const after = f.session.getSnapshot();
  // Room 2's corners hold (the station where the Bedroom's old corner was goes with it).
  const corners = (vertices) =>
    vertices
      .filter((v, i) => {
        const [a, b] = [vertices.at(i - 1), vertices[(i + 1) % vertices.length]];
        return Math.abs((v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x)) > 1e-9;
      })
      .map(({ x, y }) => [x, y]);
  assert.deepEqual(corners(after.floors[0].rooms[1].vertices), corners(floor.rooms[1].vertices));
  assert.deepEqual(wallOf(after).segments, wallOf(before).segments);
  assert.deepEqual(f.session.validate(), []);
  assert.deepEqual(buildingPlanBoundaryClearanceIssues(after.floors[0]), []);
});

test('cancelling a multi-gesture child restores automatic ownership and earlier parent answers', () => {
  const f = fixture('exterior');
  f.session.setEditingPolicy({ inheritedChangePolicy: 'apply' });
  f.session.beginScope({ id: 'floor' });
  assert.equal(
    f.session.apply(
      { type: 'set_values', floorId: f.floorId, values: { floor_note: 'Earlier answer' } },
      { scopeId: 'floor' }
    ).status,
    'applied'
  );
  const before = f.session.getSnapshot();
  f.session.beginScope({ id: 'room', parentScopeId: 'floor' });
  for (const distance of [4, -4]) {
    const floor = f.floor(),
      face = floor.rooms[0].faces.find(
        (face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel === 'W2'
      );
    const result = f.session.apply(
      { type: 'resize_face', floorId: f.floorId, faceId: face.id, distance },
      { scopeId: 'room' }
    );
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  }
  assert.equal(f.session.cancelScope('room').status, 'cancelled');
  assert.deepEqual(f.session.getSnapshot(), before);
});
