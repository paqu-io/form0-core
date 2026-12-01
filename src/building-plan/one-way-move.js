/**
 * A move kept to one axis (Shift, SM1 to SM3, 2026-12-01): `only` names the axis it moves on; the
 * other keeps each point's coordinate from where it was at the press.
 */
export const heldAxis = (only) => ({ x: 'y', y: 'x' })[only] || null;
export const holdPoints = (points, originalPoints, only) => {
  const held = heldAxis(only);
  if (!held || originalPoints.length !== points.length) return points;
  return points.map((point, index) => ({ ...point, [held]: originalPoints[index][held] }));
};
/** A column's centre coordinate on the axis a one-way move holds, from the scene at the press. */
export function heldColumnCentre(view, columnId, only) {
  const held = heldAxis(only);
  const column = held && (view.columns || []).find((entry) => entry.id === columnId);
  const rect = column && (view.rooms || []).find((room) => room.id === column.roomId)?.rect;
  if (!rect) return {};
  const [start, size, ratio] =
    held === 'x' ? [rect.x, rect.width, column.centerU] : [rect.y, rect.height, column.centerV];
  return { [held]: start + (ratio ?? 0.5) * size };
}
