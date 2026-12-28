/**
 * The moves of 3D in the plan's view: the plan tilts up into it and lies flat again, it glides to
 * another place on the screen or back to the fit, and a flick goes on turning it a little. At once,
 * and no turning on, where the screen asks for less motion.
 */
import { buildingPlan3dCamera } from '../../view-3d/camera.js';
import { restingView, stopViewMotion, VIEW_MOTION_MS } from '../view-motion.js';
import { between3d, flat3d, rest3d } from './view-3d-place.js';

const TILT_MS = 480;
// The first picture is on the screen this many frames after it is drawn.
const FRAMES_TO_SHOW = 2;
// A flick: its least speed, in screen pixels a millisecond, how it slows down and where it ends.
const FLICK = { speed: 0.25, slows: 260, ends: 0.02 };

const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;

/** `step` gets the milliseconds since the start, a frame at a time, and answers true at its end. */
function run(view, step, { done = () => {}, waits = false } = {}) {
  const motion = { frame: null, start: null, done, waits };
  const tick = (time) => {
    motion.start ??= time;
    if (step(time - motion.start)) finish(view);
    else motion.frame = view.nextFrame(tick);
    view.render();
  };
  view.in3d.motion = motion;
  motion.frame = view.nextFrame(tick);
}

function drop(view) {
  const { in3d } = view;
  if (in3d.motion) view.cancelFrame(in3d.motion.frame);
  Object.assign(in3d, { motion: null, moving: null });
}

function finish(view) {
  const { motion } = view.in3d;
  drop(view);
  motion.done();
}

/** Ends the move that runs: it is where it was going. The first picture is still waited for. */
export function settle3d(view) {
  const { motion } = view.in3d;
  if (motion && !motion.waits) finish(view);
}

/** Closed: neither a move nor the first picture is waited for. */
export function forget3d(view) {
  settle3d(view);
  drop(view);
}

/** Stops the move that runs where it is, for a finger to go on from there. */
export function stop3d(view) {
  const { in3d } = view;
  if (!in3d.motion) return;
  const camera = in3d.moving?.camera || in3d.camera;
  settle3d(view);
  in3d.camera = camera;
}

/** From where it was drawn last to `to()`. */
function glide(view, to, { ms = VIEW_MOTION_MS, ease = easeOut, done } = {}) {
  const { in3d } = view;
  const from = in3d.last;
  if (!from || view.lessMotion()) {
    done?.();
    return view.render();
  }
  in3d.moving = from;
  const step = (time) => {
    const share = Math.min(1, Math.max(0, time / ms));
    in3d.moving = between3d(from, to(), ease(share));
    return share === 1;
  };
  run(view, step, { done });
}

/** `change` moves it to another place on the screen, or back to the fit. */
export function glide3d(view, change) {
  settle3d(view);
  change();
  if (view.in3d.open) glide(view, () => rest3d(view));
  else view.render();
}

/** The plan's own move is over: its picture isn't seen, or is about to be left. */
export function settlePlan(view) {
  if (!view.viewMotion) return;
  const { zoom, pan } = restingView(view);
  stopViewMotion(view);
  Object.assign(view, { zoomLevel: zoom, panOffset: { ...pan } });
}

/**
 * Its picture takes the plan's place: drawn under the plan first, then in sight, tilting up from
 * where the plan lies.
 */
export function open3d(view) {
  const { in3d } = view;
  if (in3d.open) {
    // It was on its way back to the plan.
    if (in3d.motion?.closes) {
      drop(view);
      glide(view, () => rest3d(view));
    }
    return view.render();
  }
  forget3d(view);
  settlePlan(view);
  const rises = in3d.rises && !view.lessMotion();
  in3d.rises = false;
  view.paint3d(rises ? flat3d(view) : rest3d(view));
  let frames = 0;
  const shown = () => {
    in3d.open = true;
    if (rises) glide(view, () => rest3d(view), { ms: TILT_MS, ease: easeInOut });
  };
  run(view, () => ++frames > FRAMES_TO_SHOW, { done: shown, waits: true });
}

/** It lies flat again, where the plan is, and gives the plan its place back. */
export function close3d(view) {
  const { in3d } = view;
  forget3d(view);
  settlePlan(view);
  const done = () => {
    in3d.open = false;
  };
  if (!in3d.open || !view.scene3d) return done();
  glide(view, () => flat3d(view), { ms: TILT_MS, ease: easeInOut, done });
  // None with less motion.
  if (in3d.motion) in3d.motion.closes = true;
}

/** Let go at `speed` (`{ x, y }`, screen pixels a millisecond), it turns on and slows down. */
export function spin3d(view, speed) {
  const fast = Math.hypot(speed.x, speed.y);
  if (fast < FLICK.speed || view.lessMotion()) return;
  const { in3d } = view;
  const { camera, box } = rest3d(view);
  run(view, (time) => {
    const left = Math.exp(-Math.max(0, time) / FLICK.slows);
    const gone = FLICK.slows * (1 - left);
    in3d.camera = buildingPlan3dCamera.turned(camera, speed.x * gone, speed.y * gone, box.height);
    return fast * left < FLICK.ends;
  });
}
