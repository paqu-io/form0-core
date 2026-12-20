import { BUILDING_PLAN_PROPERTIES } from './model.js';
import { extractBuildingPlanPrimary } from './derive/extract.js';
import { ATTACH_M, columnContacts, freeWallLines } from './derive/attached-contacts.js';
import { halfWidth } from './derive/partition-portions.js';
import { deriveBuildingPlanPieces } from './derive/pieces.js';
import { wallWidthAt } from './derive/follow-columns.js';
import { offset } from './derive/grid.js';

/**
 * The walls a column stands against (column placement, roadmap chunk 3, option B, 2026-12-20),
 * for its row's reference fields (`record-references.js`): read from the contacts 4b keeps
 * (`columnContacts`), so what the record says is what core keeps when the wall or the column
 * changes. At most two (a corner, or centred where two midlines meet), in the wall list's order.
 * Metres.
 */

/** A room face contact's kind, as saved (`BUILDING_PLAN_COLUMN_PLACEMENTS`). */
const FACE_PLACEMENTS = Object.freeze({
  flushIn: 'flush_inside',
  midline: 'centred',
  far: 'flush_far_face',
  flushOut: 'in_wall',
  inWall: 'in_wall',
});

/**
 * The physical wall of the room's wall row on the contact's face. A room edge has one row (a split
 * adds a room vertex; none of the derive corpus's 800 floors has two rows on an edge, 2026-12-20).
 */
function faceWallId(room, anchors, contact) {
  const { startId, endId } = contact.anchor;
  const edge = (room.edges || []).find(
    (entry) => entry.startId === startId && entry.endId === endId
  );
  const anchor =
    edge && anchors.find((entry) => entry.roomId === room.id && entry.edgeId === edge.id);
  return anchor?.subjectId ?? null;
}

/** A free wall contact: centred on it; a side on one of its faces, beside it or in it. */
function freeWallPlacement(primary, contact, column, halfOf) {
  const partition = primary.partitions.find((entry) => entry.faceId === contact.anchor.faceId);
  if (!partition) return null;
  if (contact.kind === 'centred') return { wallId: partition.subjectId, placement: 'centred' };
  const half = halfOf(partition);
  const lines = freeWallLines(partition, half);
  if (!lines) return null;
  const inIt = Math.abs(offset(lines.mid, column.position)) < half - ATTACH_M;
  return { wallId: partition.subjectId, placement: inIt ? 'in_wall' : 'flush_inside' };
}

/**
 * @param {object} floor a floor of the plan (the model)
 * @param {object} [properties] the section's properties (`meta.properties`)
 * @returns {Map<string, Array<{ wallId: string, placement: string }>>} by column id; an empty list
 *   for a column touching no wall
 */
export function buildingPlanColumnWalls(floor, properties = {}) {
  const result = new Map();
  if (!(floor?.rooms || []).some((room) => room.columns?.length)) return result;
  const specifications = { ...BUILDING_PLAN_PROPERTIES, ...properties };
  const primary = extractBuildingPlanPrimary(floor);
  const halves = new Map();
  const halfOf = (partition) => {
    if (!halves.has(partition.faceId))
      halves.set(partition.faceId, halfWidth(primary, partition, specifications));
    return halves.get(partition.faceId);
  };
  let derived = null;
  const widthAt = (roomId, point, tangent) => {
    derived ||= deriveBuildingPlanPieces(primary, specifications);
    return wallWidthAt(derived, roomId, point, tangent);
  };
  const order = new Map((floor.walls || []).map((wall, index) => [wall.id, index]));
  for (const room of primary.rooms)
    for (const column of room.columns || []) {
      const walls = [];
      for (const contact of columnContacts(primary, room, column, halfOf, widthAt)) {
        const placed =
          contact.anchor.type === 'face'
            ? {
                wallId: faceWallId(room, primary.anchors, contact),
                placement: FACE_PLACEMENTS[contact.kind],
              }
            : freeWallPlacement(primary, contact, column, halfOf);
        if (placed?.wallId && placed.placement && !walls.some((w) => w.wallId === placed.wallId))
          walls.push(placed);
      }
      walls.sort((a, b) => (order.get(a.wallId) ?? Infinity) - (order.get(b.wallId) ?? Infinity));
      result.set(column.id, walls.slice(0, 2));
    }
  return result;
}
