import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../../src/index.js';
import { createBuildingPlanExample } from '../../examples/building-plan/create-example.js';

// Plans drawn from outlines, beyond the two-room example: thicknesses, doors, mirrored.

const { meta } = createBuildingPlanExample();
const choice = (value, label) => ({ choice: [{ value, label }], other: [] });
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const round = (value) => +value.toFixed(3);

export const box = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** The example's rooms: the Bedroom, top left, and Room 2, bottom right, `gap` apart. */
export const twoRooms = (gap = 0.2) => [box(0, 0, 5, 3), box(3, 3 + gap, 5, 3)];

const distanceTo = (point, a, b) => {
  const length = far(a, b);
  const t = ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length ** 2;
  const on = Math.max(0, Math.min(1, t));
  return far(point, { x: a.x + on * (b.x - a.x), y: a.y + on * (b.y - a.y) });
};

/**
 * @param {Object} options
 * @param {Array<Array<[number, number]>>} options.rooms outlines, clockwise on the page
 * @param {number} [options.exterior] outside walls' thickness
 * @param {number} [options.interior] inside walls' thickness
 * @param {Array<[number, number, number]>} [options.doors] the middle on its wall, and the width
 * @param {number} [options.mirror] the plan's width: drawn mirrored. Places given and read stay as
 *   written in `rooms`.
 */
export function layout({ rooms, exterior = 0.2, interior = 0.2, doors = [], mirror }) {
  const turn = ({ x, y }) => ({ x: mirror == null ? x : +(mirror - x).toFixed(9), y });
  let serial = 0;
  const open = (snapshot) =>
    createBuildingPlanSession({
      ...(snapshot && { snapshot }),
      properties: meta.properties,
      createId: () => `id-${String(++serial).padStart(4, '0')}`,
      editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag: 'widen' },
    });
  let session = open();
  const must = (operation) => {
    const result = session.apply(operation);
    assert.equal(result.status, 'applied', `${operation.type} ${JSON.stringify(result.issues)}`);
    return result;
  };
  const floorId = must({
    type: 'create_floor',
    values: {
      floor_name: choice('ground_floor', 'Ground floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: interior,
      floor_exterior_wall_thickness: exterior,
    },
  }).created.id;
  for (const outline of rooms) {
    const vertices = outline.map(([x, y]) => turn({ x, y }));
    must({
      type: 'create_room',
      floorId,
      vertices: mirror == null ? vertices : vertices.reverse(),
      values: { room_name: choice('bedroom', 'Bedroom') },
    });
  }
  const floor = () => session.getSnapshot().floors[0];
  const faceAt = (index, [x, y]) => {
    const room = floor().rooms[index];
    const point = turn({ x, y });
    const at = (id) => room.vertices.find((vertex) => vertex.id === id);
    const found = room.faces
      .flatMap((face) =>
        face.edgeIds.map((id) => {
          const edge = room.edges.find((entry) => entry.id === id);
          return { face, off: distanceTo(point, at(edge.startId), at(edge.endId)) };
        })
      )
      .sort((a, b) => a.off - b.off)[0];
    assert.ok(found.off < 0.02, `a wall at ${x}, ${y} in room ${index}`);
    return found.face;
  };
  for (const [x, y, width] of doors) {
    const point = turn({ x, y });
    const [wall, segment] = floor()
      .walls.flatMap((entry) => entry.segments.map((part) => [entry, part]))
      .find(([, { start, end }]) => distanceTo(point, start, end) < 1e-6);
    const offset = +(far(point, segment.start) - width / 2).toFixed(9);
    must({
      type: 'create_opening',
      floorId,
      wallId: wall.id,
      kind: 'door',
      offset,
      width,
      height: 2,
    });
  }
  // Drags go into one entry, as on the page, until `save`.
  const ENTRY = { scopeId: 'entry' };
  session.beginScope({ id: 'entry' });
  return {
    floorId,
    floor,
    faceAt,
    wallAt: (index, at) => floor().walls.find((wall) => wall.id === faceAt(index, at).wallId),
    apply: (operation) => session.apply({ floorId, ...operation }, ENTRY),
    validate: () => session.validate(),
    /** Save, and the plan opened again. */
    save() {
      session.acceptScope('entry');
      session = open(structuredClone(session.getSnapshot()));
      session.beginScope({ id: 'entry' });
    },
    corner(index, [x, y], [dx, dy]) {
      const room = floor().rooms[index];
      const vertex = room.vertices.find((entry) => far(entry, turn({ x, y })) < 2e-3);
      assert.ok(vertex, `a corner at ${x}, ${y} in room ${index}`);
      const point = turn({ x: x + dx, y: y + dy });
      return this.apply({ type: 'move_corner', roomId: room.id, vertexId: vertex.id, point });
    },
    wall(index, at, distance) {
      return this.apply({ type: 'resize_face', faceId: faceAt(index, at).id, distance });
    },
    thickness(index, at, value) {
      const wallId = faceAt(index, at).wallId;
      return this.apply({ type: 'set_property', wallId, property: 'wall_thickness', value });
    },
    outline: (index) =>
      floor().rooms[index].vertices.map((vertex) => {
        const { x, y } = turn(vertex);
        return [round(x), round(y)];
      }),
    doors: () =>
      floor().walls.flatMap((wall) =>
        (wall.doors || []).map((door) => {
          const { start, end } = wall.segments.find((entry) => entry.id === door.segmentId);
          const t = (door.offset + door.width / 2) / far(start, end);
          const middle = { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) };
          const { x, y } = turn(middle);
          return [round(x), round(y)];
        })
      ),
  };
}

export const applied = (plan, result, ...told) => {
  assert.equal(result.status, 'applied', `${told.join(' ')}: ${JSON.stringify(result.issues)}`);
  assert.deepEqual(plan.validate(), [], told.join(' '));
};
