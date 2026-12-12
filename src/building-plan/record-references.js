/**
 * The plan's id and wall reference fields in the record (step 6, 2, unit 4; 2026-12-12): each row
 * gets its element's id, and a door, window, wall beam or room's wall row the physical wall it is
 * on, by id and by label as the wall's list shows it (typed, else automatic: W1, W4.1). Written
 * from the model each time the record is written, never read back (role `reference`;
 * `schema/building-plan-reference-fields.js` adds the fields).
 */

const ID_FIELDS = Object.freeze({
  floors: 'floor_id',
  rooms: 'room_id',
  physical_walls: 'wall_id',
  doors: 'door_id',
  windows: 'window_id',
  wall_beams: 'wall_beam_id',
  columns: 'column_id',
  beams: 'beam_id',
  objects: 'object_id',
});
const WALL_FIELDS = Object.freeze({
  walls: 'wall_face_wall',
  doors: 'door_wall',
  windows: 'window_wall',
  wall_beams: 'wall_beam_wall',
});

/** A physical wall's name as its list shows it. */
export const buildingPlanWallLabel = (wall, index) =>
  wall.values?.wall_label || wall.autoLabel || `W${index + 1}`;

/**
 * Write a row's references.
 * @param {(meta: object, node: string, row: object, name: string, value: unknown) => void} write
 *   `records.js`'s field writer.
 * @param {object} meta
 * @param {string} node
 * @param {object} row
 * @param {{ id?: string|null, wall?: { id: string, label: string }|null }} references
 */
export function writeBuildingPlanReferences(write, meta, node, row, { id = null, wall = null }) {
  if (ID_FIELDS[node]) write(meta, node, row, ID_FIELDS[node], id);
  if (WALL_FIELDS[node]) {
    write(meta, node, row, `${WALL_FIELDS[node]}_id`, wall?.id ?? null);
    write(meta, node, row, `${WALL_FIELDS[node]}_label`, wall?.label ?? null);
  }
}
