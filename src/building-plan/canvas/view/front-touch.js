/**
 * The pointers on Front, fingers and mouse alike, as it edits nothing: a tap picks what it means, a
 * second one at once opens it; on the small map it shows a wall. While the whole wall is in sight a
 * finger drawn sideways brings the room's next wall in; else a drag moves the view, and two fingers
 * zoom it. Let go about at the fit, it goes back to it.
 *
 * `this.front.press` holds the pointers down, `{ fingers, first, does, trail }`: `does` is 'wait'
 * until one has moved, then 'slide' or 'view'.
 */
import { frontCentre, frontZoomed, isFrontFit } from '../front/front-camera.js';
import { settleFront, slideFront } from '../front/front-motion.js';
import { frontArea, frontData, frontSteps, frontUnit, frontWallId } from '../front/front-place.js';
import { frontNext } from '../front/front-rows.js';
import { FINGER_REACH } from './touch-picks.js';
import { spreadOf, TOUCH_SLOP } from './touch.js';

// Let go below this zoom, it goes back to the fit.
const NEAR_FIT = 1.06;
// The next wall comes once this share of the view is behind the finger, or at this speed, in
// screen pixels a millisecond over the last moments.
const SHARE = 0.3;
const FLICK = { speed: 0.35, ms: 100 };

const nearFit = ({ zoom }) => zoom <= NEAR_FIT;

/** How fast a finger went at the end, in screen pixels a millisecond: to the right above zero. */
function speedOf(trail) {
  const last = trail.at(-1);
  const first = trail.find((point) => last.time - point.time <= FLICK.ms);
  const time = last.time - first.time;
  return time > 0 ? (last.x - first.x) / time : 0;
}

export const FRONT_TOUCH_METHODS = {
  frontDown(event) {
    if (event.pointerType !== 'touch' && event.button > 1) return null;
    const { front } = this;
    if (!front.press) {
      settleFront(this);
      front.press = { fingers: new Map(), first: event, does: 'wait', trail: [] };
    }
    const { press } = front;
    press.fingers.set(event.pointerId, { x: event.x, y: event.y });
    this.holdPointer(event.pointerId);
    if (press.fingers.size > 1) {
      front.slide = 0;
      press.does = 'view';
    }
    return 'pan';
  },

  frontMove(event) {
    const { front } = this;
    const { press } = front;
    if (!press) {
      if (event.pointerType !== 'touch')
        this.setCursor(this.frontPartAt(event) ? 'pointer' : 'default');
      return;
    }
    const finger = press.fingers.get(event.pointerId);
    if (!finger) return;
    if (press.does === 'wait') {
      const [dx, dy] = [event.x - finger.x, event.y - finger.y];
      if (Math.hypot(dx, dy) <= TOUCH_SLOP) return;
      const steps = frontSteps(this, frontData(this, frontWallId(this))).length;
      const sideways = Math.abs(dx) > Math.abs(dy);
      press.does = steps && sideways && isFrontFit(front.camera) ? 'slide' : 'view';
      // From here, or it would jump by the slop.
      Object.assign(finger, { x: event.x, y: event.y });
      Object.assign(press, { first: event });
    }
    if (press.does === 'slide') {
      const { width } = this.getViewSize();
      front.slide = Math.max(-width, Math.min(width, event.x - press.first.x));
      press.trail.push({ x: event.x, time: Date.now() });
    } else {
      const from = spreadOf(press.fingers);
      Object.assign(finger, { x: event.x, y: event.y });
      this.followOnFront(from, spreadOf(press.fingers));
    }
    this.touchFrame ??= this.nextFrame(() => {
      this.touchFrame = null;
      this.render();
    });
  },

  /** The wall moved from the fingers' middle to where it is now, zoomed by how they spread. */
  followOnFront(from, to) {
    const { front } = this;
    const unit = frontUnit(this);
    const { box, margin } = frontArea(this);
    const centre = frontCentre(box, margin);
    const spreads = from.spread > 0 && to.spread > 0 ? to.spread / from.spread : 1;
    const { zoom, pan } = frontZoomed(front.camera, spreads, {
      x: from.x / unit - centre.x,
      y: from.y / unit - centre.y,
    });
    front.camera = {
      zoom,
      pan: { x: pan.x + (to.x - from.x) / unit, y: pan.y + (to.y - from.y) / unit },
    };
    if (spreads !== 1) this.notifyZoomChange();
  },

  frontUp(event) {
    const { front } = this;
    const { press } = front;
    if (!press?.fingers.delete(event.pointerId)) return;
    this.releasePointer(event.pointerId);
    if (press.does === 'wait') {
      front.press = null;
      return this.frontTap(press.first);
    }
    if (press.fingers.size) return;
    front.press = null;
    if (press.does === 'slide') this.releaseSlide(press.trail);
    else if (nearFit(front.camera)) this.fitFront();
  },

  /** A wall let go: the next one comes in, or it goes back. */
  releaseSlide(trail) {
    const { slide } = this.front;
    const speed = speedOf(trail);
    const flicked = Math.abs(speed) > FLICK.speed && Math.sign(speed) === Math.sign(slide);
    // Drawn back again at the end: it stays.
    const back = Math.abs(speed) > FLICK.speed && !flicked;
    const far = Math.abs(slide) > this.getViewSize().width * SHARE && !back;
    if (!flicked && !far) return slideFront(this, 0);
    const by = slide < 0 ? 1 : -1;
    const { rows, faceId } = frontData(this, frontWallId(this));
    const next = frontNext(rows, faceId, by);
    slideFront(this, by, () => this.showFrontWall(next));
  },

  /** A pointer lost, or all of them: the wall is where it was. */
  frontCancel(pointer = null) {
    const { front } = this;
    const { press } = front;
    if (!press) return;
    for (const id of pointer ? [pointer.pointerId] : [...press.fingers.keys()])
      if (press.fingers.delete(id)) this.releasePointer(id);
    if (press.fingers.size) return;
    front.press = null;
    if (front.slide) slideFront(this, 0);
    else if (nearFit(front.camera)) this.fitFront();
  },

  /** A tap: a wall of the small map is shown; else what is there is picked, again it opens. */
  frontTap(event) {
    const onMap = this.frontMapPress(event);
    if (onMap) {
      this.clickFocus = null;
      const steps = frontSteps(this, frontData(this, frontWallId(this)));
      if (steps.some((row) => row.faceId === onMap.faceId)) this.showFrontWall(onMap.faceId);
      return;
    }
    if (event.pointerType === 'touch' && this.tapsAgain(event)) return this.doubleClick();
    const reach = event.pointerType === 'touch' ? FINGER_REACH : 0;
    const { ref = null } = this.frontPartAt(event, reach) || {};
    if (ref || this.readOnly) this.pickElement(ref && { collection: ref.collection, id: ref.id });
    else this.clearSelection();
    this.clickFocus = ref ? () => this.controller.focus(ref.collection, ref.id) : null;
  },
};
