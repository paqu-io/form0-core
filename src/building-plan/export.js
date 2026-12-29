import { expandBuildingPlanSchema } from '../schema/building-plan-expander.js';
import { buildFormRecordSnapshot } from '../utilities/structured-record.js';
import { beamOutline } from './beam-body.js';
import { exportWallJunctions } from './export-junctions.js';
import { buildingPlanFootprints } from './footprints.js';
import { polygonEdges } from './geometry.js';
import { buildingPlanRecordOwners, readBuildingPlanRecord } from './records.js';
import { buildingPlanFloorTitle } from './row-title.js';

/**
 * @typedef {Object} BuildingPlanExportOptions
 * @property {Object} schema Matching authored or expanded form schema.
 * @property {Object} record Canonical structured record containing form_values.
 * @property {string} [sectionKey] BuildingPlanSection key or data_name for schemas with several plans.
 * @property {string} [ownerId] Owning record ID when a repeatable has several populated plan instances.
 */

/**
 * Decode the full semantic plan and add metric wall footprints and contacts for export.
 * @param {BuildingPlanExportOptions} options
 */
export function exportBuildingPlan({ schema, record, sectionKey, ownerId }) {
  if (
    !record?.form_values ||
    typeof record.form_values !== 'object' ||
    Array.isArray(record.form_values)
  )
    throw new TypeError('BuildingPlan export requires a structured record with form_values.');

  const expanded = expandBuildingPlanSchema(schema);
  const metas = expanded.buildingPlanMeta;
  const meta =
    sectionKey == null
      ? metas.length === 1
        ? metas[0]
        : null
      : metas.find((entry) => entry.key === sectionKey || entry.dataName === sectionKey);
  if (!meta) throw new TypeError('Select one BuildingPlanSection using sectionKey.');

  const snapshot = buildFormRecordSnapshot(expanded.schema, record);
  const recordId = record.id ?? record.record_id ?? null;
  const populated = buildingPlanRecordOwners(meta, snapshot);
  if (ownerId == null && populated.length > 1)
    throw new TypeError('Select one populated BuildingPlan instance using ownerId.');
  const owner =
    ownerId == null
      ? (populated[0] ?? snapshot)
      : populated.find((entry) => (entry === snapshot ? recordId : entry.id) === ownerId);
  if (!owner) throw new TypeError('No populated BuildingPlan instance matches ownerId.');

  const plan = readBuildingPlanRecord({ meta, record: owner });
  for (const floor of plan.floors) {
    const { wallFootprints } = buildingPlanFootprints(floor, 1, { cutOpenings: false });
    const footprints = new Map(wallFootprints.map(({ id, polygons }) => [id, polygons]));
    for (const wall of floor.walls) wall.footprints = footprints.get(wall.id);
    for (const room of floor.rooms)
      for (const beam of room.beams) {
        const outline =
          beam.start && beam.end
            ? beamOutline(beam.start, beam.end, beam.width / 2, room.vertices)
            : [];
        beam.footprints = outline.length ? [outline] : [];
      }
    floor.wallJunctions = exportWallJunctions(floor.walls);
  }

  return {
    ...plan,
    source: {
      recordId,
      recordVersion: record.version ?? null,
      sectionKey: meta.key ?? meta.dataName,
      ownerId: owner === snapshot ? recordId : (owner.id ?? null),
    },
  };
}

/**
 * Produce the compact, metric geometry export with effective attributes and physical references.
 * @param {BuildingPlanExportOptions} options
 */
export function exportBuildingPlanGeometry(options) {
  const { unit, axes, source, floors } = exportBuildingPlan(options);
  return {
    format: 'building-plan-geometry',
    version: 1,
    unit,
    axes,
    source,
    floors: floors.map((floor) => ({
      id: floor.id,
      name: buildingPlanFloorTitle((key) => floor.values[key]),
      elevation: floor.values.floor_elevation ?? null,
      clearHeight: floor.values.floor_structural_clear_height ?? null,
      ...attributes(floor, 'floor_name', 'floor_elevation', 'floor_structural_clear_height'),
      rooms: floor.rooms.map(exportRoom),
      walls: floor.walls.map(exportWall),
      wallJunctions: floor.wallJunctions,
    })),
  };
}

const point = (position) => (position == null ? null : { x: position.x, y: position.y });
const choice = (value) => value?.other?.[0] ?? value?.choice?.[0];
const answer = (subject, name) =>
  (Object.hasOwn(subject.properties ?? {}, name)
    ? subject.properties[name]
    : subject.values?.[name]) ?? null;

function attributes(subject, ...promoted) {
  const entries = Object.entries({ ...subject.values, ...subject.properties }).filter(
    ([name, value]) =>
      value != null &&
      !promoted.includes(name) &&
      !(value.choice?.length === 0 && value.other?.length === 0)
  );
  return entries.length ? { attributes: Object.fromEntries(entries) } : {};
}

function exportRoom(room) {
  const name = choice(room.values.room_name);
  const edges = new Map(polygonEdges(room).map((edge, index) => [edge.id, index]));
  return {
    id: room.id,
    name: name?.label ?? name?.value ?? null,
    elevation: answer(room, 'room_elevation'),
    clearHeight: answer(room, 'room_structural_clear_height'),
    outline: room.vertices.map(point),
    faces: room.faces.map((face) => {
      const edgeIndices = face.freePath
        ? new Map(face.freeEdges.map((id, index) => [id, index]))
        : edges;
      return {
        id: face.id,
        wallId: face.wallId,
        sideId: face.sideId,
        ...(face.freePath ? { path: face.freePath.map(point) } : {}),
        spans: face.bindings.map((binding) => ({
          segmentId: binding.segmentId,
          edgeIndex: edgeIndices.get(binding.edgeId),
          wallInterval: binding.interval,
          edgeInterval: binding.roomInterval,
          direction: binding.direction,
        })),
      };
    }),
    columns: room.columns.map((column) => ({
      id: column.id,
      name: answer(column, 'column_label'),
      center: point(column.position),
      rotation: column.rotation ?? 0,
      width: column.width ?? null,
      depth: column.height ?? null,
      height: answer(column, 'column_height'),
      ...attributes(column, 'column_label', 'column_width', 'column_depth', 'column_height'),
    })),
    beams: room.beams.map((beam) => ({
      id: beam.id,
      name: answer(beam, 'beam_label'),
      start: point(beam.start),
      end: point(beam.end),
      footprints: beam.footprints,
      width: beam.width ?? null,
      depth: beam.height ?? null,
      underside: answer(beam, 'beam_underside'),
      ...attributes(beam, 'beam_label', 'beam_width', 'beam_depth', 'beam_underside'),
    })),
    objects: room.objects.map((object) => ({
      id: object.id,
      name: answer(object, 'object_name'),
      ...(object.position ? { position: point(object.position) } : {}),
      ...attributes(object, 'object_name'),
    })),
    ...attributes(room, 'room_name', 'room_elevation', 'room_structural_clear_height'),
  };
}

function exportWall(wall) {
  const [segment] = wall.segments;
  return {
    id: wall.id,
    name: wall.values.wall_label || wall.autoLabel || null,
    axis: { id: segment.id, start: point(segment.start), end: point(segment.end) },
    thickness: answer(wall, 'wall_thickness'),
    height: answer(wall, 'wall_height'),
    exposure: wall.exposure,
    footprints: wall.footprints,
    sides: wall.sides.map((side) => ({
      id: side.id,
      sign: side.sign,
      roomId: side.roomId,
      ...attributes(side),
    })),
    openings: [...wall.doors, ...wall.windows].map(exportOpening),
    beams: wall.beams.map(exportWallBeam),
    ...attributes(wall, 'wall_label', 'wall_thickness', 'wall_height'),
  };
}

function exportOpening(opening) {
  const { id, type, segmentId, offset, width, height, sillHeight } = opening;
  return {
    id,
    type,
    name: answer(opening, `${type}_label`),
    segmentId,
    offset: offset ?? null,
    width: width ?? null,
    height: height ?? null,
    sillHeight: sillHeight ?? null,
    ...attributes(
      opening,
      `${type}_label`,
      `${type}_offset`,
      `${type}_width`,
      `${type}_height`,
      'window_sill_height'
    ),
  };
}

function exportWallBeam(beam) {
  const { id, segmentId, offset, length, width, depth, underside } = beam;
  return {
    id,
    name: answer(beam, 'wall_beam_label'),
    kind: choice(beam.values.wall_beam_band)?.value ?? null,
    segmentId,
    offset: offset ?? null,
    length: length ?? null,
    width: width ?? null,
    depth: depth ?? null,
    underside: underside ?? null,
    ...attributes(
      beam,
      'wall_beam_label',
      'wall_beam_band',
      'wall_beam_offset',
      'wall_beam_length',
      'wall_beam_width',
      'wall_beam_depth',
      'wall_beam_underside'
    ),
  };
}
