/**
 * Edge auto-pan timing for a drag near the canvas's edge (moved out of `interaction.js`,
 * 2026-12-01, unchanged): within 24 px of an edge the view pans, up to 180 px a second the
 * closer the pointer gets, after the pointer has stayed there 140 ms.
 */

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * @param {() => { edgeAutoPan?: boolean }} settings the editing policy, read on each call
 * @returns {{ pan: (point: { x: number, y: number }, bounds: { width: number, height: number },
 *   now: number) => { x: number, y: number }, reset: () => void }}
 */
export function createEdgePan(settings) {
  let edgeSince = null;
  let lastFrame = null;
  const reset = () => {
    edgeSince = null;
    lastFrame = null;
  };
  function pan(point, bounds, now) {
    if (!settings().edgeAutoPan || !bounds?.width || !bounds?.height) {
      reset();
      return { x: 0, y: 0 };
    }
    const speed = (coordinate, extent) =>
      coordinate < 24
        ? clamp((24 - coordinate) / 24, 0, 1) * 180
        : coordinate > extent - 24
          ? -clamp((coordinate - extent + 24) / 24, 0, 1) * 180
          : 0;
    const velocity = { x: speed(point.x, bounds.width), y: speed(point.y, bounds.height) };
    if (!velocity.x && !velocity.y) {
      reset();
      return { x: 0, y: 0 };
    }
    edgeSince ??= now;
    const elapsed = lastFrame == null ? 0 : clamp(now - lastFrame, 0, 32);
    lastFrame = now;
    if (now - edgeSince < 140) return { x: 0, y: 0 };
    return { x: (velocity.x * elapsed) / 1000, y: (velocity.y * elapsed) / 1000 };
  }
  return { pan, reset };
}
