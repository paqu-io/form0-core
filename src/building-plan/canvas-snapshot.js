import { openingSwingAlong } from './opening-swing.js';
import { beamOutline } from './beam-body.js';
import { buildingPlanFaceSegments, copyBuildingPlanData as copy } from './model.js';
import { distance, dot, polygonEdges, roomBounds } from './geometry.js';
import { faceExtent } from './face-extent.js';
import { buildingPlanFootprints, buildingPlanFaceAxes } from './footprints.js';
import {
  buildingPlanPlasterSurfaces,
  buildingPlanSidePlaster,
  hasPlaster,
} from './plaster-surfaces.js';
import { lazily } from './lazily.js';
import { buildingPlanRoomSides } from './room-sides.js';
import { buildingPlanColumnLengths } from './column-lengths.js';
import { buildingPlanRoomLinearLengths } from './linear-lengths.js';
import { freeWallBendCorners, freeWallCutPoints, newFreeWallWidth } from './free-wall-lines.js';
import { buildingPlanFloorTitle } from './row-title.js';
import { buildingPlanShortLabel } from './short-labels.js';
import { buildingPlanFloorsByLevel } from './floor-order.js';
import { buildingPlanFloorBelow } from './floor-below.js';
import { buildingPlanProblems, problemRowPaths, sayBuildingPlanProblems } from './plan-problems.js';
import { canvasWallBeams } from './canvas-wall-beams.js';

const COLORS = ['#dbeafe', '#dcfce7', '#fef3c7', '#fce7f3', '#ede9fe', '#cffafe'];
const label = (value, fallback) =>
  typeof value === 'string'
    ? value || fallback
    : value?.choice?.map((entry) => entry.label ?? entry.value).join(', ') ||
      value?.other?.map((entry) => entry.label ?? entry.value).join(', ') ||
      fallback;
const node = (meta, key) => meta.repeatablesByNodeKey[key];
const storage = (meta, key) =>
  node(meta, key).fields.find(
    (field) => field.binding?.role === 'storage' || field.binding?.storageRole === 'storage'
  ).dataName;
const subjectId = (meta, key, row) => JSON.parse(row.values[storage(meta, key)]).id;
/** Where each subject's row stands among `rows`, -1 for one without: every row read once. */
function rowPlaces(meta, key, rows) {
  const places = new Map();
  const name = rows.length ? storage(meta, key) : null;
  rows.forEach((row, index) => {
    const { id } = JSON.parse(row.values[name]);
    if (!places.has(id)) places.set(id, index);
  });
  return (id) => places.get(id) ?? -1;
}
const key = (meta, name) => node(meta, name).preferredKey;

/** A portable, read-only rendering projection. Row paths retain the host's normal nesting. */
/**
 * A row's plaster (step 2, 2b), for the selected wall's name: its own side's and, where the face
 * across is this row's too (an outside face, a free wall's other side), that one's. Metres.
 */
function facePlaster(physical, face) {
  const own = (physical.sides || []).find((side) => side.id === face.sideId);
  const other = (physical.sides || []).find((side) => side !== own);
  const across = Boolean(other) && (other.roomId == null || other.roomId === own?.roomId);
  return {
    inside: buildingPlanSidePlaster(own),
    outside: across ? buildingPlanSidePlaster(other) : null,
    outsideFace: across,
  };
}

export function buildingPlanCanvasSnapshot({
  meta,
  record,
  plan,
  gridSize = 20,
  activeFloorIndex = 0,
  freeWallBends = false,
  floorBelow,
  speech,
}) {
  const output = {
    floors: [],
    activeFloorIndex,
    rooms: [],
    walls: [],
    columns: [],
    beams: [],
    doors: [],
    windows: [],
    wallBeams: [],
    wallFootprints: [],
    physicalOpenings: [],
    editingCuts: [],
    corners: [],
    problems: [],
  };
  const pixels = (point) => ({ x: point.x * gridSize, y: point.y * gridSize });
  const floorRows = record.repeatable?.[key(meta, 'floors')] || [];
  const floorPlace = rowPlaces(meta, 'floors', floorRows);
  // Where each floor stands in level order (its tab's place); the floors keep their own order.
  const levels = buildingPlanFloorsByLevel(plan.floors, (floor, name) => floor.values?.[name]);
  for (const [floorIndex, floor] of plan.floors.entries()) {
    const index = floorPlace(floor.id);
    const floorRow = floorRows[index];
    const floorPath = [{ key: key(meta, 'floors'), index }];
    output.floors.push({
      id: floor.id,
      rowId: floorRow.id,
      index,
      label: buildingPlanFloorTitle((name) => floor.values[name]) || `F#${index + 1}`,
      order: levels.indexOf(floor),
      path: floorPath,
    });
    if (floorIndex !== activeFloorIndex) continue;
    Object.assign(output, buildingPlanFootprints(floor, gridSize));
    // Every visible wall face with its plaster (step 2, 2b): display only, previews included.
    // Worked out when read, as a drawing needs them only where a wall is plastered.
    const { wallFootprints: footprints, physicalOpenings: openings } = output;
    output.plastered = hasPlaster(floor);
    lazily(output, 'plasterSurfaces', () =>
      buildingPlanPlasterSurfaces(floor, { footprints, openings, gridSize })
    );
    const roomRows = floorRow.repeatable[key(meta, 'rooms')] || [];
    const roomPlace = rowPlaces(meta, 'rooms', roomRows);
    for (const room of floor.rooms) {
      const cuts = new Set();
      const onCentreline = freeWallCutPoints(floor, room);
      for (const point of [
        ...room.vertices,
        ...room.faces.flatMap((face) => face.freePath || []),
      ]) {
        const marker = point.editingCutId || point.physicalBoundaryId;
        const edges = polygonEdges(room).filter(
          (edge) => edge.start.id === point.id || edge.end.id === point.id
        );
        const automatic =
          !point.editingCutId &&
          edges.length === 2 &&
          dot(edges[0].tangent, edges[1].tangent) > 1 - 1e-6 &&
          edges.every((edge) =>
            room.faces.some((face) => face.bindings.some((binding) => binding.edgeId === edge.id))
          );
        const token = `${marker}:${point.x}:${point.y}`;
        if (!marker || (!point.editingCutId && !automatic) || cuts.has(token)) continue;
        cuts.add(token);
        output.editingCuts.push({
          id: marker,
          automatic,
          roomId: room.id,
          point: pixels(onCentreline.get(point.id) || point),
        });
      }
      const roomIndex = roomPlace(room.id);
      const roomRow = roomRows[roomIndex];
      const roomPath = [...floorPath, { key: key(meta, 'rooms'), index: roomIndex }];
      output.corners.push(
        ...room.vertices
          .filter((point) => {
            if (point.editingCutId) return true;
            const edges = polygonEdges(room).filter(
              (edge) => edge.start.id === point.id || edge.end.id === point.id
            );
            const derived = edges.some(
              (edge) => room.edges.find((stored) => stored.id === edge.id)?.profile
            );
            return (
              !derived || edges.length !== 2 || dot(edges[0].tangent, edges[1].tangent) < 1 - 1e-6
            );
          })
          .map((point) => ({
            id: point.id,
            roomId: room.id,
            point: pixels(point),
          }))
      );
      // A free wall's split point bends it when dragged (4a-4, derived engine only).
      if (freeWallBends)
        output.corners.push(
          ...freeWallBendCorners(floor, room).map(({ point, cutId, faceIds, id }) => ({
            id,
            roomId: room.id,
            point: pixels(point),
            freeWall: { cutId, faceIds },
          }))
        );
      const bounds = roomBounds(room);
      const sides = buildingPlanRoomSides(floor, room, gridSize);
      output.rooms.push({
        id: room.id,
        rowId: roomRow.id,
        index: roomIndex,
        floorIndex,
        path: roomPath,
        vertices: room.vertices.map(pixels),
        rect: {
          x: bounds.x * gridSize,
          y: bounds.y * gridSize,
          width: bounds.width * gridSize,
          height: bounds.height * gridSize,
        },
        color: COLORS[roomIndex % COLORS.length],
        // Its full name; nothing when emptied (3b, 2026-12-11).
        displayLabel: label(room.values.room_name, ''),
        // A new free wall's thickness here (metres), for snapping it while it is drawn (4a-3b).
        freeWallWidth: newFreeWallWidth(floor, room.id, meta.properties),
        // Its sides corner to corner, with their rows and openings, for its lengths (step 2, 2c).
        sides,
      });
      const faceRows = roomRow.repeatable[key(meta, 'walls')] || [];
      const facePlace = rowPlaces(meta, 'walls', faceRows);
      // Its free walls' and beams' lengths, with their ends, for typing (step 4, 4d-2).
      const linear = buildingPlanRoomLinearLengths(floor, room, sides, gridSize);
      for (const face of room.faces) {
        const faceIndex = facePlace(face.id);
        const faceRow = faceRows[faceIndex];
        const wallPath = [...roomPath, { key: key(meta, 'walls'), index: faceIndex }];
        const physical = floor.walls.find((wall) => wall.id === face.wallId);

        const portions = buildingPlanFaceSegments(floor, room, face).map((part) =>
          part.direction > 0 ? part : { ...part, start: part.end, end: part.start }
        );
        // A jog is a connected polyline. Preserve the binding index for hosted openings.
        const points = portions.flatMap((part, i) =>
          i ? [pixels(part.end)] : [pixels(part.start), pixels(part.end)]
        );
        const axisPoints = buildingPlanFaceAxes(physical, portions, pixels);
        // The face up to the room's corner, over the caps next to it (drawn when selected).
        const extent = faceExtent(
          room,
          face,
          portions.flatMap((part, i) => (i ? [part.end] : [part.start, part.end]))
        );
        const wall = {
          id: face.id,
          physicalWallId: physical.id,
          isBoundary: !face.freePath,
          isCutPortion: Boolean(face.freePath?.some((point) => point.editingCutId)),
          editingGroupId: face.lineage?.editingOriginFaceId || null,
          isEditingReturn: Boolean(face.lineage?.editingReturn),
          rowId: faceRow.id,
          roomId: room.id,
          floorIndex,
          index: faceIndex,
          path: wallPath,
          // A free wall is given by its centreline (4a-3); `sidePoints` is its row's face.
          ...(face.freePath
            ? { points: axisPoints, sidePoints: points, lengths: linear.get(face.id) || [] }
            : { points }),
          ...(extent ? { extentPoints: extent.map(pixels) } : {}),
          axisPoints,
          bindings: copy(face.bindings),
          doors: [],
          windows: [],
          wallBeams: [],
          label: physical.values.wall_label || '',
          displayLabel: buildingPlanShortLabel(
            'wall',
            physical.values.wall_label || physical.autoLabel
          ),
          thickness: physical.properties.wall_thickness,
          height: physical.properties.wall_height,
          plaster: facePlaster(physical, face),
          provenance: copy(physical.provenance),
        };
        output.walls.push(wall);
        for (const collection of ['doors', 'windows']) {
          const projectionName = collection === 'doors' ? 'face_doors' : 'face_windows';
          const projected = faceRow.repeatable?.[key(meta, projectionName)] || [];
          const projectedPlace = rowPlaces(meta, projectionName, projected);
          for (const opening of physical[collection]) {
            const bindingIndex = face.bindings.findIndex(
              (binding) =>
                binding.segmentId === opening.segmentId &&
                opening.offset >= binding.interval[0] - 1e-6 &&
                opening.offset + opening.width <= binding.interval[1] + 1e-6
            );
            if (bindingIndex < 0) continue;
            const binding = face.bindings[bindingIndex];
            const span = binding.interval[1] - binding.interval[0];
            const start =
              binding.direction > 0
                ? opening.offset - binding.interval[0]
                : binding.interval[1] - opening.offset - opening.width;
            const projectedIndex = projectedPlace(opening.id);
            const entry = {
              id: `${face.id}:${opening.id}`,
              subjectId: opening.id,
              wallId: face.id,
              physicalWallId: physical.id,
              roomId: room.id,
              floorIndex,
              index: projectedIndex,
              path: [...wallPath, { key: key(meta, projectionName), index: projectedIndex }],
              segmentIndex: bindingIndex,
              startRatio: start / span,
              endRatio: (start + opening.width) / span,
              width: opening.width,
              height: opening.height,
              distanceFromFloor: opening.sillHeight,
              wallReference: physical.id,
              physical: output.physicalOpenings.find((item) => item.id === opening.id),
              label: opening.values[collection === 'doors' ? 'door_label' : 'window_label'] || '',
              // Its own short name (3b, 2026-12-11; before, its place on this face: D#1, W#1).
              displayLabel: buildingPlanShortLabel(
                collection === 'doors' ? 'door' : 'window',
                opening.values[collection === 'doors' ? 'door_label' : 'window_label']
              ),
              // Its swing as drawn along this room's side (door swing and windows, 2026-12-17).
              swing: openingSwingAlong(
                opening,
                binding.direction,
                collection === 'doors' ? 'door' : 'window'
              ),
            };
            output[collection].push(entry);
            wall[collection].push(entry.id);
          }
        }
        // Its wall's beams and bands (D1a).
        if (meta.repeatablesByNodeKey.face_beams)
          for (const entry of canvasWallBeams({
            physical,
            face,
            copies: faceRow.repeatable?.[key(meta, 'face_beams')] || [],
            idOf: (row) => subjectId(meta, 'face_beams', row),
            wallPath,
            copiesKey: key(meta, 'face_beams'),
            pixels,
            at: { roomId: room.id, floorIndex },
          })) {
            output.wallBeams.push(entry);
            wall.wallBeams.push(entry.id);
          }
      }
      for (const collection of ['columns', 'beams']) {
        const place = rowPlaces(
          meta,
          collection,
          roomRow.repeatable?.[key(meta, collection)] || []
        );
        for (const item of room[collection]) {
          if (
            item.width == null ||
            item.height == null ||
            (collection === 'columns' ? !item.position : !item.start || !item.end)
          )
            continue;
          const index = place(item.id);
          const prefix = collection === 'columns' ? 'column' : 'beam';
          const values = item.values || {};
          output[collection].push({
            ...copy(item),
            id: item.id,
            roomId: room.id,
            floorIndex,
            index,
            path: [...roomPath, { key: key(meta, collection), index }],
            width: item.width ?? values[`${prefix}_width`] ?? 0.3,
            height: item.height ?? values[`${prefix}_depth`] ?? 0.3,
            vertical: values.column_height ?? 3,
            // The canvases' fractions of the room's box (the record keeps metres, unit 5).
            centerU: item.position ? (item.position.x - bounds.x) / bounds.width : 0.5,
            centerV: item.position ? (item.position.y - bounds.y) / bounds.height : 0.5,
            startU: item.start ? (item.start.x - bounds.x) / bounds.width : 0.25,
            startV: item.start ? (item.start.y - bounds.y) / bounds.height : 0.5,
            endU: item.end ? (item.end.x - bounds.x) / bounds.width : 0.75,
            endV: item.end ? (item.end.y - bounds.y) / bounds.height : 0.5,
            length: item.start && item.end ? distance(item.start, item.end) : values.beam_length,
            // A beam's outline, its ends cut along the faces they stop on (3a-3, B6).
            ...(collection === 'beams'
              ? {
                  outline: beamOutline(item.start, item.end, item.width / 2, room.vertices).map(
                    pixels
                  ),
                }
              : {}),
            ...(collection === 'beams' ? { lengths: linear.get(item.id) || [] } : {}),
            // A column's clearances and sizes, with their ends, for typing (step 4, 4d-1).
            ...(collection === 'columns' && !item.rotation
              ? {
                  lengths: buildingPlanColumnLengths(
                    sides,
                    {
                      id: item.id,
                      rect: {
                        x: (item.position.x - item.width / 2) * gridSize,
                        y: (item.position.y - item.height / 2) * gridSize,
                        width: item.width * gridSize,
                        height: item.height * gridSize,
                      },
                    },
                    { minLength: 0.005 * gridSize }
                  ),
                }
              : {}),
            label: values[`${prefix}_label`] || '',
            displayLabel: buildingPlanShortLabel(
              collection === 'columns' ? 'column' : 'beam',
              values[`${prefix}_label`]
            ),
          });
        }
      }
    }
    // Problems to fix before saving (bands unit 4a), with the rows that show them.
    // In the canvas's language and units (`speech`, refusals unit).
    output.problems = problemRowPaths(
      sayBuildingPlanProblems(buildingPlanProblems(floor), speech),
      {
        meta,
        record,
        floor,
      }
    );
  }
  // The floor below, drawn under this one (F2); a preview passes the one it has (an edit of this
  // floor doesn't change it).
  output.floorBelow =
    floorBelow !== undefined
      ? floorBelow
      : buildingPlanFloorBelow(plan.floors, plan.floors[activeFloorIndex], gridSize);
  if (output.floorBelow && floorBelow === undefined)
    output.floorBelow.label = output.floors.find(
      (entry) => entry.id === output.floorBelow.id
    )?.label;
  return output;
}
