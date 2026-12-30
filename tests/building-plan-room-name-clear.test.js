import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { BuildingPlanCanvasController } from '../src/index.js';
import { layDimensions } from '../src/building-plan/canvas/draw/dimensions.js';
import { cancelLengthEdit, lengthPress } from '../src/building-plan/canvas/length-typing.js';
import { clearOfLengths } from '../src/building-plan/canvas/room-name.js';
import { NoScreen } from './helpers/no-screen.js';

// The small web items, 4 (agreed 2026-12-29): a length drawn over the room's name hid it. The name
// goes to the nearest clear place, looked for at rest only: a drag, a finger or typing keeps it
// where it was put, since looking for a name's place slowed the drags before. The Bedroom is 5 × 3
// m; small on screen, its bottom side's chain (the Shared door's) runs over the name.

const SMALL = 0.4;

function open(zoom = SMALL) {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  const view = new NoScreen({ controller });
  const roomId = view.rooms[0].id;
  view.open({ roomId });
  view.zoomLevel = zoom;
  const room = () => view.rooms.find(({ id }) => id === roomId);
  const middle = (wall) => ({
    x: (wall.points[0].x + wall.points[1].x) / 2,
    y: (wall.points[0].y + wall.points[1].y) / 2,
  });
  const wallAt = (x, y) =>
    view.walls.find((wall) => {
      const at = middle(wall);
      return wall.roomId === roomId && Math.abs(at.x - x * 100) < 1 && Math.abs(at.y - y * 100) < 1;
    });
  const select = (wall) => {
    view.select(wall ? { collection: 'walls', id: wall.id } : { collection: 'rooms', id: roomId });
    view.render();
  };
  const door = view.doors.find((entry) => entry.roomId === roomId);
  return { view, room, wallAt, select, bottom: view.walls.find(({ id }) => id === door.wallId) };
}

/** The name's middle, and how many of the lengths' values it overlaps. */
function name({ view, room }) {
  const { x, y, width, height } = room()._labelRect;
  const over = view.lengthPills.filter(({ centre, angle, width: w, height: h }) => {
    const upright = Math.abs(Math.sin(angle)) > 0.5;
    const [halfW, halfH] = (upright ? [h, w] : [w, h]).map((size) => view.px(size / 2));
    return (
      Math.abs(centre.x - (x + width / 2)) < halfW + width / 2 &&
      Math.abs(centre.y - (y + height / 2)) < halfH + height / 2
    );
  });
  return { x: Math.round(x + width / 2), y: Math.round(y + height / 2), over: over.length };
}

test('a room with space round its name: the name in the middle, whatever is selected', () => {
  const plan = open(1);
  for (const wall of [null, plan.bottom, plan.wallAt(2.5, 0)]) {
    plan.select(wall);
    assert.deepEqual(name(plan), { x: 250, y: 150, over: 0 });
  }
});

test('a length over the name: the name beside it, inside the room; back once it is gone', () => {
  const plan = open();
  plan.select(null);
  assert.deepEqual(name(plan), { x: 250, y: 150, over: 0 });
  plan.select(plan.bottom);
  const moved = name(plan);
  assert.notDeepEqual([moved.x, moved.y], [250, 150]);
  assert.equal(moved.over, 0);
  const { x, y, width, height } = plan.room()._labelRect;
  assert.ok(x > 0 && y > 0 && x + width < 500 && y + height < 300);
  plan.view.layers = { ...plan.view.layers, lengths: false };
  plan.view.render();
  assert.deepEqual([plan.room()._labelRect.x + width / 2].map(Math.round), [250]);
});

test('while something is dragged, a finger is down or a length typed, nothing is looked for', () => {
  const plan = open();
  const { view } = plan;
  plan.select(plan.bottom);
  const moved = name(plan);
  // Looking for a place would show: the last search is forgotten, and none takes its place.
  const holds = (state) => {
    view.nameSearched = null;
    Object.assign(view, state);
    view.render();
    assert.deepEqual([name(plan).x, name(plan).y], [moved.x, moved.y], Object.keys(state)[0]);
    assert.equal(view.nameSearched, null);
    for (const key of Object.keys(state)) view[key] = null;
  };
  holds({ touch: { fingers: new Map(), first: {}, does: 'view' } });
  holds({ viewMotion: { target: null } });
  // A press on a length opens it to type.
  view.nameSearched = null;
  const pill = view.lengthPills.find(({ dimension }) => dimension.ends);
  assert.ok(lengthPress(view, pill.centre));
  view.render();
  assert.ok(view.lengthEdit);
  assert.deepEqual([name(plan).x, name(plan).y], [moved.x, moved.y]);
  assert.equal(view.nameSearched, null);
  cancelLengthEdit(view);
  // The room without its lengths (another gesture's in their place): the name still stays.
  const { planLengths } = view;
  view.planLengths = function (draft) {
    const lengths = planLengths.call(this, draft);
    return { ...lengths, drag: lengths.room.slice(0, 1), room: [] };
  };
  view.nameSearched = null;
  view.render();
  assert.deepEqual([name(plan).x, name(plan).y], [moved.x, moved.y]);
  assert.equal(view.nameSearched, null);
});

test('another wall selected: the name stays while it is clear there', () => {
  const plan = open();
  plan.select(plan.bottom);
  const moved = name(plan);
  plan.view.nameSearched = null;
  plan.select(plan.view.walls.find((wall) => wall.id === plan.bottom.id));
  assert.deepEqual(name(plan), moved);
  assert.equal(plan.view.nameSearched, null);
});

test('no clear place: beside the values, a line through the name; looked for once', () => {
  const plan = open();
  const { view } = plan;
  plan.select(plan.bottom);
  // Values all over the room.
  const { planLengths } = view;
  view.planLengths = function (draft) {
    const lengths = planLengths.call(this, draft);
    const over = Array.from({ length: 4 }, (_, index) => ({
      from: { x: 0, y: 60 + index * 60 },
      to: { x: 500, y: 60 + index * 60 },
      normal: { x: 0, y: 1 },
      offset: 0,
    }));
    return { ...lengths, room: over };
  };
  view.nameMoved = null;
  view.render();
  const first = view.nameSearched;
  assert.ok(first.place);
  assert.equal(name(plan).over, 0);
  view.render();
  assert.equal(view.nameSearched, first);
});

test('values all over the room: the name smaller, where they cover it least', () => {
  // A room of 100 × 60; three rows of values fill it but for a corner too small for the name.
  const row = (y, width) => ({
    line: { angle: 0, width, a: { x: 0, y }, b: { x: 100, y } },
    spot: { centre: { x: width / 2, y }, leader: null },
  });
  const rows = [row(10, 100), row(30, 100), row(50, 80)];
  const place = clearOfLengths(
    {
      lengthsLaid: {
        roomId: 'r',
        gesture: false,
        lines: rows.map(({ line }) => line),
        spots: rows.map(({ spot }) => spot),
      },
      gestureRunning: () => false,
      isMoving: () => false,
      px: (value) => value,
    },
    { id: 'r' },
    {
      outline: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 60 },
        { x: 0, y: 60 },
      ],
      placement: { x: 50, y: 30, scale: 1, text: 'Room', fits: true },
      badge: { width: 40, height: 16 },
    }
  );
  assert.equal(place.scale, 0.7);
  assert.ok(place.x > 75 && place.y > 40, JSON.stringify(place));
});

test('the lengths laid out are the lengths drawn', () => {
  const { view, bottom, select } = open(1);
  select(bottom);
  const lengths = view.planLengths(null);
  const laid = view.layLengths(lengths);
  view.drawLengths(lengths, laid);
  assert.deepEqual(
    view.lengthPills.map(({ centre }) => centre),
    laid.spots.map(({ centre }) => centre)
  );
  assert.deepEqual(layDimensions(view.ctx, [], { pixel: 1 }), { lines: [], spots: [] });
});
