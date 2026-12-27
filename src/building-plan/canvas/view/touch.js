/**
 * Fingers on the plan. A finger hides what it points at and never stays still, so it doesn't press
 * as a mouse does (decided 2026-12-26):
 * - a tap takes what is under it, else the nearest element a finger's width around
 *   (`touch-picks.js`);
 * - a drag moves only what is already selected, by a handle or its body, or draws with a drawing
 *   tool; any other drag moves the view;
 * - two fingers move and zoom the view. One more finger on a drag of the plan changes nothing.
 *
 * Nothing changes until a finger lifts or has moved `TOUCH_SLOP`: only then is it known which.
 * `this.touch` holds the fingers down, `{ fingers, first, does, shift }`: `does` is 'wait' until
 * then, 'drag' for the plan, 'view' for the view, 'nothing' for fingers left after a drag.
 */
import { lockedPress } from '../canvas-selection.js';
import { lengthPress } from '../length-typing.js';
import { selectedId, selectedRoom, shownEntry } from '../selected.js';
import { stopViewMotion } from '../view-motion.js';
import { aimAtWall, grabUnderFinger, tapUnderFinger } from './touch-picks.js';
import {
  DRAW_TYPED_MODES,
  getCapabilities,
  MODE_DRAW_DOOR,
  MODE_DRAW_WINDOW,
  MODE_SELECT,
} from './modes.js';
import { BUILDING_PLAN_ZOOM_LIMITS } from '../../interaction.js';
import { clamp } from './shapes.js';

/** Within this many screen pixels of its press a finger taps, past them it drags. */
export const TOUCH_SLOP = 8;

// The tools that act on a wall: a finger beside one means it.
const CUT_MODES = ['split', 'rejoin'];
const WALL_MODES = [...CUT_MODES, 'pin', MODE_DRAW_DOOR, MODE_DRAW_WINDOW];

/** The fingers' middle, and how far from it they are on average. */
function spreadOf(fingers) {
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
      this.touch = { fingers: new Map(), first: event, does, shift: null };
    }
    const { touch } = this;
    touch.fingers.set(event.pointerId, { x: event.x, y: event.y });
    this.holdPointer(event.pointerId);
    if (touch.does === 'wait' && touch.fingers.size > 1) touch.does = 'view';
    this.isPanning = touch.does === 'view';
    return this.isPanning ? 'pan' : 'press';
  },

  touchMove(event) {
    const { touch } = this;
    const finger = touch?.fingers.get(event.pointerId);
    if (!finger) return;
    if (touch.does === 'wait') {
      if (Math.hypot(event.x - finger.x, event.y - finger.y) <= TOUCH_SLOP) return;
      this.startTouchDrag();
      // The view starts from here, or it would jump by the slop.
      if (touch.does === 'view') Object.assign(finger, { x: event.x, y: event.y });
    }
    if (touch.does === 'drag') {
      if (event.pointerId === touch.first.pointerId) this.movePointer(this.touchPointer(event));
      return;
    }
    if (touch.does !== 'view') return;
    const from = spreadOf(touch.fingers);
    Object.assign(finger, { x: event.x, y: event.y });
    this.followFingers(from, spreadOf(touch.fingers));
  },

  /** What a finger that moved does, from where it was pressed: a drag of the plan, or the view's. */
  startTouchDrag() {
    const { touch } = this;
    const { first } = touch;
    const typed = Boolean(this.drawEdit) && DRAW_TYPED_MODES.includes(this.mode);
    const tool = typed || DRAW_TYPED_MODES.includes(this.mode) || CUT_MODES.includes(this.mode);
    const grab =
      this.mode === MODE_SELECT && !this.readOnly
        ? grabUnderFinger(this, this.getCanvasPoint(first), getCapabilities(this.controller))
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
  },

  /** A finger as the pointer of the drag it does: on the handle it took, or the wall it is near. */
  touchPointer(event) {
    const { shift } = this.touch || {};
    if (shift) return { ...event, x: event.x + shift.x, y: event.y + shift.y };
    return WALL_MODES.includes(this.mode) ? aimAtWall(this, event) : event;
  },

  /** The view moved from the fingers' middle to where it is now, zoomed by how they spread. */
  followFingers(from, to) {
    const { min, max } = BUILDING_PLAN_ZOOM_LIMITS;
    const spreads = from.spread > 0 && to.spread > 0 ? to.spread / from.spread : 1;
    const zoom = clamp(this.zoomLevel * spreads, min, max);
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
    const point = this.getCanvasPoint(event);
    // A length typed on the canvas takes it (step 4, `length-typing.js`).
    if (lengthPress(this, point)) return;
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

  /** A press on the element of `hit`, off its handles, or on nothing: a click's on it. */
  pressElement(hit, point, caps) {
    // A wall beam selected from a problem stays until the next press (D1c).
    if (selectedId(this, 'wallBeams')) this.selection = selectedRoom(this);
    const entry = shownEntry(this, hit);
    if (!entry) return this.clearSelection();
    if (hit.collection === 'rooms') return this.pressRoom(entry, point, caps);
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
