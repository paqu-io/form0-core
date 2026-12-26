/**
 * What is under the pointer in the select tool, the cursor over it, and the drag that is running.
 */
import { dragCursor, hoverCursor } from '../canvas-cursors.js';
import { columnCornerAt } from '../column-corners.js';
import { PIN_BADGE_RADIUS } from '../draw/handles.js';
import { lengthHover } from '../length-typing.js';
import { planText } from '../plan-text.js';
import { pickWall } from '../wall-pick.js';
import { cornerKey } from './corners.js';
import { FADED_HOVER, getCapabilities, MODE_SELECT } from './modes.js';
import { distance } from './shapes.js';
import { selectedId } from '../selected.js';

// Hovers that draw what is under the pointer hot: handles fill, grips tint (3-H1).
const HOT_HOVERS = new Set([
  'length',
  'length-end',
  'corner',
  'wall-handle',
  'wall-grip',
  'column',
  'column-corner',
  'beam-handle',
  'opening-handle',
]);

export const HOVER_METHODS = {
  /**
   * What the pointer is over in the select tool, in the order a press takes it
   * (`handleMouseDown`). Handles carry their `point` (drawn filled while hovered) and, where the
   * cursor follows the element, its `direction` (`canvas-cursors.js`).
   */
  hoverAt(point) {
    // A length you can type (step 4): its pill lies over the rest.
    const length = lengthHover(this, point);
    if (length) return length;
    // A selected column's corners (4f) lie over the room's corners.
    const columnCorner = columnCornerAt(this, point);
    if (columnCorner)
      return {
        type: 'column-corner',
        handle: columnCorner.handle,
        columnId: columnCorner.columnId,
        key: columnCorner.key,
        point: columnCorner.point,
      };
    const corner = this.cornerAt(point);
    if (corner)
      return { type: 'corner', roomId: corner.roomId, key: cornerKey(corner), point: corner.point };
    const wallHandle = this.findWallHandle(point);
    if (wallHandle)
      return {
        type: 'wall-handle',
        handle: wallHandle.index === 0 ? 'start' : 'end',
        wallId: wallHandle.wall.id,
        key: `wall:${wallHandle.wall.id}:${wallHandle.index === 0 ? 'start' : 'end'}`,
      };
    const grip = this.wallGrip();
    if (grip && this.findWallGrip(point))
      return {
        type: 'wall-grip',
        wallId: grip.wall.id,
        key: `grip:${grip.wall.id}`,
        free: grip.free,
        direction: grip.normal,
      };
    const badge = this.findPinBadge(point);
    if (badge) return { type: 'pin', wallId: badge.wallId, badge };
    // The selected beam's ends come before columns (3a): an end resting on a column's centre.
    const beamId = selectedId(this, 'beams');
    const selectedEnd = beamId && this.findBeamHandle(point, beamId);
    const columnHit = selectedEnd ? null : this.findColumnHit(point);
    if (columnHit) {
      const { column } = columnHit;
      return {
        type: 'column',
        columnId: column.id,
        key: `column:${column.id}`,
        hit: columnHit.type,
      };
    }
    const beamHandle = selectedEnd || this.findBeamHandle(point);
    if (beamHandle) {
      const { beam, handle } = beamHandle;
      const start = beam._renderStart;
      const end = beam._renderEnd;
      return {
        type: 'beam-handle',
        beamId: beam.id,
        handle,
        key: `beam:${beam.id}:${handle}`,
        direction: { x: end.x - start.x, y: end.y - start.y },
      };
    }
    const beamHit = this.findBeamHit(point);
    if (beamHit) return { type: 'beam', beamId: beamHit.beam.id, hit: beamHit.type };
    const openingHandle = this.findOpeningHandle(point);
    if (openingHandle) {
      const { geometry, handle } = openingHandle;
      return {
        type: 'opening-handle',
        handle,
        openingType: openingHandle.type,
        openingId: openingHandle.openingId,
        key: `opening:${openingHandle.openingId}:${handle}`,
        direction: {
          x: geometry.endPoint.x - geometry.startPoint.x,
          y: geometry.endPoint.y - geometry.startPoint.y,
        },
      };
    }
    const openingHit = this.findOpeningNearPoint(point);
    if (openingHit)
      return { type: 'opening', openingType: openingHit.type, openingId: openingHit.openingId };
    // Bodies, for the cursor: a wall moves where structure moves, a room on a Floor canvas. The
    // wall first, as a press does: a faded wall's material can lie behind a covered stretch.
    const wall = pickWall(this, point)?.wall;
    if (wall) return { type: 'wall', wallId: wall.id };
    if (this.isFadedAt(point)) return FADED_HOVER;
    const room = this.findRoomAtPoint(point);
    return room ? { type: 'room', roomId: room.id } : null;
  },

  /**
   * Whether the handle or grip with `key` is hot (3-H1): under the pointer, or the one a running
   * gesture started on (it stays filled while dragged).
   */
  isHot(key) {
    const hover = this.gestureRunning() ? this.pressHover : this.hoverState;
    return Boolean(key) && hover?.key === key;
  },

  setHoverState(nextState) {
    const prev = this.hoverState;
    const same =
      prev &&
      nextState &&
      prev.type === nextState.type &&
      prev.handle === nextState.handle &&
      prev.wallId === nextState.wallId &&
      prev.roomId === nextState.roomId &&
      prev.openingId === nextState.openingId &&
      prev.openingType === nextState.openingType &&
      prev.columnId === nextState.columnId &&
      prev.beamId === nextState.beamId &&
      prev.key === nextState.key;
    if (same) return;
    if (!prev && !nextState) return;
    this.hoverState = nextState || null;
    this.updateCursor();
    const pinOf = (hover) => (hover?.type === 'pin' ? hover.badge : null);
    if (pinOf(prev) !== pinOf(nextState)) this.announcePinTip(pinOf(nextState));
    // A handle or grip under the pointer is drawn hot (3-H1).
    if (HOT_HOVERS.has(prev?.type) || HOT_HOVERS.has(nextState?.type)) this.render();
  },

  updateCursor() {
    if (!this.canvas) return;
    // A plan question open: the canvas only pans (G34).
    if (this.questionView) {
      this.setCursor(this.questionPan ? 'grabbing' : 'grab');
      return;
    }
    if (this.mode !== MODE_SELECT) {
      this.setCursor('crosshair');
      return;
    }
    // A locked canvas only opens elements: the pointing hand where a double-click does something
    // (`lockedCursor`), the arrow elsewhere (C1, 2026-11-26; was V1's grab).
    if (this.readOnly) {
      this.setCursor(this.lockedHover || 'default');
      return;
    }
    // A Floor canvas and the plan page open the room of anything inside it (2026-11-22).
    const opens = !this.controller?.scope?.roomId;
    this.setCursor(
      this.gestureRunning()
        ? dragCursor(this.pressCursor)
        : hoverCursor(this.hoverState, getCapabilities(this.controller), { opens })
    );
  },

  /** The pinned wall's badge at `point`, if any (drawn by `drawCornerControls`). */
  findPinBadge(point) {
    return (
      (this.pinBadges || []).find(
        (badge) => distance(badge.point, point) <= this.px(PIN_BADGE_RADIUS)
      ) || null
    );
  },

  /**
   * Shows or hides the plan's tooltip for a pinned wall's badge: the text and the badge's box, from
   * the canvas's top left.
   */
  announcePinTip(badge) {
    let detail = null;
    if (badge) {
      const x = badge.point.x * this.zoomLevel + this.panOffset.x;
      const y = badge.point.y * this.zoomLevel + this.panOffset.y;
      const r = PIN_BADGE_RADIUS;
      detail = {
        text: planText('plan.wall.pinned'),
        box: { left: x - r, right: x + r, top: y - r, bottom: y + r, width: 2 * r, height: 2 * r },
      };
    }
    this.tell('tooltip', detail);
  },

  /** Whether a drag of a room, corner, wall, column, beam or opening is running. */
  gestureRunning() {
    return Boolean(
      this.dragState ||
        this.cornerDragState ||
        this.wallDragState ||
        this.columnDragState ||
        this.columnCornerState ||
        this.beamDragState ||
        this.openingDragState
    );
  },

  /** Whether the gesture under way has moved something (a drag or a resize, not a click). */
  gestureMoved() {
    return [
      this.dragState,
      this.cornerDragState,
      this.wallDragState,
      this.columnDragState,
      this.columnCornerState,
      this.beamDragState,
      this.openingDragState,
    ].some((state) => state?.moved);
  },
};
