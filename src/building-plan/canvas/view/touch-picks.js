/**
 * What a finger means on the plan (`touch.js`). A fingertip covers about 44 points: a tap takes what
 * is right under it as a click does, else the nearest element that far around; a drag takes hold of
 * the selected element, by the nearest of its handles or by its body, else of a corner drawn.
 */
import { columnCornerHandles } from '../column-corners.js';
import { hitAt } from '../canvas-selection.js';
import { lengthPixel, typeablePillAt } from '../length-pills.js';
import { selectedId, shownEntry } from '../selected.js';
import { litWallPoints, pickWall } from '../wall-pick.js';
import { cornerKey } from './corners.js';
import { distance, pointInRect, pointInRoom, pointToSegmentDistance } from './shapes.js';

/** Half a finger's width: how far from what it means it may press, in screen pixels. */
export const FINGER_REACH = 22;
// Around the selected element's body, less: a drag beside it moves the view.
const BODY_REACH = 16;
// A split point is small, and on its wall; a length's value has the plan around it.
const CUT_REACH = 14;
const PILL_REACH = 12;
// The nearest element: looked for this far, then further, up to the whole reach.
const RINGS = [0.4, 0.6, 0.8, 1];

/** A finger's reach at `point`, in screen pixels: in a small room its middle third stays the room's. */
function reachAt(view, point, reach = FINGER_REACH) {
  const rect = view.findRoomAtPoint(point)?.rect;
  if (!rect) return reach;
  return Math.min(reach, (Math.min(rect.width, rect.height) * view.zoomLevel) / 3);
}

/**
 * The element a tap at `point` means, or null: what a click there takes, else, unless the finger is
 * on the room's name, the nearest around it.
 * @returns {{ collection: string, id: string, roomId: string | null } | null}
 */
export function tapUnderFinger(view, point) {
  const cut = cutUnderFinger(view, point);
  if (cut) return cut;
  const hit = hitAt(view, point);
  if (hit && hit.collection !== 'rooms') return hit;
  const name = shownEntry(view, hit)?._labelRect;
  if (name && pointInRect(point, name)) return hit;
  const reach = reachAt(view, point);
  for (const ring of RINGS) {
    const near = hitAt(view, point, reach * ring);
    if (near && near.collection !== 'rooms') return near;
  }
  return hit;
}

/** The split point a tap means, where walls can be split and joined. */
function cutUnderFinger(view, point) {
  if (!view.cutAllowed()) return null;
  const roomId = view.controller?.scope?.roomId;
  const [nearest] = (view.editingCuts || [])
    .filter((cut) => cut.roomId === roomId)
    .map((cut) => ({ cut, gap: distance(cut.point, point) }))
    .filter(({ gap }) => gap <= view.px(CUT_REACH))
    .sort((a, b) => a.gap - b.gap);
  return nearest ? { collection: 'cuts', id: nearest.cut.id, roomId } : null;
}

/**
 * Where a tap on a length presses: on the value it is near, unless an element is right under the
 * finger; the tap's own place otherwise.
 */
export function aimAtLength(view, point) {
  if (typeablePillAt(view.lengthPills, point, lengthPixel(view))) return point;
  const hit = hitAt(view, point);
  if (hit && hit.collection !== 'rooms') return point;
  const near = (view.lengthPills || [])
    .filter((pill) => pill.dimension?.ends)
    .map((pill) => ({ pill, gap: gapToPill(pill, point, lengthPixel(view)) }))
    .filter(({ gap }) => gap <= view.px(PILL_REACH))
    .sort((a, b) => a.gap - b.gap)[0];
  return near ? { ...near.pill.centre } : point;
}

/** How far a point is from a pill's edge, in canvas units; the pill's sizes are screen pixels. */
function gapToPill({ centre, angle = 0, width, height }, point, pixel) {
  const [dx, dy] = [point.x - centre.x, point.y - centre.y];
  const along = Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) - (width * pixel) / 2;
  const across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle)) - (height * pixel) / 2;
  return Math.hypot(Math.max(along, 0), Math.max(across, 0));
}

// What is typed takes hold of a finger a little further off: nothing else there does.
const TYPED_REACH = 30;
// How far along the arrow of a typed wall a finger may take it, in screen pixels (`drawHeading`).
const HEADING_REACH = 44;

/**
 * Whether a drag from `point` moves what is being typed: a split's mark, an end of what is drawn.
 * Any other drag moves the view, so what is typed can be looked at closely.
 */
export function grabsTyped(view, point) {
  const { splitEdit, drawEdit } = view;
  let handles = [];
  if (splitEdit) handles = [splitEdit.point];
  else if (drawEdit?.corner) handles = [drawEdit.far];
  else if (drawEdit) {
    const { start, end, toward } = drawEdit;
    const length = distance(start, toward) || 1;
    const along = view.px(HEADING_REACH) / length;
    handles = [
      end,
      { x: start.x + (toward.x - start.x) * along, y: start.y + (toward.y - start.y) * along },
    ];
  }
  return handles.some((at) => at && distance(at, point) <= view.px(TYPED_REACH));
}

/** Whether a finger at `point` is on a wall, or beside one as near as it can tell. */
export function besideWall(view, point) {
  const room = view.controller?.scope?.roomId || null;
  return Boolean(pickWall(view, point, room, reachAt(view, point)));
}

/** A finger's event, moved onto the wall it is beside, for the tools that act on one. */
export function aimAtWall(view, event) {
  const point = view.getCanvasPoint(event);
  const room = view.controller?.scope?.roomId || null;
  const hit = pickWall(view, point, room, reachAt(view, point));
  if (!hit || hit.onName) return event;
  return { ...event, ...view.worldToScreen(hit.closestPoint) };
}

/** The nearest of `handles` to a finger at `point`, if it reaches one. */
function nearestHandle(view, point, handles) {
  const reach = view.px(reachAt(view, point));
  const [nearest] = handles
    .map((handle) => ({ ...handle, gap: distance(point, handle.at) }))
    .filter(({ gap }) => gap <= reach)
    .sort((a, b) => a.gap - b.gap);
  return nearest || null;
}

/**
 * What a drag from `point` takes hold of: the selected element, else one of the corners drawn,
 * which need no tap first (decided 2026-12-28); or null, and it moves the view.
 * @returns {{ at?: { x: number, y: number }, key?: string, start: () => void } | null} `at`, a
 *   handle's middle; `key`, the handle to draw held (`isHot`); `start`, the press that starts it
 */
export function grabUnderFinger(view, point, caps) {
  return grabSelected(view, point, caps) || nearestHandle(view, point, cornerGrabs(view));
}

function grabSelected(view, point, caps) {
  const entry = shownEntry(view, view.selection);
  const grabsOf = GRABS[view.selection?.collection];
  if (!entry || entry.isDimmed || !grabsOf) return null;
  const { handles = [], middle, body } = grabsOf(view, entry, caps);
  // A handle a finger can't tell from the element's middle leaves the drag to move it: zoom in.
  const apart = ({ at }) => !middle || distance(at, middle) >= view.px(FINGER_REACH);
  const nearest = nearestHandle(
    view,
    point,
    handles.filter((handle) => handle.moves || apart(handle))
  );
  if (nearest) return nearest;
  return body?.(view.px(reachAt(view, point, BODY_REACH)), point) || null;
}

/** A room's corner under a wall's end or on its own, as a handle; null where none can be dragged. */
function cornerGrab(view, point) {
  const corner = view.cornerAt(point);
  if (!corner) return null;
  const at = corner.point;
  return { at, key: cornerKey(corner), start: () => view.pressRoomCorner(at) };
}

/** The corners drawn, as handles. */
const cornerGrabs = (view) =>
  view
    .shownCorners()
    .map((corner) => cornerGrab(view, corner.point))
    .filter(Boolean);

const onBody = (gap, start) => (reach, point) =>
  gap(point) <= reach ? { start: () => start(point) } : null;

/** What a drag can take of each kind of element: its handles, and its body where it moves. */
const GRABS = {
  rooms: (view, room, caps) => ({
    handles: (view.corners || [])
      .filter((corner) => corner.roomId === room.id)
      .map((corner) => cornerGrab(view, corner.point))
      .filter(Boolean),
    body: caps.canMoveRoom
      ? onBody(
          (point) => (pointInRoom(point, room) ? 0 : Infinity),
          (point) => view.pressRoom(room, point, caps)
        )
      : null,
  }),

  walls: (view, wall, caps) => {
    if (!caps.canMoveStructural) return {};
    const grip = view.wallGrip();
    const line = (entry) => (entry.id === wall.id ? litWallPoints(view, entry) : null);
    const ends = litWallPoints(view, wall).slice(0, 2);
    const endGrab = (at, index) => {
      const key = `wall:${wall.id}:${index === 0 ? 'start' : 'end'}`;
      return { at, key, start: () => view.pressWallHandle(at, caps) };
    };
    return {
      middle: grip?.center,
      handles: [
        ...ends
          .map((at, index) => cornerGrab(view, at) || (caps.canResize ? endGrab(at, index) : null))
          .filter(Boolean),
        ...(grip
          ? [
              {
                at: grip.center,
                key: `grip:${wall.id}`,
                moves: true,
                start: () => view.startWallMove(wall, grip.center),
              },
            ]
          : []),
      ],
      body: (reach, point) =>
        view.findWallNearPoint(point, null, line, reach / view.px(1))
          ? { start: () => view.startWallMove(wall, point) }
          : null,
    };
  },

  // A split point is dragged as the corner it is: it bends its wall.
  cuts: (view, cut) => ({ handles: [cornerGrab(view, cut.point)].filter(Boolean) }),

  doors: (view, door, caps) => openingGrabs(view, door, caps, 'door'),
  windows: (view, window, caps) => openingGrabs(view, window, caps, 'window'),

  columns: (view, column, caps) => {
    const rect = column._renderRect;
    if (!caps.canMoveStructural || !rect) return {};
    const outside = (value, from, size) => Math.max(from - value, value - from - size, 0);
    return {
      middle: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      handles: columnCornerHandles(view).map(({ point: at, key }) => ({
        at,
        key,
        start: () => view.pressColumnCorner(at),
      })),
      body: onBody(
        ({ x, y }) => Math.hypot(outside(x, rect.x, rect.width), outside(y, rect.y, rect.height)),
        (point) => view.pressColumnBody(column, point, caps)
      ),
    };
  },

  beams: (view, beam, caps) => {
    const { _renderStart: start, _renderEnd: end } = beam;
    if (!caps.canMoveStructural || !start || !end) return {};
    const ends = caps.canResize ? { start, end } : {};
    return {
      middle: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      handles: Object.entries(ends).map(([handle, at]) => ({
        at,
        key: `beam:${beam.id}:${handle}`,
        start: () => view.pressBeam(at, caps, { beam, handle }),
      })),
      body: onBody(
        (point) => pointToSegmentDistance(point, start, end),
        (point) => view.pressBeamBody(beam, point, caps)
      ),
    };
  },
};

function openingGrabs(view, opening, caps, type) {
  const geometry = view.getOpeningGeometry(opening);
  if (!geometry) return {};
  const hit = { type, openingId: opening.id, geometry };
  const { startPoint, centerPoint, endPoint } = geometry;
  const grab = (at, handle, held) => ({
    at,
    key: `opening:${opening.id}:${handle}`,
    moves: held === 'move',
    start: () => view.grabOpening(hit, held, at),
  });
  const half = ((opening.physical?.thickness || 0) * view.gridSize) / 2;
  return {
    middle: centerPoint,
    handles: [
      ...(caps.canMove ? [grab(centerPoint, 'center', 'move')] : []),
      ...(caps.canResize ? [grab(startPoint, 'start', 'start'), grab(endPoint, 'end', 'end')] : []),
    ],
    body: caps.canMove
      ? onBody(
          (point) => pointToSegmentDistance(point, startPoint, endPoint) - half,
          (point) => view.grabOpening(hit, 'move', point)
        )
      : null,
  };
}
