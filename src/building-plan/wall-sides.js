import { copyEventData as copy } from '../utilities/event-data.js';
import { areJsonValuesEqual } from '../utilities/value-equality.js';

export function createWallSides(createId) {
  return [-1, 1].map((sign) => ({
    id: createId(),
    sign,
    roomId: null,
    values: {},
    overrides: {},
    properties: {},
    provenance: {},
    repeatable: {},
  }));
}

export function wallSide(floor, face, outside = false) {
  const wall = floor.walls.find((entry) => entry.id === face.wallId);
  if (outside) {
    const current = wallSide(floor, face);
    return wall?.sides?.find(
      (side) => side.id !== current?.id && (!side.roomId || side.roomId === current?.roomId)
    );
  }
  return (
    wall?.sides?.find((side) => side.id === face.sideId) ||
    wall?.sides?.find((side) => side.sign === face.bindings?.[0]?.side)
  );
}

/** Merge the same physical surfaces, preserving the reference wall's side identities. */
export function mergeWallSides(reference, other, direction) {
  if (!reference.sides || !other.sides) return new Map();
  const remapped = new Map();
  for (const source of other.sides) {
    const target = reference.sides.find((side) => side.sign === source.sign * direction);
    if (!target) continue;
    for (const [property, value] of Object.entries(source.overrides || {})) {
      if (
        Object.hasOwn(target.overrides, property) &&
        !areJsonValuesEqual(target.overrides[property], value)
      ) {
        const error = new Error(
          'This side of the wall has different answers. Make them the same first.'
        );
        error.issues = [{ code: 'conflicting_surface_answers', message: error.message, property }];
        throw error;
      }
      target.overrides[property] = copy(value);
    }
    for (const key of ['values', 'providerOverrides']) {
      for (const [property, value] of Object.entries(source[key] || {})) {
        target[key] ||= {};
        if (
          Object.hasOwn(target[key], property) &&
          !areJsonValuesEqual(target[key][property], value)
        ) {
          const error = new Error(
            'This side of the wall has different answers. Make them the same first.'
          );
          error.issues = [
            { code: 'conflicting_surface_answers', message: error.message, property },
          ];
          throw error;
        }
        target[key][property] = copy(value);
      }
    }
    for (const [key, rows] of Object.entries(source.repeatable || {})) {
      if (
        target.repeatable[key]?.length &&
        rows.length &&
        !areJsonValuesEqual(target.repeatable[key], rows)
      ) {
        const error = new Error(
          'This side of the wall has entries of its own. Remove them or make them the same, then join it.'
        );
        error.issues = [{ code: 'conflicting_surface_records', message: error.message }];
        throw error;
      }
      if (rows.length) target.repeatable[key] = copy(rows);
    }
    target.roomId ||= source.roomId;
    remapped.set(source.id, target.id);
  }
  return remapped;
}
