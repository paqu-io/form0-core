/**
 * 3D in the plan's view, in the plan's place: the floor, or the room, that is open, to turn and look
 * at (core's `controller.view3d`). It edits nothing. The solids are drawn by a scene the frontend
 * gives (`setScene`), on a canvas of its own under this one, and this one shows the names over it.
 * The web page has its own over the canvas (form0-react) and doesn't turn this one on.
 */
import { buildingPlan3dCamera } from '../../view-3d/camera.js';
import { coverView } from '../covered.js';
import {
  close3d,
  forget3d,
  glide3d,
  open3d,
  settle3d,
  settlePlan,
} from '../view-3d/view-3d-motion.js';
import { draw3dNames } from '../view-3d/view-3d-names.js';
import { view3dNote } from '../view-3d/view-3d-note.js';
import { view3dBase } from '../view-3d/view-3d-paint.js';
import { data3d, rest3d, view3dState } from '../view-3d/view-3d-place.js';
import { MODE_SELECT } from './modes.js';

export const VIEW_3D_METHODS = {
  /**
   * What draws 3D (`planScene`), once its canvas is there, or null when it is gone: the plan stays
   * until there is one. Another one goes on from where the last one was.
   * @param {{ setView: Function, draw: Function, clear: Function } | null} scene
   */
  setScene(scene) {
    this.scene3d = scene;
    this.sceneLit = Boolean(scene);
    this.in3d.painted = null;
    if (scene && this.view3dShown()) open3d(this);
    else this.render();
  },

  /**
   * Shows 3D in the plan's place: the plan tilts up into it.
   * @returns {boolean} false where there are no rooms to show
   */
  show3d() {
    if (this.in3d.on) return this.view3dShown();
    if (!data3d(this)) return false;
    if (this.touch) this.touchCancel();
    else if (this.activePointerId != null) this.giveUpGesture();
    // What is typed is given up with its tool.
    this.setTool(MODE_SELECT);
    // From Front there is no plan to rise from.
    this.in3d.rises = !this.front.on;
    this.leaveFront();
    this.in3d.on = true;
    if (this.scene3d) open3d(this);
    this.notifyZoomChange();
    this.render();
    return this.view3dShown();
  },

  /** The plan again: it lies flat first, but `atOnce`. */
  hide3d({ atOnce = false } = {}) {
    const { in3d } = this;
    if (!in3d.on) return;
    this.cancel3d();
    in3d.on = false;
    close3d(this);
    if (atOnce) settle3d(this);
    this.notifyZoomChange();
    this.render();
  },

  /**
   * What stands over 3D at the top and the bottom of the part of the screen left to it (`cover`), in
   * screen pixels: it is fitted between them.
   * @param {{ top?: number, bottom?: number }} margin
   */
  set3dMargin({ top = 0, bottom = 0 }) {
    const { margin } = this.in3d;
    if (margin.top === top && margin.bottom === bottom) return;
    glide3d(this, () => {
      this.in3d.margin = { top, bottom };
    });
  },

  /** Whether 3D is what is looked at: a plan question takes the plan. */
  view3dShown() {
    return this.in3d.on && !this.questionView && Boolean(data3d(this));
  },

  /** Whether its picture is in the plan's place, also on the way back to the plan. */
  view3dDrawn() {
    const { on, open } = this.in3d;
    return open && (on ? this.view3dShown() : Boolean(data3d(this)));
  },

  /** Closed with what it was open for, and nothing kept. */
  leave3d() {
    this.cancel3d();
    forget3d(this);
    this.in3d = view3dState(this.in3d.margin);
  },

  /** Tells whether there is 3D, whether it shows, and what it leaves out (`reports.js`). */
  report3d() {
    if (this.controller?.previewView) return;
    const shown = this.view3dShown();
    this.tellIfNew('view3d', {
      available: Boolean(this.rooms.length && this.controller?.semanticSnapshot?.floors?.length),
      shown,
      note: shown ? view3dNote(data3d(this)) : null,
    });
  },

  /** As `cover`, in 3D: the plan under it goes along at once. */
  cover3d(bottom) {
    glide3d(this, () => {
      coverView(this, bottom);
      settlePlan(this);
    });
  },

  fit3d() {
    if (this.in3d.camera || this.in3d.motion)
      glide3d(this, () => {
        this.in3d.camera = null;
      });
    return true;
  },

  /** Zooms by `factor` about a point of the screen, or about the middle. */
  zoom3d(factor, point = null) {
    settle3d(this);
    const { camera, box } = rest3d(this);
    const x = point ? point.x - box.width / 2 : 0;
    const y = point ? point.y - box.top - box.height / 2 : 0;
    this.in3d.camera = buildingPlan3dCamera.zoomed(camera, factor, box.height, x, y);
    this.render();
  },

  /** The scene's picture, from `place` (`{ camera, box }`). */
  paint3d(place) {
    const { scene3d, in3d, planTheme } = this;
    const data = data3d(this);
    if (in3d.painted?.data !== data || in3d.painted.theme !== planTheme) {
      scene3d.setView(data, view3dBase(planTheme));
      in3d.painted = { data, theme: planTheme };
    }
    const { height } = this.getViewSize();
    const { camera, box } = place;
    scene3d.draw(camera, { top: box.top / height, share: box.height / height });
    in3d.last = place;
    this.sceneLit = true;
  },

  /** The plan is drawn: what is left of 3D under it goes, but the picture it opens with. */
  putOut3d() {
    if (!this.sceneLit || !this.scene3d || this.in3d.motion?.waits) return;
    this.sceneLit = false;
    this.scene3d.clear(view3dBase(this.planTheme).ground);
  },

  /** 3D in the plan's place, on a canvas just cleared: only the names are drawn on it. */
  draw3d() {
    const { ctx, planTheme } = this;
    const ratio = this.pixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (this.scene3d) {
      const place = this.in3d.moving || rest3d(this);
      this.paint3d(place);
      draw3dNames(ctx, data3d(this).labels, place, planTheme);
    } else {
      // Its canvas is gone for a moment: the ground, not the plan.
      const { width, height } = this.getViewSize();
      ctx.fillStyle = planTheme.ground;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.notifyZoomChange();
    this.tell('openingFlips', null);
  },
};
