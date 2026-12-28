/**
 * The rows a previewed plan would have, by their ids and places alone: all the canvas's snapshot
 * reads from a record (`canvas-snapshot.js`), as it takes every value from the plan. Writing the
 * whole record at each step of a drag took a fifth of it (2026-12-26). Never stored, never handed
 * to a host: `writeBuildingPlanPreviewRecord` is for that.
 */
import { generateUuidV7 } from '../utilities/uuid.js';
import { WALL_CHILDREN } from './wall-children.js';

const nodeOf = (meta, name) => meta.repeatablesByNodeKey[name];
// The field that holds a row's model, its own or, in a copy on a side, the copied one.
const storageOf = (meta, name) =>
  nodeOf(meta, name).fields.find(
    ({ binding }) => binding?.role === 'storage' || binding?.storageRole === 'storage'
  ).dataName;

// The rows a record has, by what they stand for: a drag previews many plans over one record.
const KNOWN = new WeakMap();

function knownRows(meta, record) {
  if (KNOWN.has(record)) return KNOWN.get(record);
  const known = new Map();
  const read = (name, parent, children) => {
    const node = nodeOf(meta, name);
    if (!node) return;
    const storage = storageOf(meta, name);
    for (const row of parent.repeatable?.[node.preferredKey] || []) {
      try {
        known.set(`${name}:${JSON.parse(row.values[storage]).id}`, row.id);
      } catch {
        continue;
      }
      children?.(row);
    }
  };
  read('floors', record, (floor) =>
    read('rooms', floor, (room) => {
      for (const name of ['columns', 'beams']) read(name, room);
      read('walls', room);
    })
  );
  KNOWN.set(record, known);
  return known;
}

/**
 * @param {{ meta: object, record: object, plan: object, activeFloorIndex: number }} options the
 *   plan's metadata, the record it is previewed over, the previewed plan and the floor shown
 * @returns {object} a record of rows that hold only their ids; the other floors' hold no rows
 */
export function buildingPlanPreviewRows({ meta, record, plan, activeFloorIndex }) {
  const known = knownRows(meta, record);
  const list = (name, items, repeatable = () => ({})) => {
    const node = nodeOf(meta, name);
    if (!node) return {};
    const storage = storageOf(meta, name);
    return {
      [node.preferredKey]: items.map((item) => ({
        id: known.get(`${name}:${item.id}`) ?? generateUuidV7(),
        values: { [storage]: JSON.stringify({ id: item.id }) },
        repeatable: repeatable(item),
      })),
    };
  };
  // A wall's openings and beams stand in the row of each side they are seen on.
  const seenOn = (face, wall, { list: name, spanKey }) =>
    (wall[name] || []).filter((item) =>
      face.bindings.some(
        (binding) =>
          binding.segmentId === item.segmentId &&
          item.offset >= binding.interval[0] - 1e-6 &&
          item.offset + item[spanKey] <= binding.interval[1] + 1e-6
      )
    );
  return {
    repeatable: list('floors', plan.floors, (floor) => {
      if (floor !== plan.floors[activeFloorIndex]) return {};
      const walls = new Map(floor.walls.map((wall) => [wall.id, wall]));
      return list('rooms', floor.rooms, (room) => ({
        ...list('walls', room.faces, (face) =>
          Object.assign(
            {},
            ...WALL_CHILDREN.map((child) =>
              list(child.copy, seenOn(face, walls.get(face.wallId), child))
            )
          )
        ),
        ...list('columns', room.columns),
        ...list('beams', room.beams),
      }));
    }),
  };
}
