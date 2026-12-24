import { bandOf } from '../band-rows.js';
import { buildingPlanFootprints, subtractConvex } from '../footprints.js';
import { at, segmentFrame } from '../geometry.js';
import { buildingPlanSegmentThickness } from '../model.js';
import { nameOf } from '../wall-children.js';
import { buildingPlanDoorSwing, buildingPlanWindowSwing } from '../opening-swing.js';
import { buildingPlanShortLabel } from '../short-labels.js';
import { NEAR } from './wall-stretches.js';

/**
 * What the 3D view reads from a floor: its walls' material with their heights, bands and beams,
 * and its doors and windows, in metres. A value nobody gave stays null.
 */

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
export const numberOf = (element, name) =>
  [element?.properties?.[name], element?.values?.[name]].find(finite) ?? null;

/** How far a room's floor is above its storey's level (the IFC export places it the same way). */
export const roomLevel = (floor, room) => {
  const level = numberOf(room, 'room_elevation');
  return level === null ? 0 : level - (numberOf(floor, 'floor_elevation') ?? 0);
};

function openingsOf(wall, footprints) {
  return ['doors', 'windows'].flatMap((collection) =>
    (wall[collection] || []).flatMap((opening) => {
      const drawn = footprints.find((entry) => entry.id === opening.id);
      if (!drawn || !finite(opening.offset) || !(opening.width > 0)) return [];
      const kind = collection === 'doors' ? 'door' : 'window';
      const sill = finite(opening.sillHeight) ? opening.sillHeight : 0;
      return [
        {
          id: opening.id,
          wallId: wall.id,
          kind,
          name: buildingPlanShortLabel(kind, opening.values?.[`${kind}_label`]),
          points: drawn.points,
          polygon: drawn.polygon,
          width: opening.width,
          sill,
          head: finite(opening.height) ? sill + opening.height : null,
          swing:
            kind === 'door' ? buildingPlanDoorSwing(opening) : buildingPlanWindowSwing(opening),
        },
      ];
    })
  );
}

function beamsOf(wall) {
  return (wall.beams || []).flatMap((beam) => {
    const segment = (wall.segments || []).find((entry) => entry.id === beam.segmentId);
    if (!segment || !finite(beam.offset) || !(beam.length > 0)) return [];
    const frame = segmentFrame(segment.start, segment.end);
    const known = finite(beam.underside) && finite(beam.depth);
    const band = bandOf(beam);
    return [
      {
        id: beam.id,
        wallId: wall.id,
        band,
        name: band ? nameOf(beam) : buildingPlanShortLabel('beam', beam.values?.wall_beam_label),
        frame,
        from: beam.offset,
        to: beam.offset + beam.length,
        width: finite(beam.width) ? beam.width : null,
        thickness: buildingPlanSegmentThickness(wall, segment),
        bottom: known ? beam.underside : null,
        top: known ? beam.underside + beam.depth : null,
      },
    ];
  });
}

/** The parts of convex polygons outside others. */
export const without = (polygons, clips) =>
  clips.reduce((left, clip) => left.flatMap((piece) => subtractConvex(piece, clip)), polygons);

/** Wall material with no part of it twice: two caps in a room's inner corner can cover each other. */
function distinct(polygons) {
  const kept = [];
  for (const polygon of polygons) kept.push(...without([polygon], [...kept]));
  return kept;
}

/**
 * @param {object} floor the plan's
 * @returns {{ walls: object[], openings: object[] }}
 */
export function floorFacts(floor) {
  const { wallFootprints, physicalOpenings } = buildingPlanFootprints(floor, 1, {
    cutOpenings: false,
  });
  const rooms = new Map((floor.walls || []).map((wall) => [wall.id, new Set()]));
  for (const room of floor.rooms || [])
    for (const face of room.faces || []) rooms.get(face.wallId)?.add(room.id);
  // An edge with no wall row of its own (a cap) still stands in its room.
  for (const room of floor.rooms || [])
    for (const edge of room.edges || []) rooms.get(edge.profile?.wallId)?.add(room.id);
  const walls = (floor.walls || []).map((wall) => {
    const footprint = wallFootprints.find((entry) => entry.id === wall.id);
    return {
      id: wall.id,
      name: buildingPlanShortLabel('wall', wall.values?.wall_label || wall.autoLabel),
      height: numberOf(wall, 'wall_height'),
      roomIds: rooms.get(wall.id),
      polygons: distinct(footprint?.polygons || []),
      // Of unknown thickness: a sheet on its line.
      sheets: (footprint?.schematicSegments || []).map((entry) => entry.points),
      segments: (wall.segments || []).map(({ id, start, end }) => ({ id, start, end })),
      beams: beamsOf(wall),
    };
  });
  return {
    walls,
    openings: (floor.walls || []).flatMap((wall) => openingsOf(wall, physicalOpenings)),
  };
}

/** A beam wider than its wall stands out of it: its own body, else it is drawn in the wall's faces. */
export const standsOut = (beam) =>
  !beam.band && beam.thickness > 0 && beam.width !== null && beam.width > beam.thickness + 2 * NEAR;

export const beamBody = ({ frame, from, to, width }) => [
  at(frame, from, width / 2),
  at(frame, to, width / 2),
  at(frame, to, -width / 2),
  at(frame, from, -width / 2),
];
