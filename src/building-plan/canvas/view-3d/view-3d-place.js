/**
 * What 3D in the plan's view shows and from where (`../view/view-3d.js`): core's view of what is
 * open, the part of the screen it is fitted to, its camera, and the camera that looks at the plan as
 * the plan is drawn, straight from above.
 */
import { buildingPlan3dCamera } from '../../view-3d/camera.js';

const { fit, FIELD_OF_VIEW } = buildingPlan3dCamera;
const HALF_HEIGHT = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
// As straight down as the camera goes.
const FROM_ABOVE = { turn: 0, tilt: 89.9 };
const NO_MARGIN = Object.freeze({ top: 0, bottom: 0 });

/**
 * `on`: it is what is looked at; `open`: its picture has taken the plan's place, also while it lies
 * flat again; `rises`: it starts from the plan. `camera`: where a finger moved it, null while it is
 * fitted; `moving`: `{ camera, box }` on the way of a move; `last`: those of the last picture.
 */
export const view3dState = (margin = NO_MARGIN) => ({
  on: false,
  open: false,
  rises: false,
  margin,
  camera: null,
  moving: null,
  last: null,
  motion: null,
  press: null,
  data: null,
  painted: null,
});

/** Core's 3D view of what is open, worked out once until something changes; null without one. */
export function data3d(view) {
  const { controller, in3d, focus, layers } = view;
  if (!view.rooms.length || typeof controller?.view3d !== 'function') return null;
  const roomId = controller.scope?.roomId || null;
  const element = focus && focus.collection !== 'rooms' ? focus : null;
  // A floor stands on those below, a room on its own, as on the web.
  const floorsBelow = roomId ? null : layers?.floorBelow !== false;
  const key = [roomId, element?.collection, element?.id, floorsBelow].join(' ');
  if (in3d.data?.key !== key)
    in3d.data = { key, view: controller.view3d({ roomId, element, floorsBelow }) };
  return in3d.data.view;
}

/** The part of the screen it is fitted to: what nothing of the frontend's covers. */
export function box3d(view) {
  const { width, height } = view.getOpenSize();
  const { top, bottom } = view.in3d.margin;
  return { width, top, height: Math.max(1, height - top - bottom) };
}

/** Where it stands when nothing moves. */
export function rest3d(view) {
  const box = box3d(view);
  const { bounds, start } = data3d(view);
  return { box, camera: view.in3d.camera || fit(bounds, box.width / box.height, start) };
}

/** Straight from above, the tops of the walls where the plan on the screen has its walls. */
export function flat3d(view) {
  const box = box3d(view);
  const { bounds, start } = data3d(view);
  const { x, y } = view.getCanvasPoint({ x: box.width / 2, y: box.top + box.height / 2 });
  const metre = view.gridSize;
  const { whole } = fit(bounds, box.width / box.height, start);
  const distance = box.height / (2 * HALF_HEIGHT * view.zoomLevel * metre);
  const target = [x / metre, bounds.max[1], y / metre];
  return { box, camera: { ...FROM_ABOVE, target, distance, whole } };
}

/** A share `e` of the way from one place to another. */
export function between3d(from, to, e) {
  const part = (a, b) => a + (b - a) * e;
  const [a, b] = [from.camera, to.camera];
  // The short way round.
  const turn = b.turn + (((((a.turn - b.turn + 180) % 360) + 360) % 360) - 180);
  return {
    box: {
      width: to.box.width,
      top: part(from.box.top, to.box.top),
      height: part(from.box.height, to.box.height),
    },
    camera: {
      target: a.target.map((value, axis) => part(value, b.target[axis])),
      turn: part(turn, b.turn),
      tilt: part(a.tilt, b.tilt),
      distance: a.distance * (b.distance / a.distance) ** e,
      whole: b.whole,
    },
  };
}
