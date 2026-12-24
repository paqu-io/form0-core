import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlan3dCamera, buildingPlan3dShownParts } from '../src/index.js';
import { buildingPlan3dView } from '../src/building-plan/view-3d/index.js';
import { floorFacts } from '../src/building-plan/view-3d/floor-facts.js';
import { wallStretches } from '../src/building-plan/view-3d/wall-stretches.js';
import { newFreeWallFace, newFreeWallWidth } from '../src/building-plan/free-wall-lines.js';
import { applied, example } from './helpers/building-plan-bands.js';

// The 3D view (3D-1, 2026-12-24), checked as invariants over plans: every room's walls and doors
// and windows go once round its outline, at every height; solids are closed; nothing leaves the
// bounds; and case by case, what is drawn, left out and named. The example: the Bedroom, 0..5 by
// 0..3 m, the room below sharing W3.1 (y 3..3.2, x 3..5) and its door; walls 20 cm.

const POLICY = {
  inheritedChangePolicy: 'apply',
  thicknessAnchor: 'room_face',
  sharedWallDrag: 'widen',
};
const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by;

const triangles = (positions) =>
  Array.from({ length: positions.length / 9 }, (_, index) =>
    [0, 3, 6].map((at) => positions.slice(index * 9 + at, index * 9 + at + 3))
  );
const minus = (a, b) => a.map((value, axis) => value - b[axis]);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalOf = ([a, b, c]) => cross(minus(b, a), minus(c, a));
const areaOf = (positions) =>
  triangles(positions).reduce((sum, entry) => sum + Math.hypot(...normalOf(entry)) / 2, 0);
const surfacesArea = (parts, tones) =>
  parts
    .flatMap((part) => part.surfaces)
    .filter((surface) => !tones || tones.includes(surface.tone))
    .reduce((sum, surface) => sum + areaOf(surface.positions), 0);
const perimeter = ({ vertices }) =>
  vertices.reduce((sum, point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return sum + Math.hypot(next.x - point.x, next.y - point.y);
  }, 0);
const wallHeight = (wall) => wall.properties.wall_height;

const setHeight = (t, label, value) =>
  applied(
    t.apply({
      type: 'set_property',
      faceId: t
        .floor()
        .rooms.flatMap((room) => room.faces)
        .find((face) => face.wallId === t.wall(label).id).id,
      property: 'wall_height',
      value,
    })
  );
const freeWall = (t, from, to) => {
  const room = t.floor().rooms[0];
  applied(
    t.apply({
      type: 'create_wall',
      roomId: room.id,
      vertices: newFreeWallFace(
        [from, to],
        newFreeWallWidth(t.floor(), room.id, t.f.meta.properties)
      ),
      values: {},
    })
  );
};
const slant = (t) => {
  const room = t.floor().rooms[0];
  const corner = room.vertices.find((point) => near(point.x, 0) && near(point.y, 0));
  applied(
    t.apply({ type: 'move_corner', roomId: room.id, vertexId: corner.id, point: { x: 0.8, y: 0 } })
  );
};

const plans = {
  'the example': () => {},
  'bands and windows': (t) => {
    for (const kind of ['ring', 'lintel', 'sill']) applied(t.answer(kind));
    applied(t.window('W1', 1.9, 0.9, 1.2, 'Window 1'));
    applied(t.window('W4', 0.5, 0.9, 1.2, 'Window 2'));
  },
  'a slanted wall': slant,
  'a free wall': (t) => freeWall(t, { x: 1, y: 1.5 }, { x: 3, y: 1.5 }),
  'a free wall from a wall': (t) => freeWall(t, { x: 1.5, y: 0 }, { x: 1.5, y: 1.4 }),
  'a lower wall': (t) => setHeight(t, 'W4', 1.8),
  'a lower shared wall': (t) => setHeight(t, 'W3.1', 2.4),
  'W3 dragged down': (t) =>
    applied(
      t.apply({
        type: 'resize_face',
        faceId: t.floor().rooms[0].faces.find((face) => face.wallId === t.wall('W3').id).id,
        distance: 0.752,
      })
    ),
};
const planOf = (name) => {
  const t = example(POLICY);
  plans[name](t);
  return t.floor();
};

/** The length of a room's walls, doors and windows standing at a level, seen from inside. */
function around(view, room, level) {
  const ofRoom = view.parts.filter((part) => part.kind === 'wall' && part.roomId === room.id);
  let length = 0;
  for (const part of ofRoom)
    for (const { positions } of part.surfaces)
      for (const [a, b, c] of triangles(positions)) {
        // Each rectangle is two triangles; the first has its bottom edge.
        if (!near(a[1], b[1]) || c[1] <= a[1]) continue;
        if (a[1] < level && c[1] > level) length += Math.hypot(b[0] - a[0], b[2] - a[2]);
      }
  return length;
}

for (const name of Object.keys(plans))
  test(`${name}: walls and holes go once round each room, at every height`, () => {
    const floor = planOf(name);
    const view = buildingPlan3dView(floor);
    const free = new Set(
      floor.rooms.flatMap((room) => room.faces.filter((face) => face.freePath)).map((f) => f.wallId)
    );
    const walls = view.parts.filter((part) => part.kind === 'wall' && !free.has(part.wallId));
    for (const room of floor.rooms)
      for (const level of [0.05, 0.7, 1.5, 2.2]) {
        const holes = floor.walls
          .filter((wall) => !free.has(wall.id))
          .flatMap((wall) => [...wall.doors, ...wall.windows].map((opening) => ({ wall, opening })))
          .filter(
            ({ wall, opening }) =>
              (opening.sillHeight || 0) < level &&
              (opening.sillHeight || 0) + opening.height > level &&
              room.faces.some((face) => face.wallId === wall.id)
          )
          .reduce((sum, { opening }) => sum + opening.width, 0);
        if (!floor.walls.every((wall) => wallHeight(wall) > level)) continue;
        const covered = around({ parts: walls }, room, level) + holes;
        // A free wall standing against the outline covers its own width of it.
        const touching = name === 'a free wall from a wall' && room === floor.rooms[0] ? 0.2 : 0;
        assert.ok(
          near(covered + touching, perimeter(room), 0.004),
          `${room.id} at ${level}: ${covered + touching} of ${perimeter(room)}`
        );
      }
  });

for (const name of Object.keys(plans))
  test(`${name}: a wall's open faces and those against other walls close round it`, () => {
    const floor = planOf(name);
    const { walls } = floorFacts(floor);
    const pieces = walls.flatMap((wall) =>
      wall.polygons.map((points) => ({ wallId: wall.id, top: wall.height, points }))
    );
    const stretches = wallStretches(pieces, floor.rooms);
    for (const wall of walls)
      for (const level of [0.01, wall.height - 0.01]) {
        // Each stretch's normal by its length: round a closed outline they add up to nothing.
        const [x, y] = stretches
          .filter((entry) => entry.wallId === wall.id && entry.bottom < level && entry.top > level)
          .reduce(
            (sum, { normal, from, to }) => [
              sum[0] + normal.x * (to - from),
              sum[1] + normal.y * (to - from),
            ],
            [0, 0]
          );
        assert.ok(Math.hypot(x, y) < 0.004, `${wall.name} at ${level}: ${x}, ${y}`);
      }
  });

for (const name of Object.keys(plans))
  test(`${name}: numbers finite, inside the bounds, faces turned to where they are seen from`, () => {
    const floor = planOf(name);
    for (const options of [{}, ...floor.rooms.map((room) => ({ roomId: room.id }))]) {
      const view = buildingPlan3dView(floor, options);
      for (const part of view.parts) {
        for (const { positions } of [...part.surfaces, ...part.lines]) {
          assert.ok(positions.every(Number.isFinite));
          if (['around', 'door', 'window', 'column'].includes(part.kind)) continue;
          for (let index = 0; index < positions.length; index++)
            assert.ok(
              positions[index] >= view.bounds.min[index % 3] - 0.004 &&
                positions[index] <= view.bounds.max[index % 3] + 0.004,
              `${part.kind} leaves the bounds`
            );
        }
        if (part.kind === 'wall')
          for (const { positions } of part.surfaces)
            for (const triangle of triangles(positions)) {
              const [x, , y] = normalOf(triangle);
              assert.ok(x * part.shows.normal.x + y * part.shows.normal.y > 0, 'faces its room');
            }
        if (['wall_top', 'wall_footprint', 'floor', 'around'].includes(part.kind))
          for (const { positions } of part.surfaces)
            assert.ok(
              triangles(positions).every((triangle) => normalOf(triangle)[1] > 0),
              'faces up'
            );
      }
    }
  });

test("a wall's faces, its ends and its top weigh its door and windows out", () => {
  const t = example(POLICY);
  applied(t.window('W1', 1.9, 0.9, 1.2, 'Window 1'));
  const wall = t.wall('W1');
  const view = buildingPlan3dView(t.floor());
  const inside = view.parts.find((part) => part.kind === 'wall' && part.wallId === wall.id);
  assert.ok(near(surfacesArea([inside]), 5 * wallHeight(wall) - 1 * 1.2));
  assert.deepEqual(inside.openingIds, [wall.windows[0].id]);
  // The top stays whole over a window; a doorway up to the wall's top opens it.
  const top = view.parts.find((part) => part.kind === 'wall_top' && part.wallId === wall.id);
  const footprint = view.parts.find(
    (part) => part.kind === 'wall_footprint' && part.wallId === wall.id
  );
  assert.ok(near(surfacesArea([top]) - surfacesArea([footprint]), 1 * 0.2));
});

test('a wall of unknown height: Front’s rule, no top, dashes, its name for the tag', () => {
  const t = example(POLICY);
  setHeight(t, 'W1', null);
  const floor = t.floor();
  const wall = t.wall('W1');
  const view = buildingPlan3dView(floor);
  const highest = Math.max(...floor.walls.map((entry) => wallHeight(entry) ?? 0));
  assert.ok(near(view.bounds.max[1], highest + 0.5));
  const own = view.parts.filter((part) => part.wallId === wall.id);
  assert.ok(!own.some((part) => part.kind === 'wall_top'));
  assert.ok(own.some((part) => part.kind === 'wall_footprint'));
  assert.ok(own.find((part) => part.kind === 'wall').surfaces.every((entry) => entry.unknown));
  assert.deepEqual(
    view.labels.filter((label) => label.kind === 'height_unknown').map((label) => label.text),
    ['W1']
  );
  // A ring beam has no level on it, and that is not a second message.
  applied(t.answer('ring'));
  assert.deepEqual(buildingPlan3dView(t.floor()).notDrawn, []);
});

test('a wall above a lower one shows its end above it, only with the wall', () => {
  const t = example(POLICY);
  setHeight(t, 'W4', 1.8);
  const view = buildingPlan3dView(t.floor());
  const heights = (part) =>
    part.surfaces.flatMap(({ positions }) => positions.filter((_, index) => index % 3 === 1));
  const over = view.parts
    .filter((part) => part.shows.when === 'step')
    .filter((part) => Math.min(...heights(part)) > 0);
  assert.ok(over.length > 0);
  for (const part of over) assert.ok(heights(part).every((value) => value >= 1.8 - 1e-9));
});

test('a wall ends in a face at an outer corner, drawn with it, so its top rests on something', () => {
  const floor = planOf('the example');
  const [bedroom] = floor.rooms;
  const view = buildingPlan3dView(floor, { roomId: bedroom.id });
  const withWall = view.parts.filter((part) => part.kind === 'wall' && part.shows.when === 'step');
  const ends = withWall.filter((part) => !part.shows.without);
  const touching = withWall.filter((part) => part.shows.without);
  assert.ok(ends.length >= 4 && touching.length >= 4);
  const along = (part) =>
    view.parts.some(
      (other) =>
        other.kind === 'wall' &&
        other.shows.when === 'facing' &&
        other.wallId === part.wallId &&
        Math.abs(
          other.shows.normal.x * part.shows.normal.x + other.shows.normal.y * part.shows.normal.y
        ) > 0.9
    );
  for (const part of ends) assert.ok(!along(part), 'across its wall, never along its room');
  for (let turn = 0; turn < 360; turn += 30) {
    const shown = buildingPlan3dShownParts(
      view,
      buildingPlan3dCamera.fit(view.bounds, 1.6, { turn })
    );
    const much = new Map(view.parts.map((part, index) => [part, shown[index]]));
    const top = new Map(
      view.parts
        .filter((part) => part.kind === 'wall_top')
        .map((part) => [part.wallId, much.get(part)])
    );
    const drawn = { has: (part) => much.get(part) > 0 };
    for (const part of ends.filter(drawn.has))
      assert.equal(much.get(part), top.get(part.wallId), 'as much as its top');
    // Where two walls touch, only with the other one faded.
    for (const part of touching.filter(drawn.has)) {
      assert.equal(much.get(part), top.get(part.wallId));
      assert.ok(part.shows.without.every((id) => top.get(id) < 1));
    }
    assert.ok(touching.some((entry) => drawn.has(entry)));
  }
});

test('bands are stripes in the wall, a beam wider than it a body of its own', () => {
  const t = example(POLICY);
  applied(t.answer('lintel'));
  applied(t.floorValues({ floor_lintel_band_underside: 2.2, floor_lintel_band_depth: 0.2 }));
  const plain = buildingPlan3dView(example(POLICY).floor());
  const view = buildingPlan3dView(t.floor());
  const walls = (entry) => entry.parts.filter((part) => part.kind === 'wall');
  assert.ok(near(surfacesArea(walls(view)), surfacesArea(walls(plain)), 1e-4));
  assert.ok(surfacesArea(walls(view), ['band']) > 0);
  const beam = (width) =>
    t.apply({
      type: 'create_opening',
      kind: 'beam',
      wallId: t.wall('W1').id,
      offset: 1,
      length: 1.2,
      depth: 0.15,
      underside: 1.5,
      width,
    });
  applied(beam(0.4));
  const wide = buildingPlan3dView(t.floor()).parts.filter((part) => part.kind === 'wall_beam');
  assert.equal(wide.length, 1);
  assert.ok(near(surfacesArea(wide, ['beam_top']), 1.2 * 0.4));
});

test('a room: its own walls, the rest of the floor as footprints', () => {
  const floor = planOf('the example');
  const [bedroom, other] = floor.rooms;
  const view = buildingPlan3dView(floor, { roomId: bedroom.id });
  assert.deepEqual(view.roomIds, [bedroom.id]);
  const mine = new Set(bedroom.faces.map((face) => face.wallId));
  assert.ok(view.parts.filter((part) => part.wallId).every((part) => mine.has(part.wallId)));
  assert.ok(
    view.parts
      .filter((part) => part.kind === 'wall' && part.shows.when === 'facing')
      .every((part) => part.roomId === bedroom.id)
  );
  const around = view.parts.find((part) => part.kind === 'around');
  assert.ok(areaOf(around.surfaces[0].positions) > 0);
  assert.ok(!buildingPlan3dView(floor).parts.some((part) => part.kind === 'around'));
  assert.equal(buildingPlan3dView(floor, { roomId: 'none' }), null);
  assert.equal(buildingPlan3dView({ ...floor, rooms: [] }), null);
  assert.ok(view.bounds.max[2] < buildingPlan3dView(floor, { roomId: other.id }).bounds.max[2]);
});

test('from any side, the walls in the way are a trace and their footprints stay', () => {
  const floor = planOf('bands and windows');
  for (const options of [{}, { roomId: floor.rooms[0].id }]) {
    const view = buildingPlan3dView(floor, options);
    for (let turn = 0; turn < 360; turn += 30) {
      const camera = buildingPlan3dCamera.fit(view.bounds, 1.6, { turn });
      const eye = buildingPlan3dCamera.eye(camera);
      const shown = buildingPlan3dShownParts(view, camera);
      assert.equal(shown.length, view.parts.length);
      assert.ok(shown.every((value) => value >= 0 && value <= 1));
      const of = (kind) =>
        new Map(
          view.parts
            .map((part, index) => [part.wallId, shown[index], part.kind])
            .filter((entry) => entry[2] === kind)
        );
      const [tops, footprints] = [of('wall_top'), of('wall_footprint')];
      for (const [wall, value] of tops) {
        assert.ok(value >= 0.1 - 1e-9, 'never gone');
        assert.ok(near(footprints.get(wall), (1 - value) / 0.9), 'its footprint as it fades');
      }
      view.parts.forEach((part, index) => {
        if (part.kind !== 'wall' || !shown[index]) return;
        const { point, normal } = part.shows;
        const front = (eye[0] - point.x) * normal.x + (eye[2] - point.y) * normal.y > 0;
        assert.ok(front || part.shows.when === 'facing', 'an end only from its front');
      });
      assert.ok([...tops.values()].includes(1) && [...tops.values()].some((value) => value < 0.2));
    }
  }
});

test('a wall fades as the view turns, without a jump, and less from above', () => {
  const view = buildingPlan3dView(planOf('bands and windows'));
  const at = (angle) =>
    buildingPlan3dShownParts(view, buildingPlan3dCamera.fit(view.bounds, 1.6, angle));
  const watched = view.parts.flatMap(({ kind }, index) =>
    ['wall_top', 'wall_footprint', 'door', 'window'].includes(kind) ? [index] : []
  );
  for (let turn = 0; turn < 360; turn++) {
    const [now, next] = [at({ turn }), at({ turn: turn + 1 })];
    for (const index of watched)
      assert.ok(Math.abs(now[index] - next[index]) < 0.1, `${view.parts[index].kind} at ${turn}`);
  }
  const [low, high] = [at({ turn: 0, tilt: 30 }), at({ turn: 0, tilt: 85 })];
  const least = (shown) =>
    Math.min(...shown.filter((_, index) => view.parts[index].kind === 'wall_top'));
  assert.ok(least(high) > least(low));
});

test('a wall between two rooms and a free wall never fade, seen along their length too', () => {
  const floor = planOf('a free wall from a wall');
  const view = buildingPlan3dView(floor);
  const free = floor.rooms[0].faces.find((face) => face.freePath).wallId;
  const [room, below] = floor.rooms.map((entry) => new Set(entry.faces.map((f) => f.wallId)));
  const shared = [...room].find((id) => below.has(id));
  const tops = [free, shared].map((id) =>
    view.parts.findIndex((part) => part.kind === 'wall_top' && part.wallId === id)
  );
  for (let turn = 0; turn < 360; turn += 0.5) {
    const camera = buildingPlan3dCamera.fit(view.bounds, 1.6, { turn });
    // Moved in line with the free wall (x 1.5) and with the shared one (y 3.1).
    for (const target of [camera.target, [1.5, 0, 1], [4, 0, 3.1]]) {
      const shown = buildingPlan3dShownParts(view, { ...camera, target });
      assert.deepEqual(
        tops.map((index) => shown[index]),
        [1, 1],
        `turned by ${turn}`
      );
    }
  }
});

test('a free wall standing against a doorway is solid seen through it', () => {
  const t = example(POLICY);
  const door = floorFacts(t.floor()).openings.find((entry) => entry.kind === 'door');
  const middle = (door.polygon[0].x + door.polygon[1].x) / 2;
  freeWall(t, { x: middle, y: 3 }, { x: middle, y: 1.5 });
  const floor = t.floor();
  const free = floor.rooms[0].faces.find((face) => face.freePath).wallId;
  const view = buildingPlan3dView(floor);
  const part = view.parts.find((entry) => entry.wallId === free && entry.shows.when === 'through');
  const { width } = part;
  assert.ok(width > 0.05);
  assert.ok(near(surfacesArea([part]), width * (door.head - door.sill)), 'as high as the door');
  const whole = view.parts.find((entry) => entry.wallId === free && entry.shows.when === 'step');
  const height = wallHeight(floor.walls.find((wall) => wall.id === free));
  assert.ok(near(surfacesArea([whole]), width * height), 'no hole of the other wall in its end');
  // The shared wall stays whole from both sides: seen from beyond it, the end shows in its door.
  for (const [turn, seen] of [
    [0, 1],
    [180, 0],
  ]) {
    const shown = buildingPlan3dShownParts(
      view,
      buildingPlan3dCamera.fit(view.bounds, 1.6, { turn })
    );
    assert.equal(shown[view.parts.indexOf(part)], seen, `turned by ${turn}`);
  }
});

test("an entry's element: drawn as its own, named, its wall across the room as the view opens", () => {
  const t = example(POLICY);
  applied(t.window('W1', 1.9, 0.9, 1.2, 'Window 1'));
  const floor = t.floor();
  const [bedroom] = floor.rooms;
  const subjects = [
    ...bedroom.faces.map((face) => [face.id, face.wallId]),
    ...floor.walls.flatMap((wall) =>
      [...wall.doors, ...wall.windows]
        .filter(() => bedroom.faces.some((face) => face.wallId === wall.id))
        .map((opening) => [opening.id, wall.id])
    ),
  ];
  assert.ok(subjects.length >= 6);
  for (const [subjectId, wallId] of subjects) {
    const view = buildingPlan3dView(floor, { roomId: bedroom.id, subjectId });
    const camera = buildingPlan3dCamera.fit(view.bounds, 1.6, view.start);
    const shown = buildingPlan3dShownParts(view, camera);
    const drawn = view.parts.filter((_, index) => shown[index]);
    assert.ok(drawn.some((part) => part.kind === 'wall' && part.wallId === wallId));
    assert.ok(drawn.some((part) => [...part.surfaces, ...part.lines].some((entry) => entry.own)));
    assert.equal(view.labels.filter((label) => label.kind === 'subject').length, 1);
  }
  assert.ok(
    buildingPlan3dView(floor).parts.every((part) =>
      [...part.surfaces, ...part.lines].every((entry) => !entry.own)
    )
  );
});

test("a room's own elevation moves its floor, columns and beams; its walls reach down to it", () => {
  const floor = structuredClone(planOf('the example'));
  const [bedroom, other] = floor.rooms;
  const setLevel = (value) => {
    bedroom.values = { ...bedroom.values, room_elevation: value };
    bedroom.properties = { ...bedroom.properties, room_elevation: value };
    floor.values = { ...floor.values, floor_elevation: 3 };
    other.values = { ...other.values, room_elevation: 3 };
    other.properties = { ...other.properties, room_elevation: 3 };
  };
  const lowest = (parts) =>
    Math.min(
      ...parts.flatMap((part) =>
        part.surfaces.flatMap(({ positions }) => positions.filter((_, index) => index % 3 === 1))
      )
    );
  for (const [elevation, level] of [
    [2.6, -0.4],
    [3.3, 0.3],
  ]) {
    setLevel(elevation);
    bedroom.columns = [
      { id: 'c', position: { x: 1, y: 1 }, width: 0.3, height: 0.3, values: { column_height: 2 } },
    ];
    const view = buildingPlan3dView(floor);
    const of = (kind, room) =>
      view.parts.filter((part) => part.kind === kind && part.roomId === room.id);
    for (const kind of ['floor', 'wall', 'column'])
      assert.ok(near(lowest(of(kind, bedroom)), level), `${kind}: ${lowest(of(kind, bedroom))}`);
    assert.ok(near(lowest(of('wall', other)), 0));
  }
});

test('a raised room without any height still shows its walls, a metre above its own floor', () => {
  const floor = structuredClone(planOf('the example'));
  const [bedroom] = floor.rooms;
  for (const wall of floor.walls) {
    wall.properties.wall_height = null;
    wall.doors = [];
  }
  bedroom.values = { ...bedroom.values, room_elevation: 1 };
  bedroom.properties = { ...bedroom.properties, room_elevation: 1 };
  floor.values = { ...floor.values, floor_elevation: 0 };
  const view = buildingPlan3dView(floor, { roomId: bedroom.id });
  assert.ok(near(view.bounds.max[1], 2));
  const walls = view.parts.filter((part) => part.kind === 'wall' && part.shows.when === 'facing');
  assert.ok(near(surfacesArea(walls), perimeter(bedroom)));
});

test('what has no height yet is left out and listed once', () => {
  const floor = structuredClone(planOf('bands and windows'));
  const wall = floor.walls.find((entry) => entry.windows.length);
  wall.windows[0].height = null;
  floor.rooms[0].beams = [
    { id: 'b', start: { x: 0, y: 1 }, end: { x: 5, y: 1 }, width: 0.2, height: 0.3, values: {} },
  ];
  const view = buildingPlan3dView(floor);
  assert.deepEqual(
    view.notDrawn.map(({ kind }) => kind),
    ['window', 'room_beam']
  );
  assert.ok(!view.parts.some((part) => part.openingId === wall.windows[0].id));
  // Without its height the wall looks whole.
  const face = view.parts.find(
    (part) => part.kind === 'wall' && part.wallId === wall.id && part.shows.when === 'facing'
  );
  assert.ok(!face.openingIds.includes(wall.windows[0].id));
});

test('columns and beams are closed solids, a column of unknown height open at its top', () => {
  const floor = structuredClone(planOf('the example'));
  const column = (id, x, values) => ({
    id,
    position: { x, y: 1 },
    width: 0.3,
    height: 0.4,
    rotation: 30,
    values,
  });
  floor.rooms[0].columns = [column('c1', 1, { column_height: 2 }), column('c2', 2, {})];
  floor.rooms[0].beams = [
    {
      id: 'b',
      start: { x: 0, y: 2 },
      end: { x: 5, y: 2.5 },
      width: 0.2,
      height: 0.3,
      values: { beam_underside: 2.2 },
    },
  ];
  const view = buildingPlan3dView(floor);
  // Each edge of a closed solid runs once each way.
  const open = (id) => {
    const edges = new Map();
    const key = (point) => point.map((value) => value.toFixed(6)).join();
    for (const { positions } of view.parts.find((part) => part.elementId === id).surfaces)
      for (const corners of triangles(positions))
        corners.forEach((corner, index) => {
          const [a, b] = [key(corner), key(corners[(index + 1) % 3])];
          edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) || 0) + 1);
        });
    return [...edges.keys()].filter((edge) => !edges.has(edge.split('|').reverse().join('|')));
  };
  assert.deepEqual([open('c1').length, open('b').length, open('c2').length], [0, 0, 4]);
  assert.ok(view.labels.some((label) => label.kind === 'height_unknown' && label.id === 'c2'));
  const heights = floor.walls.map(wallHeight);
  const level = (id) =>
    Math.max(
      ...view.parts
        .find((part) => part.elementId === id)
        .surfaces.flatMap(({ positions }) => positions.filter((_, index) => index % 3 === 1))
    );
  assert.ok(near(level('c1'), 2.003));
  assert.ok(near(level('c2'), Math.max(...heights)));
});

test('a wall of unknown thickness is a sheet on its line, seen from both sides', () => {
  const floor = structuredClone(planOf('the example'));
  const wall = floor.walls.find((entry) => entry.autoLabel === 'W1');
  wall.properties.wall_thickness = null;
  const view = buildingPlan3dView(floor);
  const own = view.parts.filter((part) => part.wallId === wall.id);
  assert.ok(own.some((part) => part.kind === 'wall'));
  assert.ok(!own.some((part) => ['wall_top', 'wall_footprint'].includes(part.kind)));
});

test('names of several rooms hang as high as their walls, where no wall stands before them', () => {
  const floor = planOf('the example');
  const [bedroom] = floor.rooms;
  const nameIn = (options) =>
    buildingPlan3dView(floor, options).labels.find((label) => label.id === bedroom.id);
  const [among, alone] = [nameIn({}), nameIn({ roomId: bedroom.id })];
  const highest = Math.max(
    ...bedroom.faces.map((face) => wallHeight(floor.walls.find((wall) => wall.id === face.wallId)))
  );
  assert.ok(near(among.at[1], highest) && near(alone.at[1], 0));
  assert.deepEqual([among.at[0], among.at[2]], [alone.at[0], alone.at[2]]);
});
