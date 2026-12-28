/**
 * Front in the plan's view (`view/front.js`): what it keeps, which wall it shows, and where that
 * stands on the screen, following a glide while one runs.
 */
import { formatLength } from '../draw/dimensions.js';
import { FRONT_FIT, frontTransform } from './front-camera.js';
import { heightsWidth, levelsWidth } from './front-chains.js';
import { FRONT_MAP } from './front-map.js';
import { frontAbout, frontStart, frontWallOf } from './front-rows.js';

/**
 * How Front is laid out until the frontend says otherwise (`setFrontLayout`): about as on form0's web
 * page, the wall clear of the small map.
 */
export const FRONT_LAYOUT = Object.freeze({
  margin: Object.freeze({ left: 107, right: 15, top: 48, bottom: 136 }),
  lengths: true,
  heights: 'both',
  map: Object.freeze({ left: FRONT_MAP.left, bottom: FRONT_MAP.bottom }),
});

/** What the view keeps of Front. */
export const frontState = () => ({
  on: false,
  // The wall a room's entry has stepped to.
  wallId: null,
  camera: FRONT_FIT,
  layout: FRONT_LAYOUT,
  // How far the wall is pushed aside, in screen pixels: the next one comes in beside it.
  slide: 0,
  // Where it was drawn last, `{ scale, left, floor }`, and what was drawn.
  place: null,
  shapes: null,
  // A move of its own: from where, and how far it is.
  glide: null,
  motion: null,
  // The fingers down (`view/front-touch.js`).
  press: null,
  // Core's front views of the plan as it is, by wall.
  views: new Map(),
});

const planScope = (view) => view.controller?.scope;

/** The wall row Front shows, or would: null where there is no Front. */
export function frontWallId(view) {
  const about = view.controller?.semanticSnapshot && frontAbout(view.focus, planScope(view));
  if (!about) return null;
  if (about.wallId) return about.wallId;
  if (about.element) return frontWallOf(view, about.element);
  const { wallId } = view.front;
  const there = view.walls.some((wall) => wall.id === wallId && wall.roomId === about.roomId);
  // One that is gone (undone, removed): back to the first.
  return there ? wallId : frontStart(view, about.roomId, null);
}

/** Core's front view of a wall, worked out once for the plan as it is. */
export function frontData(view, wallId) {
  const { views } = view.front;
  if (!wallId) return null;
  if (!views.has(wallId)) views.set(wallId, view.controller.frontView(wallId));
  return views.get(wallId);
}

/** The room's walls to step through, `{ faceId, label }` each; none where Front doesn't step. */
export function frontSteps(view, data) {
  const steps = Boolean(frontAbout(view.focus, planScope(view))?.roomId);
  return steps && data?.rows?.length > 1 ? data.rows : [];
}

/** The element an entry is about, drawn in the accent colour, with its name. */
export function frontSubject(view) {
  const element = frontAbout(view.focus, planScope(view))?.element;
  if (!element) return null;
  const entry = view[element.collection].find(({ id }) => id === element.id);
  return { collection: element.collection, id: element.id, name: entry?.displayLabel || '' };
}

/** A length as the plan writes it. */
export const frontFormat = (view) => (metres) => formatLength(metres, view.presentation);

/** Screen pixels in one of the layout's: larger, everything written is larger. */
export const frontUnit = (view) => view.lengthScale || 1;

/** The drawing area: the part of the view nothing covers, less its margins, in the layout's px. */
export function frontArea(view) {
  const unit = frontUnit(view);
  const { width, height } = view.getOpenSize();
  const { margin, lengths, heights } = view.front.layout;
  const format = frontFormat(view);
  return {
    box: { width: width / unit, height: height / unit },
    margin: {
      top: margin.top / unit,
      bottom: margin.bottom / unit,
      left: margin.left / unit + (lengths ? levelsWidth(format) : 0),
      right: margin.right / unit + (lengths && heights === 'both' ? heightsWidth(format) : 0),
    },
  };
}

/** Where a wall stands now, in the layout's px: `scale`, `x` and `y` of metres (`frontTransform`). */
export function frontPlace(view, data) {
  const { box, margin } = frontArea(view);
  const { camera, glide } = view.front;
  const to = frontTransform(data, box, camera, margin);
  let [scale, left, floor] = [to.scale, to.x(0), to.y(0)];
  if (glide) {
    // Each point of the wall in a straight line.
    const between = (a, b) => a + (b - a) * glide.share;
    scale = between(glide.from.scale, scale);
    left = between(glide.from.left, left);
    floor = between(glide.from.floor, floor);
  }
  return {
    scale,
    left,
    floor,
    x: (metres) => left + metres * scale,
    y: (metres) => floor - metres * scale,
  };
}
