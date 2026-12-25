/**
 * Columns on the canvas (unit 3 of the building plan UI round, 2026-11-20): placed and dragged
 * through core's column snapping (`interaction.snapColumn`): pulls to faces, corners, other
 * columns, jambs and lining up, else the 1 cm step on its sides, always inside its room (and its
 * walls, as far as core allows) and clear of other columns, doors and windows.
 */

/**
 * A column's centre as fractions of its room's box, not clamped: a column standing in a wall
 * (4a-1) has its centre outside the box.
 * @param {{ x: number, y: number }} centre
 * @param {{ x: number, y: number, width: number, height: number } | null} rect
 */
export function columnRatios(centre, rect) {
  if (!rect?.width || !rect?.height) return { u: 0, v: 0 };
  return { u: (centre.x - rect.x) / rect.width, v: (centre.y - rect.y) / rect.height };
}

/**
 * Where a column's centre goes for `centre` (the pointer plus where it was grabbed), through
 * core. Null when it fits nowhere near. Without core's column snapping (an older core),
 * `fallback(centre)` as before.
 * @param {object} plan the plan canvas
 * @param {{ x: number, y: number }} centre
 * @param {{ roomId: string, columnId?: string | null, width: number, height: number,
 *   from?: { x: number, y: number } | null, only?: 'x' | 'y' | null }} column sizes in metres;
 *   `from`: where a dragged column last was; `only` (Shift, SM2): the axis a move keeps to
 * @param {(centre: { x: number, y: number }) => object} fallback
 */
export function snapColumnCentre(plan, centre, column, fallback) {
  const interaction = plan.controller?.interaction;
  if (!interaction?.snapColumn) return fallback(centre);
  return interaction.snapColumn(centre, {
    roomId: column.roomId,
    columnId: column.columnId ?? null,
    width: column.width,
    height: column.height,
    from: column.from ?? null,
    zoom: plan.zoomLevel,
    bypass: Boolean(plan.lastPointerEvent?.altKey),
    only: column.only ?? null,
  });
}
