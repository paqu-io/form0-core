/**
 * Front in the plan's view, in the plan's place: a wall seen from inside its room, from core's front
 * view (`controller.frontView`). It edits nothing. A room's entry steps through its walls, a wall's
 * and an element's show theirs (`../front/front-rows.js`). Its zoom is its own, so the plan keeps
 * its. The web page draws its own over the canvas (form0-react) and doesn't turn this one on.
 */
import { FRONT_FIT, frontCentre, frontZoomed, isFrontFit } from '../front/front-camera.js';
import { frontChains } from '../front/front-chains.js';
import { drawFrontLengths } from '../front/front-draw-lengths.js';
import { drawFrontMap, frontMapAt } from '../front/front-draw-map.js';
import { drawFrontShapes, frontParts } from '../front/front-draw.js';
import { FRONT_MAP } from '../front/front-map.js';
import { glideFront, settleFront, slideFront } from '../front/front-motion.js';
import {
  frontArea,
  frontData,
  frontFormat,
  frontPlace,
  frontState,
  frontSteps,
  frontSubject,
  frontUnit,
  frontWallId,
} from '../front/front-place.js';
import { frontNext, frontShows, frontStart } from '../front/front-rows.js';
import { frontShapes } from '../front/front-shapes.js';
import { MODE_SELECT } from './modes.js';

export const FRONT_METHODS = {
  /**
   * Shows Front in the plan's place, where what is open has it: a room, a wall, a door, a window, a
   * wall beam or a band. In a room it starts from the wall selected, or the one what is selected is
   * on.
   * @returns {boolean} false where there is no Front
   */
  showFront() {
    if (this.front.on) return this.frontShown();
    if (!frontWallId(this)) return false;
    if (this.touch) this.touchCancel();
    else if (this.activePointerId != null) this.giveUpGesture();
    this.hide3d({ atOnce: true });
    // What is typed is given up with its tool.
    this.setTool(MODE_SELECT);
    this.front.wallId = frontStart(this, this.controller.scope?.roomId, this.selection);
    this.front.on = true;
    this.notifyZoomChange();
    this.render();
    return this.frontShown();
  },

  /** Shows the plan again, as it was left, in Front's or in 3D's place. */
  showPlan() {
    this.hide3d();
    if (!this.front.on) return;
    settleFront(this);
    Object.assign(this.front, { on: false, press: null, slide: 0, place: null });
    this.notifyZoomChange();
    this.render();
  },

  /**
   * How a frontend's screen lays Front out: the `margin` around the wall, `{ left, right, top,
   * bottom }`, clear of what stands over it, the heights' own room added beside the wall; `lengths`,
   * whether they show; `heights`: 'both', or 'left' without the partial heights, on a narrow screen;
   * `map`, where the small map stands, `{ left, bottom }`, or null for none. In screen pixels.
   * @param {{ margin?: object, lengths?: boolean, heights?: 'both' | 'left', map?: object | null }}
   *   layout
   */
  setFrontLayout(layout) {
    const next = { ...this.front.layout, ...layout };
    if (JSON.stringify(next) === JSON.stringify(this.front.layout)) return;
    const change = () => {
      this.front.layout = next;
    };
    if (this.frontShown()) glideFront(this, change);
    else change();
  },

  /** The room's wall `by` further than the one shown (-1: the one before), sliding in. */
  stepFront(by) {
    settleFront(this);
    if (!this.frontShown()) return;
    const { rows, faceId } = frontData(this, frontWallId(this));
    if (!frontSteps(this, { rows }).length) return;
    const next = frontNext(rows, faceId, by);
    const arrived = () => this.showFrontWall(next);
    // Looked at closely, the walls don't fit side by side.
    if (isFrontFit(this.front.camera)) slideFront(this, Math.sign(by), arrived);
    else arrived();
  },

  /** Shows one of the room's walls, in the middle at the zoom there is, and selects it. */
  showFrontWall(wallId) {
    this.front.wallId = wallId;
    this.front.camera = { zoom: this.front.camera.zoom, pan: FRONT_FIT.pan };
    if (!this.pickElement({ collection: 'walls', id: wallId })) this.render();
  },

  /** Whether Front is what is drawn: a plan question takes the plan. */
  frontShown() {
    return this.front.on && !this.questionView && Boolean(frontData(this, frontWallId(this)));
  },

  /** Closed with what it was open for, and nothing kept. */
  leaveFront() {
    settleFront(this);
    const { layout } = this.front;
    this.front = { ...frontState(), layout };
  },

  /** Tells whether there is Front, and which wall it shows (`reports.js`). */
  reportFront() {
    if (this.controller?.previewView) return;
    const { on, wallId } = this.front;
    const { scope } = this.controller || {};
    const now = [this.walls, this.focus, this.questionView, on, wallId, scope?.roomId];
    if (this.frontFollowed?.every((value, index) => value === now[index])) return;
    this.frontFollowed = now;
    const shownId = frontWallId(this);
    const shown = this.frontShown();
    const data = shown ? frontData(this, shownId) : null;
    const rows = frontSteps(this, data);
    this.tellIfNew('front', {
      available: Boolean(shownId),
      shown,
      wall: data?.pieces.find((piece) => piece.shown)?.label || '',
      index: shown
        ? Math.max(
            0,
            rows.findIndex((row) => row.faceId === shownId)
          ) + 1
        : 0,
      total: shown ? rows.length || 1 : 0,
    });
  },

  /** Whether Front shows the element of a row (an index path). */
  frontShowsRow(indexPath) {
    return this.frontShown() && frontShows(frontData(this, frontWallId(this)), indexPath);
  },

  fitFront() {
    if (!isFrontFit(this.front.camera))
      glideFront(this, () => {
        this.front.camera = FRONT_FIT;
      });
    this.notifyZoomChange();
    return true;
  },

  /** Zooms by `factor` about a point of the screen, or about the middle. */
  zoomFront(factor, point = null) {
    settleFront(this);
    const { box, margin } = frontArea(this);
    const centre = frontCentre(box, margin);
    const unit = frontUnit(this);
    const offset = point
      ? { x: point.x / unit - centre.x, y: point.y / unit - centre.y }
      : { x: 0, y: 0 };
    this.front.camera = frontZoomed(this.front.camera, factor, offset);
    this.notifyZoomChange();
    this.render();
  },

  /** One wall, `aside` screen pixels from its place. */
  drawFrontWall(data, aside) {
    const { ctx, front } = this;
    const unit = frontUnit(this);
    const scale = unit * (this.pixelRatio || 1);
    ctx.setTransform(scale, 0, 0, scale, aside * (this.pixelRatio || 1), 0);
    const place = frontPlace(this, data);
    const subject = frontSubject(this);
    const shapes = frontShapes(data, place, {
      selection: this.selection,
      markers: this.findingMarkers,
      subject,
      windowSwing: this.windowSwing,
    });
    drawFrontShapes(ctx, shapes, this.planTheme);
    const { lengths, heights } = front.layout;
    if (lengths) {
      const chains = frontChains(data, place, frontFormat(this), subject);
      drawFrontLengths(ctx, chains, { theme: this.planTheme, heights });
    }
    return { place, shapes };
  },

  /** Front in the plan's place, on a canvas just cleared. */
  drawFront() {
    const { ctx, front } = this;
    const ratio = this.pixelRatio || 1;
    const { width, height } = this.getViewSize();
    const data = frontData(this, frontWallId(this));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = this.planTheme.ground;
    ctx.fillRect(0, 0, width, height);
    if (front.slide) {
      const by = front.slide < 0 ? 1 : -1;
      const next = frontData(this, frontNext(data.rows, data.faceId, by));
      if (next) this.drawFrontWall(next, front.slide + by * width);
    }
    Object.assign(front, this.drawFrontWall(data, front.slide));
    const map = this.frontMapPlace();
    if (map) {
      ctx.setTransform(ratio, 0, 0, ratio, map.x * ratio, map.y * ratio);
      drawFrontMap(ctx, data.map, this.planTheme);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.tell('openingFlips', null);
  },

  /** Where the small map's card starts, or null without it. */
  frontMapPlace() {
    const { map } = this.front.layout;
    return map && { x: map.left, y: this.getOpenSize().height - map.bottom - FRONT_MAP.height };
  },

  /** What a press on the small map means (`frontMapAt`), null off it. */
  frontMapPress(point) {
    const card = this.frontMapPlace();
    if (!card) return null;
    const { map } = frontData(this, frontWallId(this));
    return frontMapAt(map, { x: point.x - card.x, y: point.y - card.y });
  },

  /**
   * The part at a point of the screen: the one there, else with `reach` (screen pixels) the nearest
   * on the wall, each at least that wide around its middle; else the wall there, or null.
   */
  frontPartAt(point, reach = 0) {
    const { shapes } = this.front;
    if (!shapes) return null;
    const unit = frontUnit(this);
    const at = { x: point.x / unit, y: point.y / unit };
    const gap = ({ x, y, w, h }) =>
      Math.hypot(Math.max(x - at.x, 0, at.x - x - w), Math.max(y - at.y, 0, at.y - y - h));
    const parts = frontParts(shapes).filter((part) => part.ref);
    const isWall = (part) => shapes.pieces.includes(part);
    const [there] = parts.filter((part) => gap(part) === 0);
    if (there && !isWall(there)) return there;
    const [near] = parts
      .filter((part) => !isWall(part) && gap(part) <= reach / unit - Math.min(part.w, part.h) / 2)
      .sort((a, b) => gap(a) - gap(b));
    return near || there || null;
  },
};
