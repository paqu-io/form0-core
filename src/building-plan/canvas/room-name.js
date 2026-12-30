import { LEAST_UNCUT, buildingPlanLabelPlaces } from '../label-placement.js';
import { PILL_HEIGHT } from './draw/dimension-layout.js';
import { lengthPixel } from './length-pills.js';

/**
 * A room's name clear of the lengths shown in it (agreed 2026-12-29): in its own place unless a
 * length covers it, else in the nearest place to the room's middle where nothing does, or where the
 * least does. Looked for at rest only: while something is dragged, typed, or the view moves, the name stays where it was put,
 * since looking for a name's place slowed the drags before (2026-12-26).
 */

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */

// The name keeps this far from what it goes clear of, in screen pixels.
const CLEAR = 4;
const SCALES = [1, 0.85, LEAST_UNCUT];

/**
 * @param {object} view the plan's view, while it draws (`lengthsLaid`)
 * @param {{ id: string }} room
 * @param {{ outline: Point[], placement: { x: number, y: number, scale: number, text: string },
 *   badge: { width: number, height: number } }} name `placement`: its own place, by
 *   `buildingPlanFittedLabel`; `badge`: its size at full scale
 * @returns {{ x: number, y: number, scale: number, text: string }}
 */
export function clearOfLengths(view, room, { outline, placement, badge }) {
  const { lengthsLaid } = view;
  const moved = view.nameMoved?.roomId === room.id ? view.nameMoved : null;
  if (!lengthsLaid) return placement;
  const there = () => {
    const at = {
      ...placement,
      x: placement.x + moved.x,
      y: placement.y + moved.y,
      scale: Math.min(placement.scale, moved.scale),
    };
    return buildingPlanLabelPlaces(outline, badge).fitsAt(at, at.scale) ? at : null;
  };
  if (!atRest(view, lengthsLaid)) return (moved && there()) || placement;
  const place = lengthsLaid.roomId === room.id ? search() : placement;
  if (place !== placement)
    view.nameMoved = {
      roomId: room.id,
      x: place.x - placement.x,
      y: place.y - placement.y,
      scale: place.scale,
    };
  else if (moved) view.nameMoved = null;
  return place;

  function search() {
    const lengths = lengthsIn(lengthsLaid, lengthPixel(view));
    const gap = view.px(CLEAR);
    const isClear = (covers, at, scale) => !coveredBy(covers, boxAt(at, badge, scale), gap);
    if (isClear(lengths, placement, placement.scale)) return placement;
    // Where it was put last, while that is clear: it doesn't go about as other walls are selected.
    const last = moved && there();
    if (last && isClear(lengths, last, last.scale)) return last;
    const key = JSON.stringify([placement, badge, lengths]);
    if (view.nameSearched?.key === key) return view.nameSearched.place || placement;
    const place = searched(withElements(view, room.id, lengths), isClear);
    view.nameSearched = { key, place };
    return place || placement;
  }

  // Clear of everything, smaller if need be; else off the values and names, a line through it at
  // most; else where it covers the least of them, as the lengths' own values do (S11).
  function searched(covers, isClear) {
    const { points, fitsAt } = buildingPlanLabelPlaces(outline, badge);
    const { scale: full } = placement;
    const scales = [full, ...SCALES.filter((scale) => scale < full)];
    const off = { boxes: covers.boxes, lines: [] };
    for (const kept of [covers, off])
      for (const scale of scales) {
        const at = points().find((point) => isClear(kept, point, scale) && fitsAt(point, scale));
        if (at) return { ...placement, x: at.x, y: at.y, scale };
      }
    const scale = scales.at(-1);
    const best = points()
      .filter((point) => fitsAt(point, scale))
      .reduce(
        (least, { x, y }) => {
          const covered = areaCovered(off.boxes, boxAt({ x, y }, badge, scale));
          return covered < least.covered ? { x, y, covered } : least;
        },
        { covered: Infinity }
      );
    return best.covered < Infinity ? { ...placement, x: best.x, y: best.y, scale } : null;
  }
}

const boxAt = ({ x, y }, { width, height }, scale) => {
  const [w, h] = [(width * scale) / 2, (height * scale) / 2];
  return { x0: x - w, x1: x + w, y0: y - h, y1: y + h };
};

const areaCovered = (boxes, box) =>
  boxes.reduce((sum, b) => {
    const wide = Math.min(b.x1, box.x1) - Math.max(b.x0, box.x0);
    const high = Math.min(b.y1, box.y1) - Math.max(b.y0, box.y0);
    return wide > 0 && high > 0 ? sum + wide * high : sum;
  }, 0);

// Nothing dragged, typed or moving, and the lengths are the room's own.
const atRest = (view, { gesture }) =>
  !gesture &&
  !view.gestureRunning() &&
  !view.touch &&
  !view.lengthEdit &&
  !view.splitEdit &&
  !view.drawEdit &&
  !view.isMoving();

/** The lengths' pills, as boxes, and their lines. */
function lengthsIn({ lines, spots }, pixel) {
  const boxes = lines.map(({ angle, width }, index) => {
    const { centre } = spots[index];
    const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
    const x = ((cos * width + sin * PILL_HEIGHT) / 2) * pixel;
    const y = ((sin * width + cos * PILL_HEIGHT) / 2) * pixel;
    return { x0: centre.x - x, x1: centre.x + x, y0: centre.y - y, y1: centre.y + y };
  });
  return { boxes, lines: lines.map(({ a, b }) => [a, b]) };
}

/** The room's elements and their names too: the name doesn't leave a length for a column. */
function withElements(view, roomId, { boxes, lines }) {
  const here = (collection) => (view[collection] || []).filter((entry) => entry.roomId === roomId);
  const rects = [
    ...here('columns').map((column) => column._renderRect),
    ...['walls', 'doors', 'windows', 'columns', 'beams'].flatMap((collection) =>
      here(collection).map((entry) => entry._labelRect)
    ),
  ].filter(Boolean);
  const runs = [...here('walls').filter((wall) => wall.sidePoints), ...here('beams')]
    .filter((entry) => entry._renderStart && entry._renderEnd)
    .map((entry) => [entry._renderStart, entry._renderEnd]);
  return {
    boxes: [
      ...boxes,
      ...rects.map(({ x, y, width, height }) => ({ x0: x, y0: y, x1: x + width, y1: y + height })),
    ],
    lines: [...lines, ...runs],
  };
}

function coveredBy({ boxes, lines }, box, gap) {
  const wide = { x0: box.x0 - gap, y0: box.y0 - gap, x1: box.x1 + gap, y1: box.y1 + gap };
  return (
    boxes.some((b) => b.x0 < wide.x1 && b.x1 > wide.x0 && b.y0 < wide.y1 && b.y1 > wide.y0) ||
    lines.some(([a, b]) => crosses(a, b, wide))
  );
}

/** Whether a segment enters a box: the part of it between each pair of sides, narrowed. */
function crosses(a, b, box) {
  let [from, to] = [0, 1];
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, box.x0, box.x1],
    [a.y, b.y - a.y, box.y0, box.y1],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const [p, q] = [(low - start) / delta, (high - start) / delta];
    from = Math.max(from, Math.min(p, q));
    to = Math.min(to, Math.max(p, q));
  }
  return from < to;
}
