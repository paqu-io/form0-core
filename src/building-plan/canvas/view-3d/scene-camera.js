import { buildingPlan3dCamera } from '../../view-3d/camera.js';

const { axes, eye, depths, FIELD_OF_VIEW } = buildingPlan3dCamera;

/** Where the picture stands on the screen: all of it. */
export const WHOLE = Object.freeze({ top: 0, share: 1 });

/**
 * The camera as a renderer's matrix, column by column: core's axes, eye, field of view and depths.
 * @param {object} camera
 * @param {{ min: number[], max: number[] }} bounds the view's
 * @param {number} aspect the screen's width over its height
 * @param {{ top: number, share: number }} [frame] the part of the screen's height the picture is
 *   fitted to: where it starts, and how much of it that is. What goes past it is drawn too.
 * @returns {Float32Array}
 */
export function cameraMatrix(camera, bounds, aspect, { top, share } = WHOLE) {
  const { right, up, back } = axes(camera);
  const at = eye(camera);
  const { near, far } = depths(camera, bounds);
  const focal = share / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
  const row = (axis, scale) => [
    ...axis.map((value) => value * scale),
    -scale * (axis[0] * at[0] + axis[1] * at[1] + axis[2] * at[2]),
  ];
  const away = row(back, -1);
  const x = row(right, focal / aspect);
  const middle = 1 - (2 * top + share);
  const y = row(up, focal).map((value, column) => value + middle * away[column]);
  const z = row(back, (far + near) / (near - far));
  z[3] += (2 * far * near) / (near - far);
  return new Float32Array([0, 1, 2, 3].flatMap((column) => [x, y, z, away].map((r) => r[column])));
}
