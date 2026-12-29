/**
 * The pointer on the plan: its press, its moves (one step a frame, with core's preview) and its
 * release or loss, and the keys that act on a drag. What takes each is in `tool-gestures.js`; a
 * finger comes here once what it does is known (`touch.js`).
 *
 * A pointer is `{ pointerId, pointerType, button, x, y, shiftKey, altKey }`, `x` and `y` in screen
 * pixels from the canvas's top left.
 */
import { hoverCursor } from '../canvas-cursors.js';
import { columnCornerKeys } from '../column-corners.js';
import { refusalGhost } from '../draw/refusal-marks.js';
import { markFromClick } from '../insertion-mark.js';
import { lengthPress } from '../length-typing.js';
import { freeMoveKey } from '../move-one-way.js';
import { questionPointer } from '../question-mode.js';
import { splitAtOnce } from '../split-typing.js';
import { settle3d } from '../view-3d/view-3d-motion.js';
import { stopViewMotion } from '../view-motion.js';
import { DRAW_TYPED_MODES, getCapabilities, MODE_SELECT } from './modes.js';

export const GESTURES_METHODS = {
  /**
   * A press: a gesture starts, unless another pointer's is running.
   * @returns {'pan' | 'press' | null} 'pan', it moves the view: a frontend keeps the page still
   *   under it; 'press', the plan took it as anything else; null, it didn't
   */
  pointerDown(event) {
    if (this.view3dShown()) return this.down3d(event);
    // Still lying down: the plan is what is pressed.
    if (this.in3d.open && !this.in3d.on) settle3d(this);
    if (this.frontShown()) return this.frontDown(event);
    if (event.pointerType === 'touch') return this.touchDown(event);
    if (this.touch) return null;
    // A press stops the view's move where it is (`view-motion.js`).
    stopViewMotion(this);
    // A plan question open on the canvas: a drag pans, nothing else (G34).
    if (questionPointer(this, 'down', event))
      return this.questionPan?.pointerId === event.pointerId ? 'pan' : null;
    if (this.activePointerId != null) return null;
    // A length typed on the canvas takes the press (step 4, `length-typing.js`).
    if (event.button === 0 && !event.shiftKey && lengthPress(this, this.getCanvasPoint(event)))
      return 'press';
    this.startGesture(event, () => this.handleMouseDown(event));
    return this.isPanning ? 'pan' : 'press';
  },

  /** `press` starts a gesture of the plan's, held by `event`'s pointer; `hover`, what is under it. */
  startGesture(event, press, hover = this.hoverState) {
    this.activePointerId = event.pointerId;
    this.lastPointerEvent = event;
    this.gestureRooms = new Map(
      this.rooms.map((room) => [
        room.id,
        {
          rect: { ...room.rect },
          vertices: room.vertices?.map((point) => ({ ...point })),
        },
      ])
    );
    this.pendingFocus = null;
    this.gestureGhost = null;
    // Where the press landed, for the insertion mark (3b); a hint a command showed goes.
    this.pressPoint = this.getCanvasPoint(event);
    // A gesture keeps the handle it started on hot and its cursor (3-H1, 3-H3), a grab
    // turned into grabbing.
    this.pressHover = hover;
    this.pressCursor = hoverCursor(hover, getCapabilities(this.controller));
    if (this.hintOverride) {
      this.hintOverride = null;
      this.updateStatusLine();
    }
    this.controller?.clearPreview?.({ clearIssues: true });
    this.controller?.interaction?.begin();
    this.holdPointer(event.pointerId);
    press();
  },

  /** A move, held or not: taken at the next frame, the last one only. */
  pointerMove(event) {
    if (this.in3d.press || this.view3dShown()) return this.move3d(event);
    if (this.frontShown()) return this.frontMove(event);
    if (event.pointerType === 'touch') return this.touchMove(event);
    if (!this.touch && !questionPointer(this, 'move', event)) this.movePointer(event);
  },

  movePointer(event) {
    this.lastPointerEvent = event;
    this.queueEdgePan(event);
    this.pendingMove = event;
    if (this.moveFrame == null) this.moveFrame = this.nextStep(() => this.flushPointerMove());
  },

  /** When a move that waits is taken: at the next frame, unless a frontend has a better time. */
  nextStep(callback) {
    return this.nextFrame(callback);
  },

  /** Takes the move that waits for its frame, if any, and previews what it changes in core. */
  flushPointerMove() {
    if (this.moveFrame != null) this.cancelFrame(this.moveFrame);
    this.moveFrame = null;
    const event = this.pendingMove;
    this.pendingMove = null;
    if (!event) return;
    this.rendersHeld = true;
    this.renderWaits = false;
    try {
      this.previewMove(event);
    } finally {
      this.rendersHeld = false;
    }
    if (this.renderWaits) this.render();
  },

  /** What a move changes: the drag's own picture first, then core's plan. */
  previewMove(event) {
    this.handleMouseMove(event);
    // A drag or resize that starts takes the insertion mark away (3b).
    if (this.insertionMark && this.gestureMoved()) {
      this.insertionMark = null;
      this.render();
    }
    // Kept before the previews: a refused one shows it (`showIssues`).
    this.gestureGhost = refusalGhost(this);
    if (this.cornerDragState?.moved && this.cornerDragState.previewPoint) {
      const state = this.cornerDragState;
      this.controller.previewCorner(state.roomId, state.id, state.previewPoint);
    }
    if (this.dragState?.moved && this.controller?.previewRoom) {
      const room = this.rooms.find((entry) => entry.id === this.dragState.roomId);
      if (room) this.controller.previewRoom(room.id, room.previewRect || room.rect);
    }
    if (
      this.wallDragState?.moved &&
      this.controller?.previewWall &&
      this.wallDragState.previewPoints
    )
      this.controller.previewWall(this.wallDragState.wallId, this.wallDragState.previewPoints);
    // The wall closes behind a dragged opening and opens under it while it moves.
    if (this.openingDragState?.moved && this.controller?.previewOpening) {
      const state = this.openingDragState;
      const updates = this.openingDragUpdates(state);
      if (updates)
        this.controller.previewOpening(
          state.type === 'door' ? 'doors' : 'windows',
          state.openingId,
          updates
        );
    }
  },

  async pointerUp(event) {
    if (this.in3d.press) return this.up3d(event);
    if (this.front.press) return this.frontUp(event);
    if (event.pointerType === 'touch') return this.touchUp(event);
    if (!questionPointer(this, 'up', event)) return this.releasePress(event);
  },

  /** The release: the gesture ends, its edit given to core. */
  async releasePress(event) {
    if (this.activePointerId !== event.pointerId) return;
    this.flushPointerMove();
    this.activePointerId = null;
    this.stopEdgePan();
    this.releasePointer(event.pointerId);
    const moved = this.gestureMoved();
    // A click only selects; a double-click opens the clicked item's row (`doubleClick`).
    this.clickFocus = moved ? null : this.pendingFocus;
    this.pendingFocus = null;
    try {
      if (this.mode === 'pin') {
        if (this.pinTarget && this.cutAllowed()) this.controller.toggleWallPin(this.pinTarget);
        this.pinTarget = null;
        this.render();
      } else {
        await this.handleMouseUp(event);
        // A click on one of the room's walls, or inside it, leaves the insertion mark there.
        this.insertionMark = moved ? null : markFromClick(this, this.pressPoint);
        this.pressHover = null;
        // The handle still under the pointer stays hot, with its cursor.
        if (event.pointerType !== 'touch' && this.mode === MODE_SELECT && !this.readOnly)
          this.setHoverState(this.hoverAt(this.getCanvasPoint(event)));
        this.render();
      }
    } finally {
      this.controller?.clearPreview?.();
      this.gestureGhost = null;
    }
  },

  /** A second click in the same place: opens what the first one picked. */
  doubleClick() {
    if (this.questionView) return;
    // Split: a double-click splits at once where its clicks placed the mark (4e).
    if (this.mode === 'split') return void splitAtOnce(this);
    const focus = this.clickFocus;
    this.clickFocus = null;
    focus?.();
  },

  /** The pointer left the canvas; a drag that holds it goes on. */
  pointerLeave() {
    if (this.activePointerId == null) this.handleMouseLeave();
  },

  /**
   * The pointer lost, or every one of them when none is given: its gesture is given up; without one,
   * nothing changes.
   */
  pointerCancel(pointer = null) {
    if (this.in3d.press) return this.cancel3d(pointer);
    if (this.front.press) return this.frontCancel(pointer);
    if (this.touch) return this.touchCancel(pointer);
    if (this.questionPan) questionPointer(this, 'up', this.questionPan);
    else if (this.activePointerId != null) this.giveUpGesture();
  },

  /** The gesture given up (Esc, the pointer lost): the plan as it was before it. */
  giveUpGesture() {
    const pointerId = this.activePointerId;
    this.cornerDragState = null;
    this.activePointerId = null;
    // The finger that did it is still down.
    if (this.touch) this.touch.does = 'nothing';
    this.stopEdgePan();
    if (pointerId != null) this.releasePointer(pointerId);
    this.isPanning = false;
    this.panStartPoint = null;
    this.panStartOffset = null;
    this.pendingFocus = null;
    this.clickFocus = null;
    this.pendingMove = null;
    if (this.moveFrame != null) this.cancelFrame(this.moveFrame);
    this.moveFrame = null;
    this.handleMouseLeave();
    this.gestureGhost = null;
    this.controller?.clearPreview?.({ clearIssues: true });
  },

  /**
   * Shift or Alt pressed or released, `{ key, shiftKey, altKey }`: the drag they change follows at
   * once. True when the key was the drag's.
   */
  dragKey(event) {
    return this.columnCornerKey(event) || freeMoveKey(this, event);
  },

  /**
   * Shift or Alt pressed or released during a column's corner drag (4f-2): the drag follows at
   * once. True when the key was the drag's.
   */
  columnCornerKey(event) {
    if (!this.columnCornerState || !['Shift', 'Alt'].includes(event.key)) return false;
    const keys = { bypass: Boolean(event.altKey), oneWay: Boolean(event.shiftKey) };
    if (columnCornerKeys(this, keys)) this.render();
    return true;
  },

  /**
   * Esc: gives up the running gesture and leaves its tool, else dismisses a refused edit's message
   * (`dismisses`: this plan is the one last pressed). True when it did something.
   */
  escapeKey({ dismisses = true } = {}) {
    // The length field takes its own Esc (step 4), Split's distance and a room drawn by
    // typing too (4e, 4g-1).
    if (this.lengthEdit || this.splitEdit || this.drawEdit) return false;
    // Esc leaves these tools; the drawing tools too since 4g (TD5), when no drag runs (a
    // drag's Esc goes back to pointing, as a typed one's does).
    const leaves =
      ['split', 'rejoin', 'pin'].includes(this.mode) ||
      (DRAW_TYPED_MODES.includes(this.mode) && this.activePointerId == null);
    if (this.activePointerId != null || leaves) {
      this.giveUpGesture();
      if (leaves) this.setTool(MODE_SELECT);
      return true;
    }
    if (!this.messages.length || !dismisses) return false;
    this.dismissMessages();
    return true;
  },
};
