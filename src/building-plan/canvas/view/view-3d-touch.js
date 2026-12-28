/**
 * The pointers on 3D, fingers and mouse alike: one turns and tilts it, two move and zoom it, about
 * their middle, and what is left of two only moves it. A flick turns it on a little. With a mouse,
 * Shift or the middle button moves it. There is nothing to press.
 *
 * `this.in3d.press` holds the pointers down, `{ fingers, does, trail }`: `does` is 'turn' or 'move'.
 */
import { buildingPlan3dCamera } from '../../view-3d/camera.js';
import { spin3d, stop3d } from '../view-3d/view-3d-motion.js';
import { rest3d } from '../view-3d/view-3d-place.js';
import { spreadOf } from './touch.js';

const { panned, turned, zoomed } = buildingPlan3dCamera;
// How long before it was let go a finger's speed is taken from, in milliseconds.
const TRAIL_MS = 80;

/** How fast a finger went at the end, in screen pixels a millisecond; still, after a rest. */
function speedOf(trail) {
  const now = Date.now();
  const recent = trail.filter(({ time }) => now - time <= TRAIL_MS);
  const [first, last] = [recent[0], recent.at(-1)];
  const time = recent.length > 1 ? last.time - first.time : 0;
  return time > 0 ? { x: (last.x - first.x) / time, y: (last.y - first.y) / time } : { x: 0, y: 0 };
}

export const VIEW_3D_TOUCH_METHODS = {
  down3d(event) {
    if (event.pointerType !== 'touch' && event.button > 1) return null;
    const { in3d } = this;
    // The plan is still in its place.
    if (!in3d.open) return null;
    if (!in3d.press) {
      stop3d(this);
      const moves = event.shiftKey || event.button === 1;
      in3d.press = { fingers: new Map(), does: moves ? 'move' : 'turn', trail: [] };
    }
    const { press } = in3d;
    press.fingers.set(event.pointerId, { x: event.x, y: event.y });
    this.holdPointer(event.pointerId);
    if (press.fingers.size > 1) press.does = 'move';
    return 'pan';
  },

  move3d(event) {
    const { in3d } = this;
    const { press } = in3d;
    const finger = press?.fingers.get(event.pointerId);
    if (!finger) return;
    const from = spreadOf(press.fingers);
    Object.assign(finger, { x: event.x, y: event.y });
    const to = spreadOf(press.fingers);
    const { camera, box } = rest3d(this);
    const by = [to.x - from.x, to.y - from.y, box.height];
    if (press.does === 'turn') {
      in3d.camera = turned(camera, ...by);
      press.trail.push({ x: event.x, y: event.y, time: Date.now() });
      if (press.trail.length > 12) press.trail.shift();
    } else {
      const spreads = from.spread > 0 && to.spread > 0 ? to.spread / from.spread : 1;
      const middle = [to.x - box.width / 2, to.y - box.top - box.height / 2];
      in3d.camera = zoomed(panned(camera, ...by), spreads, box.height, ...middle);
    }
    // Each finger's move comes on its own: drawn once a frame.
    this.touchFrame ??= this.nextFrame(() => {
      this.touchFrame = null;
      this.render();
    });
  },

  up3d(event) {
    const { in3d } = this;
    const { press } = in3d;
    if (!press?.fingers.delete(event.pointerId)) return;
    this.releasePointer(event.pointerId);
    if (press.fingers.size) return;
    in3d.press = null;
    if (press.does === 'turn') spin3d(this, speedOf(press.trail));
  },

  /** A pointer lost, or all of them: it stays where it is. */
  cancel3d(pointer = null) {
    const { in3d } = this;
    const { press } = in3d;
    if (!press) return;
    for (const id of pointer ? [pointer.pointerId] : [...press.fingers.keys()])
      if (press.fingers.delete(id)) this.releasePointer(id);
    if (!press.fingers.size) in3d.press = null;
  },
};
