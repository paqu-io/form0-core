/**
 * What a finger means on the plan (`touch.js`). A fingertip covers about 44 points: a tap takes what
 * is right under it as a click does, else the nearest element that far around; a drag takes hold of
 * the selected element only, by the nearest of its handles or by its body.
 */
import { columnCornerHandles } from '../column-corners.js';
import { hitAt } from '../canvas-selection.js';
import { selectedId, shownEntry } from '../selected.js';
import { litWallPoints, pickWall } from '../wall-pick.js';
import { cornerKey } from './corners.js';
import { distance, pointInRect, pointInRoom, pointToSegmentDistance } from './shapes.js';

/** Half a finger's width: how far from what it means it may press, in screen pixels. */
export const FINGER_REACH = 22;
// Around the selected element's body, less: a drag beside it moves the view.
const BODY_REACH = 16;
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

/** A finger's event, moved onto the wall it is beside, for the tools that act on one. */
export function aimAtWall(view, event) {
  const point = view.getCanvasPoint(event);
  const room = view.controller?.scope?.roomId || null;
  const hit = pickWall(view, point, room, reachAt(view, point));
  if (!hit || hit.onName) return event;
  return { ...event, ...view.worldToScreen(hit.closestPoint) };
}

/**
 * What a drag from `point` takes hold of on the selected element, or null when it takes none of it.
 * @returns {{ at?: { x: number, y: number }, key?: string, start: () => void } | null} `at`, a
 *   handle's middle; `key`, the handle to draw held (`isHot`); `start`, the press that starts it
 */
export function grabUnderFinger(view, point, caps) {
  const entry = shownEntry(view, view.selection);
  const grabsOf = GRABS[view.selection?.collection];
  if (!entry || entry.isDimmed || !grabsOf) return null;
  const { handles = [], middle, body } = grabsOf(view, entry, caps);
  const reach = view.px(reachAt(view, point));
  // A handle a finger can't tell from the element's middle leaves the drag to move it: zoom in.
  const apart = ({ at }) => !middle || distance(at, middle) >= view.px(FINGER_REACH);
  const [nearest] = handles
    .filter((handle) => handle.moves || apart(handle))
    .map((handle) => ({ ...handle, gap: distance(point, handle.at) }))
    .filter(({ gap }) => gap <= reach)
    .sort((a, b) => a.gap - b.gap);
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
