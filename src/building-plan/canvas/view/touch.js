/**
 * Fingers on the plan. A finger hides what it points at and never stays still, so it doesn't press
 * as a mouse does (decided 2026-12-26):
 * - a tap takes what is under it, else the nearest element a finger's width around
 *   (`touch-picks.js`); a second one at once opens it, as a double-click does;
 * - a drag moves only what is already selected, by a handle or its body, or a corner drawn (decided
 *   2026-12-28), or draws with a drawing tool; any other drag moves the view;
 * - two fingers move and zoom the view, also when the first one had just started a drag of the plan:
 *   fingers seldom land together. One more finger later in that drag changes nothing;
 * - a wall moved whole leaves its line at once (decided 2026-12-28, `leave-at-once.js`), where a
 *   mouse's holds on to it for a moment;
 * - while a length is typed a drag moves the view too, but for one from a split's mark or an end of
 *   what is drawn, which moves that.
 *
 * Nothing changes until a finger lifts or has moved `TOUCH_SLOP`: only then is it known which.
 * `this.touch` holds the fingers down, `{ fingers, first, since, does, shift }`: `does` is 'wait' until
 * then, 'drag' for the plan, 'view' for the view, 'nothing' for fingers left after a drag.
 */
import { lockedPress } from '../canvas-selection.js';
import { lengthPress } from '../length-typing.js';
import { selectedId, selectedRoom, shownEntry } from '../selected.js';
import { stopViewMotion } from '../view-motion.js';
import {
  aimAtLength,
  aimAtWall,
  besideWall,
  grabsTyped,
  grabUnderFinger,
  tapUnderFinger,
} from './touch-picks.js';
import {
  DRAW_TYPED_MODES,
  getCapabilities,
  MODE_DRAW_DOOR,
  MODE_DRAW_WINDOW,
  MODE_SELECT,
} from './modes.js';
import { clamp } from './shapes.js';

/** Within this many screen pixels of its press a finger taps, past them it drags. */
export const TOUCH_SLOP = 8;

// A second finger this soon after the first, in milliseconds, means both for the view.
const TOGETHER_MS = 250;
// The furthest fingers zoom in: a phone's screen is then about 70 cm of the plan.
const FINGERS_MAX_ZOOM = 6;
// Two taps this close, in milliseconds and screen pixels, are one double tap.
const DOUBLE_TAP = { time: 300, reach: 24 };

// The tools that act on a wall: a finger beside one means it.
const CUT_MODES = ['split', 'rejoin'];
const WALL_MODES = [...CUT_MODES, 'pin', MODE_DRAW_DOOR, MODE_DRAW_WINDOW];

/** The fingers' middle, and how far from it they are on average. */
export function spreadOf(fingers) {
  const points = [...fingers.values()];
  const x = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const from = points.reduce((sum, point) => sum + Math.hypot(point.x - x, point.y - y), 0);
  return { x, y, spread: from / points.length };
}

export const TOUCH_METHODS = {
  /** A finger down: the first waits to be a tap or a drag, a second one moves the view with it. */
  touchDown(event) {
    if (!this.touch) {
      if (this.activePointerId != null) return null;
      stopViewMotion(this);
      // A plan question open on the canvas: the view only moves (G34).
      const does = this.questionView ? 'view' : 'wait';
      this.touch = { fingers: new Map(), first: event, since: Date.now(), does, shift: null };
    }
    const { touch } = this;
    touch.fingers.set(event.pointerId, { x: event.x, y: event.y });
    this.holdPointer(event.pointerId);
    if (touch.fingers.size > 1) {
      if (touch.does === 'drag' && Date.now() - touch.since < TOGETHER_MS) {
        this.giveUpGesture();
        touch.does = 'wait';
      }
      if (touch.does === 'wait') touch.does = 'view';
    }
    this.isPanning = touch.does === 'view';
    return this.isPanning ? 'pan' : 'press';
  },

  touchMove(event) {
    const { touch } = this;
    const finger = touch?.fingers.get(event.pointerId);
    if (!finger) return;
    if (touch.does === 'wait') {
      if (Math.hypot(event.x - finger.x, event.y - finger.y) <= TOUCH_SLOP) return;
      this.startTouchDrag(event);
      // The view starts from here, or it would jump by the slop.
      if (touch.does === 'view') Object.assign(finger, { x: event.x, y: event.y });
    }
    if (touch.does === 'drag') {
      Object.assign(finger, { x: event.x, y: event.y });
      if (event.pointerId === touch.first.pointerId) this.movePointer(this.touchPointer(event));
      return;
    }
    if (touch.does !== 'view') return;
    const from = spreadOf(touch.fingers);
    Object.assign(finger, { x: event.x, y: event.y });
    this.followFingers(from, spreadOf(touch.fingers));
  },

  /**
   * What a finger that moved to `event` does, from where it was pressed: a drag of the plan, or the
   * view's.
   */
  startTouchDrag(event) {
    const { touch } = this;
    const { first } = touch;
    const point = this.getCanvasPoint(first);
    const typed = Boolean(this.drawEdit) && DRAW_TYPED_MODES.includes(this.mode);
    let tool = false;
    if (this.lengthEdit || this.splitEdit || typed) tool = grabsTyped(this, point);
    else if (CUT_MODES.includes(this.mode)) tool = besideWall(this, point);
    else tool = DRAW_TYPED_MODES.includes(this.mode);
    const grab =
      this.mode === MODE_SELECT && !this.readOnly && !this.lengthEdit
        ? grabUnderFinger(this, point, getCapabilities(this.controller))
        : null;
    touch.does = !this.readOnly && (tool || grab) ? 'drag' : 'view';
    this.isPanning = touch.does === 'view';
    if (touch.does === 'view') return;
    // A handle taken beside its middle stays that far from the finger, in sight.
    if (grab?.at) {
      const at = this.worldToScreen(grab.at);
      touch.shift = { x: at.x - first.x, y: at.y - first.y };
    }
    // What is being drawn by typing (4g) follows the finger as it does a mouse over the plan.
    if (typed) return;
    const pointer = this.touchPointer(first);
    if (grab) this.startGesture(pointer, () => grab.start(), { key: grab.key });
    else this.startGesture(pointer, () => this.handleMouseDown(pointer));
    this.followWall(event);
  },

  /**
   * A wall moved whole starts from where the finger was known to drag, or it would jump by the slop;
   * a quick finger is further already, and the wall goes there.
   */
  followWall(event) {
    if (this.wallDragState?.type !== 'move') return;
    const { touch } = this;
    const heading = { x: event.x - touch.first.x, y: event.y - touch.first.y };
    const slop = TOUCH_SLOP / Math.hypot(heading.x, heading.y);
    const { x = 0, y = 0 } = touch.shift || {};
    touch.shift = { x: x - heading.x * slop, y: y - heading.y * slop };
    this.wallDragState.heading = heading;
  },

  /** A finger as the pointer of the drag it does: on the handle it took, or the wall it is near. */
  touchPointer(event) {
    const { shift } = this.touch || {};
    if (shift) return { ...event, x: event.x + shift.x, y: event.y + shift.y };
    return WALL_MODES.includes(this.mode) ? aimAtWall(this, event) : event;
  },

  /** The view moved from the fingers' middle to where it is now, zoomed by how they spread. */
  followFingers(from, to) {
    const spreads = from.spread > 0 && to.spread > 0 ? to.spread / from.spread : 1;
    // Zoomed in further by a wheel or a button, they go on from there.
    const most = Math.max(FINGERS_MAX_ZOOM, this.zoomLevel);
    const zoom = clamp(this.zoomLevel * spreads, this.lowestZoom(), most);
    const scale = zoom / this.zoomLevel;
    this.panOffset = {
      x: to.x - (from.x - this.panOffset.x) * scale,
      y: to.y - (from.y - this.panOffset.y) * scale,
    };
    this.zoomLevel = zoom;
    if (scale !== 1) this.notifyZoomChange();
    // Each finger's move comes on its own: drawn once a frame.
    this.touchFrame ??= this.nextFrame(() => {
      this.touchFrame = null;
      this.render();
    });
  },

  /** A finger lifted: a tap, the end of its drag, or one finger less on the view. */
  async touchUp(event) {
    const { touch } = this;
    if (!touch?.fingers.has(event.pointerId)) return;
    const { does, first } = touch;
    const released =
      does === 'drag' && event.pointerId === first.pointerId ? this.touchPointer(event) : null;
    if (released) touch.does = 'nothing';
    this.liftFinger(event.pointerId);
    if (does === 'wait') return this.touchTap(first);
    if (released) return this.releasePress(released);
  },

  /** A finger that is no longer there; with the last one the view stays where it is. */
  liftFinger(pointerId) {
    const { touch } = this;
    touch.fingers.delete(pointerId);
    this.releasePointer(pointerId);
    if (touch.fingers.size) return;
    this.touch = null;
    if (!this.isPanning) return;
    this.isPanning = false;
    this.render();
  },

  /** A tap: a click where the finger was pressed, on what it means there. */
  async touchTap(event) {
    if (this.tapsAgain(event)) return this.doubleClick();
    const point = this.getCanvasPoint(event);
    // A length typed on the canvas takes it (step 4, `length-typing.js`).
    if (lengthPress(this, aimAtLength(this, point))) return;
    // Off the walls, a split's mark stays: a click there gives it up.
    if (this.splitEdit && !besideWall(this, point)) return;
    const pointer = WALL_MODES.includes(this.mode) ? aimAtWall(this, event) : event;
    this.startGesture(pointer, () => {
      if (!this.readOnly && this.mode !== MODE_SELECT) return this.handleMouseDown(pointer);
      const hit = tapUnderFinger(this, point);
      if (!this.readOnly) return this.pressElement(hit, point, getCapabilities(this.controller));
      const press = lockedPress(this, point, hit);
      this.pendingFocus = press.open;
      this.lockedTarget = press.target;
    });
    return this.releasePress(pointer);
  },

  /** Whether a tap is the second of a double tap with the Select tool; a third starts anew. */
  tapsAgain({ x, y }) {
    const last = this.lastTap;
    const time = Date.now();
    const again =
      this.mode === MODE_SELECT &&
      Boolean(last && this.clickFocus) &&
      time - last.time < DOUBLE_TAP.time &&
      Math.hypot(x - last.x, y - last.y) < DOUBLE_TAP.reach;
    this.lastTap = again ? null : { x, y, time };
    return again;
  },

  /** A press on the element of `hit`, off its handles, or on nothing: a click's on it. */
  pressElement(hit, point, caps) {
    // A wall beam selected from a problem stays until the next press (D1c).
    if (selectedId(this, 'wallBeams')) this.selection = selectedRoom(this);
    const entry = shownEntry(this, hit);
    if (!entry) return this.clearSelection();
    if (hit.collection === 'rooms') return this.pressRoom(entry, point, caps);
    if (hit.collection === 'cuts') return void this.select(hit);
    if (hit.collection === 'walls') return this.pressWall(entry, point, caps);
    if (hit.collection === 'columns') return this.pressColumnBody(entry, point, caps);
    if (hit.collection === 'beams') return this.pressBeamBody(entry, point, caps);
    const type = hit.collection === 'doors' ? 'door' : 'window';
    const geometry = this.getOpeningGeometry(entry);
    return this.pressOpeningBody({ type, openingId: entry.id, geometry }, point, caps);
  },

  /** A finger lost (a system's own gesture took it), or all of them: its drag is given up. */
  touchCancel(pointer = null) {
    const { touch } = this;
    const lost = pointer ? [pointer.pointerId] : [...touch.fingers.keys()];
    for (const pointerId of lost) {
      if (!touch.fingers.has(pointerId)) continue;
      const drags = touch.does === 'drag' && pointerId === touch.first.pointerId;
      if (drags || touch.does === 'wait') touch.does = 'nothing';
      this.liftFinger(pointerId);
      if (drags) this.giveUpGesture();
    }
  },
};
