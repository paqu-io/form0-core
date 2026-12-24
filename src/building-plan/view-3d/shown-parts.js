import { cross, dot, subtract } from '../geometry.js';
import { buildingPlan3dCamera } from './camera.js';
import { NEAR } from './wall-stretches.js';

/**
 * How much of each part of a 3D view shows from where the camera stands (2026-12-24). A wall seen
 * from outside the rooms shown would hide them: it fades as it turns away, to a trace that still
 * says what the walls behind it stand against, while its footprint comes up. Seen from above it
 * hides little and fades little. One with a room shown on both its sides, a free wall too, never
 * fades, even seen along its length. Each part says when it shows (`shows.when`):
 *
 * - `always`;
 * - `facing`: a wall's face towards a room shown: whole from its front, faded from behind;
 * - `step`: seen from its front, as much as its wall (the part of a wall above a lower one, its end
 *   at an outer corner; where it touches the walls in `without`, only with none of them whole);
 * - `through`: such a touching end behind a door or window of the wall it touches: with it whole;
 * - `wall`: as much as its wall; `no_wall`: as much as its wall has faded;
 * - `opening`: as much as the faces with that door or window.
 */

/** What is left of a wall in the way. */
const TRACE = 0.1;
/** How far from behind it is down to that: the cosine to its face, about 17 degrees. */
const TURNED = 0.3;
/** Two faces looking away from each other (a cosine). */
const OPPOSITE = -0.99;

/** Whether a wall's face has another of that wall behind it, towards a room shown as well. */
function betweenRooms({ wallId, shows, width }, faces) {
  return faces.some((other) => {
    if (other.wallId !== wallId || dot(other.shows.normal, shows.normal) > OPPOSITE) return false;
    const apart = Math.abs(cross(shows.normal, subtract(other.shows.point, shows.point)));
    return apart < (width + other.width) / 2 - NEAR;
  });
}

/**
 * @param {{ parts: object[], level?: number }} view `buildingPlan3dView`'s, or
 *   `buildingPlan3dStoreys`'
 * @param {object} camera
 * @returns {number[]} one for each of its parts: 1 whole, 0 not drawn, between them see-through
 */
export function buildingPlan3dShownParts(view, camera) {
  const eye = buildingPlan3dCamera.eye(camera);
  const height = eye[1] - (view.level ?? 0);
  const faces = view.parts.filter((part) => part.kind === 'wall' && part.shows.when === 'facing');
  /** The cosine between a face's front and the eye: under 0 from behind. */
  const towards = ({ point, normal }) => {
    const [x, y] = [eye[0] - point.x, eye[2] - point.y];
    return (x * normal.x + y * normal.y) / (Math.hypot(x, height, y) || 1);
  };
  const inFront = ({ shows }) => towards(shows) > 0;
  const facing = new Map();
  for (const face of faces) {
    const left = betweenRooms(face, faces)
      ? 1
      : Math.min(1, Math.max(0, 1 + towards(face.shows) / TURNED));
    facing.set(face, TRACE + (1 - TRACE) * left);
  }
  const [walls, openings] = [new Map(), new Map()];
  const most = (map, id, value) => map.set(id, Math.max(map.get(id) ?? 0, value));
  for (const [face, value] of facing) {
    most(walls, face.wallId, value);
    face.openingIds.forEach((id) => most(openings, id, value));
  }
  const wall = ({ wallId }) => walls.get(wallId) ?? 0;
  const whole = (id) => walls.get(id) === 1;
  const rules = {
    always: () => 1,
    facing: (part) => facing.get(part),
    step: (part) => (inFront(part) && !part.shows.without?.some(whole) ? wall(part) : 0),
    through: (part) => (inFront(part) && part.shows.without.some(whole) ? wall(part) : 0),
    wall,
    no_wall: (part) => (1 - wall(part)) / (1 - (walls.has(part.wallId) ? TRACE : 0)),
    opening: (part) => openings.get(part.openingId) ?? 0,
  };
  return view.parts.map((part) => rules[part.shows.when](part));
}
