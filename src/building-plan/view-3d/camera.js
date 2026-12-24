/**
 * The 3D view's camera as plain numbers (2026-12-24): what it looks at, how far it is turned and
 * tilted, how far away it stands. No renderer and no DOM: a mouse on the web and two fingers on a
 * phone drive the same functions, each giving a new camera. Pixels are the view's own.
 *
 * @typedef {{ target: number[], turn: number, tilt: number, distance: number, whole: number }}
 *   Camera degrees and metres; `whole`: the distance that fits everything, 100 %
 */

const RAD = Math.PI / 180;
/** Degrees, bottom to top. */
export const FIELD_OF_VIEW = 35;
/** Never from below the floor, and never quite straight down, where up would be lost. */
const TILT = { min: 8, max: 89.9 };
const ZOOM = { min: 0.5, max: 8, step: 1.25 };
/** Seen from the plan's bottom, so left stays left; turned a little, so two walls show. */
const START = { turn: 28, tilt: 48 };
/** The part of the view the plan fills when it fits. */
const FILLS = 0.9;

const move = (point, direction, by) => point.map((value, axis) => value + direction[axis] * by);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (value, { min, max }) => Math.min(max, Math.max(min, value));
const HALF_HEIGHT = Math.tan((FIELD_OF_VIEW / 2) * RAD);

/** The camera's right, its up, and the direction back to its eye. */
function axes({ turn, tilt }) {
  const [t, s] = [turn * RAD, tilt * RAD];
  return {
    right: [Math.cos(t), 0, -Math.sin(t)],
    up: [-Math.sin(t) * Math.sin(s), Math.cos(s), -Math.cos(t) * Math.sin(s)],
    back: [Math.sin(t) * Math.cos(s), Math.sin(s), Math.cos(t) * Math.cos(s)],
  };
}

const eye = (camera) => move(camera.target, axes(camera).back, camera.distance);

/** Where an eye stands for what it sees to be in the middle: near corners look further out. */
function middleSeen(points, key, eyeDepth) {
  let [low, high] = [
    Math.min(...points.map((p) => p[key])),
    Math.max(...points.map((p) => p[key])),
  ];
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2;
    const places = points.map((p) => (p[key] - middle) / (eyeDepth - p.depth));
    if (Math.max(...places) + Math.min(...places) > 0) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/**
 * Everything in view: how an entry opens, and what "Fit view" returns to.
 * @param {{ min: number[], max: number[] }} bounds the view's
 * @param {number} aspect the canvas's width over its height
 * @param {{ turn?: number, tilt?: number }} [from] another angle
 * @returns {Camera}
 */
function fit(bounds, aspect, { turn = START.turn, tilt = START.tilt } = {}) {
  const { right, up, back } = axes({ turn, tilt });
  const high = HALF_HEIGHT * FILLS;
  const wide = high * aspect;
  const points = [0, 1, 2, 3, 4, 5, 6, 7].map((corner) => {
    const point = [0, 1, 2].map((axis) => ((corner >> axis) & 1 ? bounds.max : bounds.min)[axis]);
    return { x: dot(point, right), y: dot(point, up), depth: dot(point, back) };
  });
  // The nearest an eye can stand with every corner inside the view's sides, along each direction.
  const nearest = (key, slope) =>
    (Math.max(...points.map((p) => p[key] + slope * p.depth)) +
      Math.max(...points.map((p) => slope * p.depth - p[key]))) /
    (2 * slope);
  const eyeDepth = Math.max(nearest('x', wide), nearest('y', high));
  const [x, y] = ['x', 'y'].map((key) => middleSeen(points, key, eyeDepth));
  const depth = dot(
    bounds.min.map((value, axis) => (value + bounds.max[axis]) / 2),
    back
  );
  const target = move(move(move([0, 0, 0], right, x), up, y), back, depth);
  const distance = eyeDepth - depth;
  return { target, turn, tilt, distance, whole: distance };
}

/** 1 when everything fits. */
const zoomOf = (camera) => camera.whole / camera.distance;

/** Turned and tilted by a drag: half a turn over the view's height. */
const turned = (camera, dx, dy, height) => ({
  ...camera,
  turn: camera.turn - (dx / height) * 180,
  tilt: clamp(camera.tilt + (dy / height) * 180, TILT),
});

/** Moved sideways, so what is under the pointer follows it. */
function panned(camera, dx, dy, height) {
  const { right, up } = axes(camera);
  const metres = (2 * camera.distance * HALF_HEIGHT) / height;
  return { ...camera, target: move(move(camera.target, right, -dx * metres), up, dy * metres) };
}

/** Closer or further by a factor, towards a point of the view (pixels from its centre). */
function zoomed(camera, factor, height, x = 0, y = 0) {
  const now = zoomOf(camera);
  const next = clamp(now * factor, ZOOM);
  const kept = 1 - now / next;
  return { ...panned(camera, -x * kept, -y * kept, height), distance: camera.whole / next };
}

/**
 * Where a point of the view shows, in pixels from its top left; null behind the camera. Names are
 * drawn over the view with it, as ordinary text.
 */
function projected(camera, point, width, height) {
  const { right, up, back } = axes(camera);
  const offset = point.map((value, axis) => value - camera.target[axis]);
  const depth = camera.distance - dot(offset, back);
  if (depth <= 0) return null;
  const scale = height / 2 / HALF_HEIGHT / depth;
  return {
    x: width / 2 + dot(offset, right) * scale,
    y: height / 2 - dot(offset, up) * scale,
  };
}

/** The nearest and furthest a renderer needs to draw. */
function depths(camera, bounds) {
  const size = Math.hypot(...bounds.max.map((value, axis) => value - bounds.min[axis]));
  const away = Math.hypot(
    ...camera.target.map((value, axis) => value - (bounds.min[axis] + bounds.max[axis]) / 2)
  );
  const far = camera.distance + away + size;
  return { near: Math.max(0.05, far / 2000), far };
}

/** The camera's functions, for hosts: they keep the renderer and the gestures. */
export const buildingPlan3dCamera = Object.freeze({
  FIELD_OF_VIEW,
  START: Object.freeze(START),
  ZOOM: Object.freeze(ZOOM),
  axes,
  eye,
  fit,
  zoomOf,
  turned,
  panned,
  zoomed,
  projected,
  depths,
});
