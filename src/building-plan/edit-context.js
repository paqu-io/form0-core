import { findFace } from './model.js';

/** Resolve selection once, before temporary physical divisions can replace its owner. */
export function buildingPlanEditContext(snapshot, operation, editingPolicy) {
  const context = {
    ...operation,
    thicknessAnchor: operation.thicknessAnchor ?? editingPolicy.thicknessAnchor,
  };
  const floor = snapshot.floors.find((entry) => entry.id === operation.floorId);
  if (floor && operation.faceId) context.activeRoomId ??= findFace(floor, operation.faceId).room.id;
  context.activeRoomId ??= operation.roomId;
  if (operation.type === 'batch' && Array.isArray(operation.operations)) {
    context.operations = operation.operations.map((entry) =>
      buildingPlanEditContext(snapshot, entry, editingPolicy)
    );
    context.activeRoomsByWall = { ...operation.activeRoomsByWall };
    for (const entry of context.operations) {
      const owner = snapshot.floors.find((floor) => floor.id === entry.floorId);
      if (owner && entry.faceId)
        context.activeRoomsByWall[findFace(owner, entry.faceId).wall.id] = entry.activeRoomId;
    }
    const rooms = new Set(context.operations.map((entry) => entry.activeRoomId).filter(Boolean));
    if (rooms.size === 1) context.activeRoomId ??= [...rooms][0];
  }
  return context;
}
