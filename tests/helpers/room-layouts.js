import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../../src/index.js';
import { createBuildingPlanExample } from '../../examples/building-plan/create-example.js';
import { planTurn } from './plan-turns.js';

// Plans drawn from outlines, beyond the two-room example: thicknesses, doors, answers, slants, mirrored
// or turned. Places given and read stay as written in `rooms`, however the plan is laid on the page.
// `openSnapshot` opens a plan that was saved elsewhere the same way.

const { meta } = createBuildingPlanExample();
const choice = (value, label) => ({ choice: [{ value, label }], other: [] });
const round = (value) => +value.toFixed(3);
export const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const box = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** The example's rooms: the Bedroom, top left, and Room 2, bottom right, `gap` apart. */
export const twoRooms = (gap = 0.2) => [box(0, 0, 5, 3), box(3, 3 + gap, 5, 3)];

export const distanceTo = (point, a, b) => {
  const length = far(a, b) || 1e-12;
  const t = ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length ** 2;
  const on = Math.max(0, Math.min(1, t));
  return far(point, { x: a.x + on * (b.x - a.x), y: a.y + on * (b.y - a.y) });
};

// The room tool's outline: clockwise on the page, from the top-left corner.
const asDrawnOnPage = (vertices, flipped) => {
  const list = flipped ? [...vertices].reverse() : vertices;
  const isBefore = (a, b) => a.y < b.y - 1e-9 || (Math.abs(a.y - b.y) < 1e-9 && a.x < b.x);
  const first = list.reduce((best, v, i) => (isBefore(v, list[best]) ? i : best), 0);
  return [...list.slice(first), ...list.slice(0, first)];
};

const ENTRY = { scopeId: 'entry' };

/** Sessions that share a count of new ids, which start with `prefix`. */
function sessions(prefix, { properties = meta.properties, editingPolicy }) {
  let serial = 0;
  return (snapshot) =>
    createBuildingPlanSession({
      ...(snapshot && { snapshot }),
      properties,
      createId: () => `${prefix}-${String(++serial).padStart(4, '0')}`,
      editingPolicy,
    });
}

const openingsOf = (wall) => [
  ...(wall.doors || []).map((door) => ({ ...door, kind: 'door' })),
  ...(wall.windows || []).map((window) => ({ ...window, kind: 'window' })),
];

/** Every door's and window's id, kind, middle and wall. */
export const openingPlaces = (floor, turned) =>
  floor.walls.flatMap((wall) =>
    openingsOf(wall).map(({ id, kind, segmentId, offset, width }) => {
      const { start, end } = wall.segments.find((entry) => entry.id === segmentId);
      const t = (offset + width / 2) / far(start, end);
      const middle = { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) };
      return { id, kind, at: turned.back(middle), wall: wall.autoLabel };
    })
  );

/**
 * A plan in an open entry: drags go into it, as on the page, until `save`. With `answer`, a question
 * gets it, or the first answer it offers, and the result says which ones it `asked` for.
 */
function planOn(session, shared) {
  const { floorId, open, prefix, turned, doorIds, sessionOptions, answer } = shared;
  const { to } = turned;
  session.beginScope({ id: 'entry' });
  // Read once between two changes: a session copies the plan it gives and the one it gets.
  let snapshot = null;
  const read = () => (snapshot ??= session.getSnapshot());
  const floor = () => read().floors[0];
  /**
   * The wall face there, within 0.02 m; `null` when none is. With `outwards` only one that faces that
   * way: beside a step of a few millimetres the next wall can be nearer.
   */
  const findFace = (index, [x, y], outwards) => {
    const room = floor().rooms[index];
    const point = to({ x, y });
    const at = (id) => room.vertices.find((vertex) => vertex.id === id);
    const ahead = outwards && to({ x: x + outwards[0], y: y + outwards[1] });
    const facesThatWay = (a, b) =>
      !outwards ||
      Math.abs((b.x - a.x) * (ahead.x - point.x) + (b.y - a.y) * (ahead.y - point.y)) <
        0.01 * far(a, b);
    const found = room.faces
      .flatMap((face) =>
        face.edgeIds.map((id) => {
          const edge = room.edges.find((entry) => entry.id === id);
          return { face, ends: [at(edge.startId), at(edge.endId)] };
        })
      )
      .filter(({ ends }) => facesThatWay(...ends))
      .map(({ face, ends }) => ({ face, off: distanceTo(point, ...ends) }))
      .sort((a, b) => a.off - b.off)[0];
    return found?.off < 0.02 ? found.face : null;
  };
  const faceAt = (index, at) => {
    const face = findFace(index, at);
    assert.ok(face, `a wall at ${at} in room ${index}`);
    return face;
  };
  return {
    floorId,
    turned,
    doorIds,
    floor,
    findFace,
    faceAt,
    wallAt: (index, at) => floor().walls.find((wall) => wall.id === faceAt(index, at).wallId),
    apply(operation) {
      snapshot = null;
      const result = session.apply({ floorId, ...operation }, ENTRY);
      if (result.status !== 'pending' || !answer) return result;
      const { requestId, buttons } = result.uiOperations[0].params;
      const offered = buttons.map(({ id }) => id).filter((id) => id !== 'cancel');
      const value = offered.includes(answer) ? answer : offered[0];
      return { ...session.resolveUIRequest(requestId, { value }), asked: offered.join('/') };
    },
    validate: () => session.validate(),
    /** Save, and the plan opened again. */
    save() {
      session.acceptScope('entry');
      session = open(read());
      snapshot = null;
      session.beginScope({ id: 'entry' });
    },
    /** The plan as it stands, saved and opened again on its own; this one stays as it is. */
    copy() {
      const next = `${prefix}c`;
      const openCopy = sessions(next, sessionOptions);
      return planOn(openCopy(read()), { ...shared, open: openCopy, prefix: next });
    },
    cornerCommand(index, [x, y], [dx, dy]) {
      const room = floor().rooms[index];
      const at = to({ x, y });
      const vertex = room.vertices.reduce((best, v) => (far(v, at) < far(best, at) ? v : best));
      assert.ok(far(vertex, at) < 2e-3, `a corner at ${x}, ${y} in room ${index}`);
      const point = to({ x: x + dx, y: y + dy });
      return { type: 'move_corner', roomId: room.id, vertexId: vertex.id, point };
    },
    wallCommand: (index, at, distance) => ({
      type: 'resize_face',
      faceId: faceAt(index, at).id,
      distance,
    }),
    corner(index, at, by) {
      return this.apply(this.cornerCommand(index, at, by));
    },
    wall(index, at, distance) {
      return this.apply(this.wallCommand(index, at, distance));
    },
    thickness(index, at, value) {
      return this.answer(index, at, 'wall_thickness', value);
    },
    /** An answer of the wall there, or of its side in the room. */
    answer(index, at, property, value) {
      const { id: faceId, wallId } = faceAt(index, at);
      const subject =
        meta.properties[property]?.scope === 'physical_wall' ? { wallId } : { faceId };
      return this.apply({ type: 'set_property', ...subject, property, value });
    },
    outline: (index) =>
      floor().rooms[index].vertices.map((vertex) => {
        const { x, y } = turned.back(vertex);
        return [round(x), round(y)];
      }),
    openings: () => openingPlaces(floor(), turned),
    doors() {
      return this.openings().map(({ at }) => [round(at.x), round(at.y)]);
    },
  };
}

/**
 * A plan saved elsewhere, in an open entry, as drawn.
 * @param {Object} options
 * @param {Object} options.snapshot
 * @param {Object} options.properties the session's
 * @param {Object} options.editingPolicy
 * @param {string} options.answer to every question that offers it; the first one offered to others
 */
export function openSnapshot({ snapshot, properties, editingPolicy, answer }) {
  const [floor] = snapshot.floors;
  const sessionOptions = { properties, editingPolicy };
  const open = sessions('id', sessionOptions);
  return planOn(open(snapshot), {
    floorId: floor.id,
    open,
    prefix: 'id',
    turned: planTurn(),
    doorIds: floor.walls.flatMap(openingsOf).map(({ id }) => id),
    sessionOptions,
    answer,
  });
}

/**
 * @param {Object} options
 * @param {Array<Array<[number, number]>>} options.rooms outlines, clockwise on the page
 * @param {number} [options.exterior] outside walls' thickness
 * @param {number} [options.interior] inside walls' thickness
 * @param {Array<[number, number, number]>} [options.doors] the middle on its wall, and the width
 * @param {Array<[number, [number, number], number]>} [options.own] walls with a thickness of their
 *   own: the room, a point on its side of the wall, the thickness
 * @param {Array<[number, [number, number], { material?: string, finish?: string }]>} [options.answers]
 *   walls with answers of their own: the room, a point on its side of the wall, the wall's material and
 *   that side's finish
 * @param {string} [options.sharedWallDrag] the editing policy; `widen` is the page's
 * @param {Array<[number, [number, number], [number, number]]>} [options.moved] corners dragged and
 *   saved once the plan is drawn: the room, the corner, by how much
 * @param {string} [options.turn] how the plan lies on the page (`plan-turns.js`); needs `width` and
 *   `height`, the plan's
 * @param {number} [options.mirror] the plan's width: drawn mirrored
 */
export function layout({
  rooms,
  exterior = 0.2,
  interior = 0.2,
  doors = [],
  own = [],
  answers = [],
  sharedWallDrag = 'widen',
  moved = [],
  mirror,
  turn = mirror == null ? 'asDrawn' : 'mirrored',
  width = mirror,
  height,
}) {
  const turned = planTurn({ turn, width, height });
  const sessionOptions = { editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag } };
  const open = sessions('id', sessionOptions);
  const session = open();
  const must = (result, told) => {
    assert.equal(result.status, 'applied', `${told} ${JSON.stringify(result.issues)}`);
    return result;
  };
  const apply = (operation) => must(session.apply(operation), operation.type);
  const floorId = apply({
    type: 'create_floor',
    values: {
      floor_name: choice('ground_floor', 'Ground floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: interior,
      floor_exterior_wall_thickness: exterior,
    },
  }).created.id;
  for (const outline of rooms)
    apply({
      type: 'create_room',
      floorId,
      vertices: asDrawnOnPage(
        outline.map(([x, y]) => turned.to({ x, y })),
        turned.flipped
      ),
      values: { room_name: choice('bedroom', 'Bedroom') },
    });
  const doorIds = doors.map(([x, y, doorWidth]) => {
    const point = turned.to({ x, y });
    const [wall, segment] = session
      .getSnapshot()
      .floors[0].walls.flatMap((entry) => entry.segments.map((part) => [entry, part]))
      .find(([, { start, end }]) => distanceTo(point, start, end) < 1e-6);
    const offset = +(far(point, segment.start) - doorWidth / 2).toFixed(9);
    const door = { kind: 'door', offset, width: doorWidth, height: 2 };
    return apply({ type: 'create_opening', floorId, wallId: wall.id, ...door }).created.id;
  });
  const plan = planOn(session, { floorId, open, prefix: 'id', turned, doorIds, sessionOptions });
  for (const [index, at, value] of own) must(plan.thickness(index, at, value), `thickness ${at}`);
  for (const [index, at, given] of answers)
    for (const [property, value] of Object.entries(given))
      must(plan.answer(index, at, property, value), `${property} ${at}`);
  if (own.length || answers.length) plan.save();
  for (const [index, at, by] of moved) {
    must(plan.corner(index, at, by), `corner ${at} by ${by}`);
    plan.save();
  }
  return plan;
}

export const applied = (plan, result, ...told) => {
  assert.equal(result.status, 'applied', `${told.join(' ')}: ${JSON.stringify(result.issues)}`);
  assert.deepEqual(plan.validate(), [], told.join(' '));
};
