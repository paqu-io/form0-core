/**
 * The plan view's zoom, pan and size, and points between the screen and the plan. Handles and hit
 * distances are in screen pixels: `px()` turns them into canvas units, so they keep their size.
 */
import { BUILDING_PLAN_ZOOM_LIMITS } from '../../interaction.js';
import { FIT_MIN_ZOOM } from '../frame-view.js';
import { FRONT_ZOOM } from '../front/front-camera.js';
import { buildingPlan3dCamera } from '../../view-3d/camera.js';
import { closeQuestion, frameQuestion, openQuestion } from '../question-mode.js';
import { stopViewMotion } from '../view-motion.js';
import { clamp } from './shapes.js';

// The furthest fitting zooms in (250%: a small room doesn't fill the canvas with its walls).
const FIT_MAX_ZOOM = 2.5;
const FIT_MARGIN_PX = 48;

// Zoom configuration
const { min: MIN_ZOOM, max: MAX_ZOOM } = BUILDING_PLAN_ZOOM_LIMITS;

// Multiplicative, so each click is proportionate across the whole zoom range.
const ZOOM_STEP = 1.25;
const ZOOM_WHEEL_SENSITIVITY = 0.002;

export const ZOOM_METHODS = {
  /**
   * Set the zoom level, clamped to valid range.
   * @param {number} level - New zoom level
   * @param {Object} [focalPoint] - Optional point to zoom toward (canvas coordinates)
   */
  setZoom(level, focalPoint = null) {
    stopViewMotion(this);
    const prevZoom = this.zoomLevel;
    const newZoom = clamp(level, this.lowestZoom(), MAX_ZOOM);

    if (newZoom === prevZoom) return;

    // If a focal point is provided, adjust pan to keep that point stationary
    if (focalPoint) {
      // Convert focal point to world coordinates at old zoom
      const worldX = (focalPoint.x - this.panOffset.x) / prevZoom;
      const worldY = (focalPoint.y - this.panOffset.y) / prevZoom;

      // Calculate new pan offset to keep focal point at same screen position
      this.panOffset.x = focalPoint.x - worldX * newZoom;
      this.panOffset.y = focalPoint.y - worldY * newZoom;
    }

    this.zoomLevel = newZoom;
    this.notifyZoomChange();
    this.render();
  },

  /**
   * Zoom in by one step.
   */
  zoomIn() {
    if (this.view3dShown()) return this.zoom3d(buildingPlan3dCamera.ZOOM.step);
    if (this.frontShown()) return this.zoomFront(FRONT_ZOOM.step);
    const center = this.getCanvasCenter();
    this.setZoom(this.zoomLevel * ZOOM_STEP, center);
  },

  /**
   * Zoom out by one step.
   */
  zoomOut() {
    if (this.view3dShown()) return this.zoom3d(1 / buildingPlan3dCamera.ZOOM.step);
    if (this.frontShown()) return this.zoomFront(1 / FRONT_ZOOM.step);
    const center = this.getCanvasCenter();
    this.setZoom(this.zoomLevel / ZOOM_STEP, center);
  },

  /**
   * Reset zoom to 100% and center the view; on Front and in 3D, 100% is the fit.
   */
  resetZoom() {
    if (this.view3dShown()) return void this.fit3d();
    if (this.frontShown()) return void this.fitFront();
    stopViewMotion(this);
    this.zoomLevel = 1;
    this.panOffset = { x: 0, y: 0 };
    this.notifyZoomChange();
    this.render();
  },

  /**
   * Get the center point of the canvas in screen coordinates.
   */
  getCanvasCenter() {
    const { width, height } = this.getOpenSize();
    return { x: width / 2, y: height / 2 };
  },

  /** The furthest it zooms out: the shared limit, or until the whole plan is in sight. */
  lowestZoom() {
    return Math.min(MIN_ZOOM, this.fittedView()?.zoom ?? MIN_ZOOM);
  },

  notifyZoomChange() {
    const { on, last, camera } = this.in3d;
    if (on)
      this.tell('zoom', camera || last ? buildingPlan3dCamera.zoomOf(camera || last.camera) : 1);
    else this.tell('zoom', this.front.on ? this.front.camera.zoom : this.zoomLevel);
  },

  /** The mouse wheel turned by `deltaY` over `focalPoint`, in screen pixels: zooms there. */
  wheelZoom(focalPoint, deltaY) {
    const factor = Math.exp(-deltaY * ZOOM_WHEEL_SENSITIVITY);
    if (this.view3dShown()) return this.zoom3d(factor, focalPoint);
    if (this.frontShown()) return this.zoomFront(factor, focalPoint);
    // Calculate zoom delta (negative deltaY = zoom in)
    const delta = -deltaY * ZOOM_WHEEL_SENSITIVITY;
    const newZoom = this.zoomLevel * (1 + delta);

    this.setZoom(newZoom, focalPoint);
  },

  /** Fits what is shown, the plan, Front or 3D, to the view. */
  fit() {
    if (this.view3dShown()) return this.fit3d();
    return this.frontShown() ? this.fitFront() : this.fitPlan();
  },

  /**
   * Fits the view to the rooms in scope (the floor's rooms, or the room an entry is about), with
   * a margin, zooming in no further than FIT_MAX_ZOOM; a wide floor on a small screen, too.
   * @returns {boolean} false when there is nothing to fit or the canvas has no size yet
   */
  fitPlan({ render = true } = {}) {
    stopViewMotion(this);
    const fitted = this.fittedView();
    if (!fitted) return false;
    this.zoomLevel = fitted.zoom;
    this.panOffset = fitted.pan;
    // Fitted to the part in sight: to all of it once nothing covers it any more (`covered.js`).
    if (this.covered) this.uncovered = { back: null, shown: fitted };
    this.notifyZoomChange();
    if (render) this.render();
    return true;
  },

  /** The view that fits, `{ zoom, pan }`, or null (`fit`). */
  fittedView() {
    const inScope = (this.rooms || []).filter((room) => room && !room.isDimmed);
    const rooms = inScope.length ? inScope : this.rooms || [];
    const roomPoints = rooms.flatMap((room) => {
      if (room.vertices?.length) return room.vertices;
      const rect = room.rect;
      return rect
        ? [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.width, y: rect.y + rect.height },
          ]
        : [];
    });
    // An empty floor fits to the floor below once it shows (F2): where its rooms will go.
    const points = roomPoints.length
      ? roomPoints
      : [
          ...(this.shownFloorBelow()?.walls || []),
          ...(this.shownFloorBelow()?.columns || []),
        ].flat();
    const { width, height } = this.getOpenSize();
    if (!points.length || !(width > 0) || !(height > 0)) return null;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(Math.max(...xs) - minX, 1);
    const spanY = Math.max(Math.max(...ys) - minY, 1);
    const zoom = clamp(
      Math.min((width - 2 * FIT_MARGIN_PX) / spanX, (height - 2 * FIT_MARGIN_PX) / spanY),
      FIT_MIN_ZOOM,
      FIT_MAX_ZOOM
    );
    const pan = {
      x: width / 2 - (minX + spanX / 2) * zoom,
      y: height / 2 - (minY + spanY / 2) * zoom,
    };
    return { zoom, pan };
  },

  /**
   * Sizes the canvas to its box, in CSS pixels. The bitmap has one pixel per screen pixel
   * (`pixelRatio`), so lines and text stay sharp on high-density screens; positions, pan and zoom
   * stay in CSS pixels.
   */
  setSize(width, height, pixelRatio = 1) {
    this.pixelRatio = pixelRatio;
    this.viewWidth = width;
    this.viewHeight = height;
    this.canvas.width = Math.round(width * pixelRatio);
    this.canvas.height = Math.round(height * pixelRatio);
    if (this.fitPending && this.fitPlan({ render: false })) this.fitPending = false;
    this.render();
  },

  /** Screen pixels in canvas units: handles and hit distances keep their size at any zoom. */
  px(value) {
    return value / (this.zoomLevel || 1);
  },

  /** The canvas box in CSS pixels (the bitmap is larger on high-density screens). */
  getViewSize() {
    return {
      width: this.viewWidth ?? this.canvas.width,
      height: this.viewHeight ?? this.canvas.height,
    };
  },

  /** The part of it nothing of the frontend's covers (`cover`). */
  getOpenSize() {
    const { width, height } = this.getViewSize();
    return { width, height: Math.max(0, height - (this.covered || 0)) };
  },

  /** Where a pointer (`gestures.js`) is on the plan: its screen point without the pan and zoom. */
  getCanvasPoint(event) {
    return {
      x: (event.x - this.panOffset.x) / this.zoomLevel,
      y: (event.y - this.panOffset.y) / this.zoomLevel,
    };
  },

  /**
   * Convert world coordinates to screen coordinates.
   */
  worldToScreen(worldPoint) {
    return {
      x: worldPoint.x * this.zoomLevel + this.panOffset.x,
      y: worldPoint.y * this.zoomLevel + this.panOffset.y,
    };
  },

  /**
   * Calculate the visible world bounds based on canvas size, zoom, and pan.
   */
  getVisibleWorldBounds() {
    const { width, height } = this.getViewSize();
    return {
      minX: -this.panOffset.x / this.zoomLevel,
      minY: -this.panOffset.y / this.zoomLevel,
      maxX: (width - this.panOffset.x) / this.zoomLevel,
      maxY: (height - this.panOffset.y) / this.zoomLevel,
    };
  },

  stopEdgePan() {
    if (this.edgePanFrame != null) this.cancelFrame(this.edgePanFrame);
    this.edgePanFrame = null;
    this.edgePanEvent = null;
  },

  /** While a drag is held near the canvas's edge, the view pans there, a frame at a time. */
  queueEdgePan(event) {
    if (!this.controller?.interaction || this.activePointerId == null) return;
    this.edgePanEvent = event;
    if (this.edgePanFrame != null) return;
    const tick = (now) => {
      this.edgePanFrame = null;
      const latest = this.edgePanEvent;
      if (!latest || this.activePointerId == null) return;
      if (
        !this.isPanning &&
        !this.panGesture &&
        (this.dragState?.moved || this.wallDragState?.moved || this.roomDraft || this.wallDraft)
      ) {
        const delta = this.controller.interaction.edgePan(
          { x: latest.x, y: latest.y },
          this.getOpenSize(),
          now
        );
        if (delta.x || delta.y) {
          this.panOffset.x += delta.x;
          this.panOffset.y += delta.y;
          this.pendingMove = latest;
          this.flushPointerMove();
        }
      }
      this.edgePanFrame = this.nextFrame(tick);
    };
    this.edgePanFrame = this.nextFrame(tick);
  },

  /** A plan question opens on the canvas (G34, `question-mode.js`). */
  openQuestion() {
    openQuestion(this);
  },

  /** Pans what the open question names above its card, `inset` screen pixels tall. */
  frameQuestion(inset) {
    frameQuestion(this, inset);
  },

  /** The question is answered: the view and the selection as they were. */
  closeQuestion() {
    closeQuestion(this);
  },
};
