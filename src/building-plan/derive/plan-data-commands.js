import { createBuildingPlanFloor, findBuildingPlanFloor } from '../model.js';
import { usesDerivedPath } from './derived-edit.js';

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [{ code, message }] });
};

/**
 * Operations that change no existing floor's geometry, run as plain data edits (the switch, S1):
 * a floor created or removed, and an empty batch (an entry previewing its unchanged row).
 */
export const isPlanDataOperation = (operation) =>
  ['create_floor', 'remove_floor'].includes(operation?.type) ||
  (operation?.type === 'batch' &&
    Array.isArray(operation.operations) &&
    operation.operations.length === 0);

/**
 * Which path an operation runs on: `plan` (a plain data edit, above) or `derived` (the derived
 * core: geometry commands, data operations and batches of them). Anything else refuses: a batch
 * mixing data and geometry operations, or an operation no command runs (the four engine-only
 * operations retired at the switch, I2, among them).
 */
export function buildingPlanOperationPath(operation) {
  if (isPlanDataOperation(operation)) return 'plan';
  if (usesDerivedPath(operation)) return 'derived';
  if (operation?.type === 'batch') refuse('invalid_batch', 'A batch holds data operations only.');
  refuse('unknown_operation', `Unsupported building-plan operation: ${operation?.type}`);
}

/** Apply a plain data edit (`isPlanDataOperation`) to a candidate snapshot. */
export function applyPlanDataOperation(snapshot, operation, { createId }) {
  if (operation.type === 'create_floor') {
    const floor = createBuildingPlanFloor({ ...operation, id: operation.id || createId() });
    snapshot.floors.push(floor);
    return { created: { type: 'floor', id: floor.id } };
  }
  if (operation.type === 'remove_floor') {
    const floor = findBuildingPlanFloor(snapshot, operation.floorId);
    snapshot.floors = snapshot.floors.filter((entry) => entry.id !== floor.id);
    return {};
  }
  return { createdSubjects: [] };
}
