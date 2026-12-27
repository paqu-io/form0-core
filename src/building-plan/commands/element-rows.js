import { copyBuildingPlanData as copy } from '../model.js';
import { buildingPlanOperationsForRow } from '../transactions.js';

/**
 * An element's row in the record, as a person opens it in the form: its fields are what a command
 * can answer, and an answer goes through the same path as one typed in the row
 * (`buildingPlanOperationsForRow`). A door, window or wall beam is read in the room it is named
 * from, so its distance and the side it opens to are that room's.
 */

const NODES = Object.freeze({
  floor: 'floors',
  room: 'rooms',
  wall: 'walls',
  free_wall: 'walls',
  door: 'face_doors',
  window: 'face_windows',
  wall_beam: 'face_beams',
  column: 'columns',
  beam: 'beams',
});

/** The kinds that have a row of their own. */
export const ROW_KINDS = Object.freeze(Object.keys(NODES));

const isStorage = ({ binding }) =>
  binding?.role === 'storage' || binding?.storageRole === 'storage';

/** Its place in `parent`'s rows, by the id its model keeps. */
function part(node, parent, id) {
  const { dataName } = node.fields.find(isStorage);
  const rows = parent.repeatable?.[node.preferredKey] || [];
  const index = rows.findIndex((row) => JSON.parse(row.values[dataName]).id === id);
  return { key: node.preferredKey, index };
}

/**
 * @param {object} found `findElement`'s, of one of `ROW_KINDS`
 * @param {{ meta: object, record: object }} context
 * @returns {{ node: object, path: Array<{ key: string, index: number }>, row: object,
 *   values: Record<string, unknown>, floorId: string }} `values`: the row's and those above it,
 *   which its conditions may read
 */
export function elementRow({ kind, floor, room, face, opening, item }, { meta, record }) {
  const steps = [[NODES.floor, floor.id]];
  if (room) steps.push([NODES.room, room.id]);
  if (face) steps.push([NODES.wall, face.id]);
  if (opening || item) steps.push([NODES[kind], (opening || item).id]);
  const path = [];
  let row = record;
  let node = null;
  let values = { ...record.values };
  for (const [nodeKey, id] of steps) {
    node = meta.repeatablesByNodeKey[nodeKey];
    const place = part(node, row, id);
    path.push(place);
    row = row.repeatable[place.key][place.index];
    values = { ...values, ...row.values };
  }
  return { node, path, row, values, floorId: floor.id };
}

/**
 * The operation of a row edited: `values` by the fields' stored names, and `reset`, the stored
 * names of fields that go back to the answer they follow.
 */
export function rowOperation({ path, row }, { values = {}, reset = [] }, { meta, record }) {
  const editedRow = copy(row);
  Object.assign(editedRow.values, copy(values));
  return buildingPlanOperationsForRow({
    meta,
    record,
    path,
    initialRow: row,
    editedRow,
    resetProperties: reset,
  });
}
