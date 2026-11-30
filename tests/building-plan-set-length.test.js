import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4a (2026-11-30): `set_length`, a typed length as a command by ids (a host's, a laser
// meter's or an AI's): the room, the length's two ends on one of its sides, which end stays and
// the value in metres. Core works out what moves; in 4a an opening's edge (the opening slides, or
// its width changes). The example's Bedroom's bottom side runs from (5, 3) to (0, 3): W3 (x 5..3,
// its segment the same way, the door at offset 0.5, 0.9 wide: x 4.5..3.6), then W3.2 (x 3..0).
// Room 2's top side runs from (3, 3.2) to (8, 3.2), the other way.

function plan() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const floor = () => session.getSnapshot().floors[0];
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  const door = () => wall('W3').doors[0];
  const [bedroom, other] = floor().rooms;
  const vertex = (room, x, y) =>
    room.vertices.find((v) => Math.abs(v.x - x) < 1e-9 && Math.abs(v.y - y) < 1e-9).id;
  const doorId = door().id;
  const refs = {
    corner: { kind: 'corner', vertexId: vertex(bedroom, 5, 3) },
    split: { kind: 'split', vertexId: vertex(bedroom, 3, 3) },
    farCorner: { kind: 'corner', vertexId: vertex(bedroom, 0, 3) },
    topCorner: { kind: 'corner', vertexId: vertex(bedroom, 0, 0) },
    start: { kind: 'opening', openingId: doorId, edge: 'start' },
    end: { kind: 'opening', openingId: doorId, edge: 'end' },
    door: { kind: 'opening', openingId: doorId },
    otherCorner: { kind: 'corner', vertexId: vertex(other, 3, 3.2) },
  };
  const setLength = (from, to, length, keep = 'from', room = bedroom) =>
    session.apply({
      type: 'set_length',
      floorId: f.floorId,
      roomId: room.id,
      from,
      to,
      length,
      keep,
    });
  const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const refused = (result, code) => {
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, code, JSON.stringify(result.issues));
  };
  const at = () => [door().offset, door().width];
  return { f, session, wall, door, refs, setLength, applied, refused, at, other };
}

test('an opening slides to a typed gap from the corner; its width grows from the kept edge', () => {
  const t = plan();
  t.applied(t.setLength(t.refs.corner, t.refs.start, 0.8));
  assert.deepEqual(t.at(), [0.8, 0.9]);
  t.applied(t.setLength(t.refs.start, t.refs.end, 1.2));
  assert.deepEqual(t.at(), [0.8, 1.2]);
  // Keeping the end: the start moves (the door's end stays at 2.0).
  t.applied(t.setLength(t.refs.start, t.refs.end, 1, 'to'));
  assert.deepEqual(t.at(), [1, 1]);
  // The gap to the split point, the split point kept: the door slides back.
  t.applied(t.setLength(t.refs.end, t.refs.split, 0.4, 'to'));
  assert.deepEqual(t.at(), [0.6, 1]);
});

test('seen from the other room, the side runs the other way', () => {
  const t = plan();
  // Room 2's corner at x 3 to the door's start (x 3.6): 0.5 moves the door to x 3.5..4.4.
  t.applied(t.setLength(t.refs.otherCorner, t.refs.start, 0.5, 'from', t.other));
  assert.deepEqual(t.at(), [0.6, 0.9]);
});

test('an opening named without its edge measures from its nearer edge', () => {
  const t = plan();
  t.applied(t.setLength(t.refs.corner, t.refs.door, 0.7));
  assert.deepEqual(t.at(), [0.7, 0.9]);
  t.applied(t.setLength(t.refs.door, t.refs.split, 0.2, 'to'));
  assert.deepEqual(t.at(), [0.9, 0.9]);
});

test('ends that cannot move, lengths that are no lengths, ends apart: refused by core', () => {
  const t = plan();
  t.refused(t.setLength(t.refs.end, t.refs.split, 0.3), 'length_end_fixed');
  // A row's own length, split point to corner (T4); corners move from 4b.
  t.refused(t.setLength(t.refs.split, t.refs.farCorner, 2), 'length_end_fixed');
  t.refused(t.setLength(t.refs.start, t.refs.end, 0), 'invalid_length');
  t.refused(t.setLength(t.refs.corner, t.refs.start, -1), 'invalid_length');
  t.refused(t.setLength(t.refs.corner, t.refs.start, Number.NaN), 'invalid_length');
  t.refused(t.setLength(t.refs.corner, t.refs.start, 0.5, 'both'), 'invalid_length');
  t.refused(t.setLength(t.refs.topCorner, t.refs.start, 0.5), 'length_ends_apart');
  t.refused(
    t.setLength(t.refs.corner, { kind: 'opening', openingId: 'nothing', edge: 'start' }, 0.5),
    'length_ends_apart'
  );
  // Past the split point: the door no longer fits on W3 (core's own refusal).
  t.refused(t.setLength(t.refs.corner, t.refs.start, 1.5), 'opening_outside_wall');
  assert.deepEqual(t.at(), [0.5, 0.9]);
});

test('a typed edge within half a millimetre of what it meets lands on it (T10)', () => {
  const t = plan();
  t.applied(t.setLength(t.refs.end, t.refs.split, 0.0004, 'to'));
  assert.deepEqual(t.at(), [1.1, 0.9]);
  t.applied(t.setLength(t.refs.corner, t.refs.start, 0.0003));
  assert.deepEqual(t.at(), [0, 0.9]);
  // A window after the door, then the door typed 0.3 mm from it: flush.
  t.applied(
    t.session.apply({
      type: 'create_opening',
      floorId: t.f.floorId,
      kind: 'window',
      wallId: t.wall('W3').id,
      offset: 1.5,
      width: 0.4,
    })
  );
  const window = { kind: 'opening', openingId: t.wall('W3').windows[0].id, edge: 'start' };
  t.applied(t.setLength(t.refs.end, window, 0.0003, 'to'));
  assert.deepEqual(t.at(), [0.6, 0.9]);
  // A millimetre is a millimetre.
  t.applied(t.setLength(t.refs.end, window, 0.001, 'to'));
  assert.deepEqual(t.at(), [0.599, 0.9]);
});

test('an eighth-inch value is stored as typed, to the micron', () => {
  const t = plan();
  t.applied(t.setLength(t.refs.start, t.refs.end, 0.917575));
  assert.deepEqual(t.at(), [0.5, 0.917575]);
});

test('one typed length is one undo step', () => {
  const t = plan();
  t.applied(t.setLength(t.refs.corner, t.refs.start, 0.8));
  t.applied(t.setLength(t.refs.start, t.refs.end, 1.2));
  t.session.undo();
  assert.deepEqual(t.at(), [0.8, 0.9]);
  t.session.undo();
  assert.deepEqual(t.at(), [0.5, 0.9]);
});

test('the canvas controller previews and applies a typed length', async () => {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    derivedCommands: true,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.setGridSize(100);
  const room = controller.getSnapshot().rooms[0];
  const bottom = room.sides.find((side) => side.stations.length === 5);
  const [corner, start, , split, far] = bottom.stations;
  const command = {
    roomId: room.id,
    from: corner.refs[0],
    to: start.refs[0],
    keep: 'from',
    length: 0.8,
  };
  // The door's start along W3's 2 m stretch: 0.5 m, then 0.8 m.
  const startRatio = () => controller.getSnapshot().doors[0].startRatio;
  const before = record;
  assert.equal(controller.previewLength(command).status, 'ready');
  assert.equal(record, before, 'a preview writes nothing');
  assert.equal(startRatio(), 0.4, 'the preview is shown');
  controller.clearPreview();
  assert.equal(startRatio(), 0.25);
  await controller.applyLength(command);
  assert.notEqual(record, before);
  assert.equal(startRatio(), 0.4);
  const refusal = controller.previewLength({ ...command, from: split.refs[0], to: far.refs[0] });
  assert.equal(refusal.issues[0].code, 'length_end_fixed');
  controller.dispose();
});
