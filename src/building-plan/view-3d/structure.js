import { beamOutline } from '../beam-body.js';
import { buildingPlanShortLabel } from '../short-labels.js';
import { numberOf, roomLevel } from './floor-facts.js';
import { grown, prism } from './shapes.js';

/**
 * A room's columns and beams as solids (3D view), from the room's own floor level. A column of
 * unknown height goes up to its room's tallest wall, without a top, in dashes.
 */

// Columns stand a few millimetres out of a wall they are flush with, so neither flickers.
const PROUD = 0.003;

/** A column's footprint: its box about its centre, turned by its rotation (degrees). */
function columnBody({ position, width, height, rotation }) {
  const angle = ((rotation || 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => {
    const [u, v] = [(i * width) / 2, (j * height) / 2];
    return { x: position.x + u * c - v * s, y: position.y + u * s + v * c };
  });
}

/**
 * @param {object} floor
 * @param {object} room
 * @param {number} tallest the level its tallest wall is drawn to
 * @returns {Array<{ kind: 'column' | 'room_beam', id: string, name: string, polygon: object[],
 *   bottom: number | null, top: number | null, unknown: boolean }>} `bottom` null: a beam whose
 *   underside or depth isn't known, not drawn
 */
export function structureOf(floor, room, tallest) {
  const level = roomLevel(floor, room);
  const columns = (room.columns || [])
    .filter((column) => column.position && column.width > 0 && column.height > 0)
    .map((column) => {
      const height = numberOf(column, 'column_height');
      return {
        kind: 'column',
        id: column.id,
        name: buildingPlanShortLabel('column', column.values?.column_label),
        polygon: grown(columnBody(column), PROUD),
        bottom: level,
        top: height === null ? Math.max(tallest, level + 1) : level + height + PROUD,
        unknown: height === null,
      };
    });
  const beams = (room.beams || [])
    .filter((beam) => beam.start && beam.end && beam.width > 0)
    .map((beam) => {
      const underside = numberOf(beam, 'beam_underside');
      const known = underside !== null && Number.isFinite(beam.height);
      return {
        kind: 'room_beam',
        id: beam.id,
        name: buildingPlanShortLabel('beam', beam.values?.beam_label),
        polygon: beamOutline(beam.start, beam.end, beam.width / 2, room.vertices),
        bottom: known ? level + underside : null,
        top: known ? level + underside + beam.height : null,
        unknown: false,
      };
    })
    .filter((beam) => beam.polygon.length > 2);
  return [...columns, ...beams];
}

/** A solid on a footprint as drawn: its sides, its two ends, its edges. */
export function solidShapes({ polygon, bottom, top, unknown = false }, tone, own) {
  const body = prism(polygon, bottom, top);
  const of = (shade, positions, name = tone) => ({ tone: name, own, shade, positions });
  return {
    surfaces: [
      ...body.sides.map((side) => of(side.shade, side.positions)),
      ...(unknown ? [] : [of(0, body.top, `${tone}_top`)]),
      of(1, body.bottom),
    ],
    lines: [{ tone: 'edge', own, positions: body.edges({ open: unknown }) }],
  };
}
