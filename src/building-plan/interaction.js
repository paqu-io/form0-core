import { at, distance, dot, polygonArea, project, segmentFrame } from './geometry.js';
import { normalizeBuildingPlanEditingPolicy } from './editing-policy.js';

import { copyBuildingPlanData } from './model.js';
import { freeWallTargets } from './free-wall-targets.js';
import { beamTargets } from './beam-targets.js';
import { snapFreeWallBend as snapBend } from './free-wall-bend.js';
import { columnTargets } from './column-targets.js';
import { snapColumn as snapColumnCentre } from './column-snapping.js';
import { withFloorBelow } from './floor-below-pulls.js';
import { dragStep, stepCorner, stepTranslation } from './drag-step.js';
import { createEdgePan } from './edge-pan.js';
import { heldColumnCentre, holdPoints } from './one-way-move.js';
import { cornerStartPull, wallStartPull } from './drag-start-pull.js';
import { followedSlant, landsOnStart, onSlant, slantAt, slantsAt } from './corner-slant-pull.js';
import { goneFrom, pullsAway } from './leave-at-once.js';
import {
  snapFreeWallEnd as snapEnd,
  snapFreeWallTranslation as snapMove,
} from './free-wall-snapping.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
/**
 * The floor below's corners (F3, 2026-11-22; U5): every corner of its wall bands, inside and
 * outside faces, from the canvas snapshot's `floorBelow`. Each is marked `below`.
 */
const belowCorners = (view) =>
  (view.floorBelow?.walls || []).flat().map((point) => ({ x: point.x, y: point.y, below: true }));
// A guide to a corner of the floor below says so (the canvas rings that corner, U7).
const guideFrom = (target) => ({ x: target.x, y: target.y });
const marked = (guide, target) => (target?.below ? { ...guide, below: true } : guide);

/** Canvas zoom range shared by every host; 1 is the default 20 px per metre. */
export const BUILDING_PLAN_ZOOM_LIMITS = Object.freeze({ min: 0.25, max: 20 });

/**
 * Shared magnetic guides and edge-pan timing in canvas-world/screen coordinates. `stepCorners`:
 * the corners where the step beside a wall row (by id) closes (`derive/step-corners.js`).
 * `dragStart`: where a wall row (`{ faceId }`, its ends) or a corner (`{ roomId, vertexId }`)
 * stood before the drags this one goes on with (`drag-start-pull.js`). Both asked once per drag.
 */
export function createBuildingPlanInteraction({
  scene = () => ({}),
  policy = () => ({}),
  stepCorners = () => [],
  dragStart = () => [],
} = {}) {
  let latch = new Set();
  let guides = [];
  let referenceScene = null;
  let cornerAxis = null;
  // Whether a dragged corner slides along its own slanted wall, not level or plumb.
  let onOwnSlant = true;
  let wallAxis = null;
  let lastEnd = null;
  // Whether a wall that left its line at once has gone far enough to be pulled back.
  let gone = false;
  // What this drag asked of the plan, by what it asked for.
  const asked = new Map();
  const once = (key, ask) => {
    if (!asked.has(key)) asked.set(key, ask());
    return asked.get(key);
  };
  const currentScene = () => referenceScene || scene();
  const settings = () => normalizeBuildingPlanEditingPolicy(policy());
  const edge = createEdgePan(settings);
  const captureError = (entry) => entry.captureError ?? entry.error;
  function choose(candidates, zoom) {
    const tolerance = (entry) => (latch.has(entry.key) ? 13 : 8);
    // On its target within the screen tolerance, not only captured across a wall's band.
    const exact = (entry) => entry.error * zoom <= tolerance(entry);
    const ranked = candidates
      .filter((entry) => captureError(entry) * zoom <= tolerance(entry))
      .sort(
        (a, b) =>
          // Walls facing each other along their length first, so rooms attach; then an exact
          // target over a band's capture, the closest, and a held one only on a tie (G31).
          Number(Boolean(b.facing)) - Number(Boolean(a.facing)) ||
          Number(exact(b)) - Number(exact(a)) ||
          a.error - b.error ||
          Number(latch.has(b.key)) - Number(latch.has(a.key)) ||
          Number(Boolean(a.below)) - Number(Boolean(b.below)) ||
          a.key.localeCompare(b.key)
      );
    const first = ranked[0];
    if (!first) {
      latch.clear();
      guides = [];
      return null;
    }
    let second = ranked.find((entry) => Math.abs(dot(entry.normal, first.normal)) < 0.999999);
    let delta = first.delta;
    if (second) {
      const a = first.normal,
        b = second.normal;
      const x = dot(first.delta, a),
        y = dot(second.delta, b),
        determinant = a.x * b.y - a.y * b.x;
      delta = { x: (x * b.y - a.y * y) / determinant, y: (a.x * y - x * b.x) / determinant };
    }
    const chosen = second ? [first, second] : [first];
    latch = new Set(chosen.map((entry) => entry.key));
    guides = chosen.flatMap((entry) =>
      entry.guides.map((guide) => ({
        // A guide to the floor below keeps its corner where it is (the corner doesn't move).
        from: guide.below
          ? { ...guide.from }
          : {
              x: guide.from.x + delta.x - entry.delta.x,
              y: guide.from.y + delta.y - entry.delta.y,
            },
        to: { x: guide.to.x + delta.x - entry.delta.x, y: guide.to.y + delta.y - entry.delta.y },
        ...(guide.below ? { below: true } : {}),
      }))
    );
    return { delta };
  }
  function snapTranslation(
    points,
    {
      roomId,
      physicalWallId,
      editingGroupId,
      faceId,
      zoom = 1,
      originalPoints = [],
      bypass = false,
      translationAxis = null,
      only = null,
      heading = null,
    } = {}
  ) {
    if (only) {
      points = holdPoints(points, originalPoints, only);
      translationAxis = only;
    }
    // Nothing pulls: the distance moved on the step (4c-2, `drag-step.js`).
    const stepped = (moved, axes) =>
      stepTranslation(moved, originalPoints, dragStep(currentScene()), axes);
    if (!settings().snapping || bypass || points.length < 2) {
      latch.clear();
      guides = [];
      return stepped(points);
    }
    const view = currentScene();
    const movingRoom = view.rooms?.find((room) => room.id === roomId);
    const edges =
      points.length > 2
        ? points.map((point, index) => [point, points[(index + 1) % points.length]])
        : [[points[0], points[1]]];
    let candidates = [];
    // A face that shares its wall already: the other room's faces in line with that wall's far
    // face would only hold it where it is (across the band), so they don't capture it (G4).
    const farFaces = physicalWallId
      ? (view.walls || []).filter(
          (wall) =>
            wall.physicalWallId === physicalWallId &&
            wall.roomId !== roomId &&
            wall.points.length === 2
        )
      : [];
    const inLineWithFar = (wall) =>
      farFaces.some(
        (far) =>
          far.roomId === wall.roomId &&
          wall.points.every(
            (point) => Math.abs(project(segmentFrame(...far.points), point).offset) < 1e-4
          )
      );
    for (const [index, [start, end]] of edges.entries()) {
      if (Math.hypot(end.x - start.x, end.y - start.y) < 1e-6) continue;
      const own = segmentFrame(start, end);
      const originalStart = originalPoints[index] || start;
      const originalEnd = originalPoints[(index + 1) % originalPoints.length] || end;
      const original = segmentFrame(originalStart, originalEnd);
      const movingWall = (view.walls || []).find((wall) =>
        faceId
          ? wall.id === faceId
          : wall.roomId === roomId &&
            wall.points.length === 2 &&
            Math.abs(dot(original.normal, segmentFrame(...wall.points).tangent)) < 1e-6 &&
            Math.abs(project(original, wall.points[0]).offset) < 1e-6 &&
            Math.min(
              original.length,
              Math.max(...wall.points.map((p) => project(original, p).along))
            ) -
              Math.max(0, Math.min(...wall.points.map((p) => project(original, p).along))) >
              1e-6
      );
      const ownAxisOffset =
        movingWall?.axisPoints?.length === 2
          ? project(original, movingWall.axisPoints[0]).offset
          : null;
      for (const wall of view.walls || []) {
        if (
          wall.points.length !== 2 ||
          wall.id === faceId ||
          (editingGroupId
            ? wall.editingGroupId !== editingGroupId || wall.id === faceId || wall.isEditingReturn
            : !wall.isBoundary ||
              (wall.roomId === roomId && !faceId) ||
              (physicalWallId &&
                wall.physicalWallId === physicalWallId &&
                wall.roomId !== roomId) ||
              inLineWithFar(wall))
        )
          continue;
        const other = segmentFrame(wall.points[0], wall.points[1]);
        const direction = dot(own.tangent, other.tangent);
        if (Math.abs(direction) < 0.999999) continue;
        const offsets = [project(other, start).along, project(other, end).along];
        const overlap =
          Math.min(other.length, Math.max(...offsets)) - Math.max(0, Math.min(...offsets));
        const neighbour = view.rooms.find((room) => room.id === wall.roomId);
        const thickness = (wall.thickness ?? 0) * (view.gridSize || 20);
        let expected =
          !editingGroupId && wall.roomId !== roomId && direction < 0 && overlap >= -8 / zoom
            ? -Math.sign(polygonArea(neighbour.vertices)) * thickness
            : 0;
        const otherAxis = wall.axisPoints?.length === 2 ? segmentFrame(...wall.axisPoints) : null;
        // A wall of the dragged room in line with it keeps the room's inside line straight: face
        // to face, whatever their thicknesses (G31). Other walls line up their centrelines.
        const inLine = wall.roomId === roomId && direction > 0;
        if (ownAxisOffset !== null && otherAxis && !inLine)
          expected = project(other, otherAxis.start).offset - direction * ownAxisOffset;
        const offset = project(other, start).offset;
        const difference = expected - offset;
        const delta = { x: other.normal.x * difference, y: other.normal.y * difference };
        candidates.push({
          key: `face:${index}:${wall.id}`,
          // Overlapping along their length, not only meeting end to end.
          facing: overlap > 1e-6,
          error: Math.abs(difference),
          // Opposing inside faces bound the same physical material. Capture contact across
          // that band as well as the usual screen tolerance, even when zoomed in closely.
          captureError: Math.max(0, Math.min(0, expected) - offset, offset - Math.max(0, expected)),
          normal: other.normal,
          delta,
          guides: [
            {
              from: at(
                other,
                Math.min(0, ...offsets),
                otherAxis ? project(other, otherAxis.start).offset : expected
              ),
              to: at(
                other,
                Math.max(other.length, ...offsets),
                otherAxis ? project(other, otherAxis.start).offset : expected
              ),
            },
          ],
        });
      }
    }
    // A wall pulled into line with the corner where its step closes, past which the room goes on
    // at a slant (chunk 6): the guide runs along it up to that corner.
    if (faceId && !editingGroupId && edges.length === 1) {
      const own = segmentFrame(...edges[0]);
      const closing = once(`step:${faceId}`, () => stepCorners(faceId));
      for (const [index, corner] of closing.entries()) {
        const { along, offset } = project(own, corner);
        candidates.push({
          key: `step:${index}`,
          error: Math.abs(offset),
          normal: own.normal,
          delta: { x: own.normal.x * offset, y: own.normal.y * offset },
          guides: [{ from: at(own, along > own.length / 2 ? 0 : own.length, offset), to: corner }],
        });
      }
      const stood = once(`start:${faceId}`, () => dragStart({ faceId }));
      const start = originalPoints[0] && wallStartPull(own, originalPoints[0], stood);
      // A wall that pulls it to the same place keeps its own guide.
      if (start && !candidates.some(({ delta }) => distance(delta, start.delta) < 1e-6)) {
        // The wall did stand there: when it is the nearest it goes before a facing wall too.
        const nearest = candidates.every(({ error }) => error > start.error);
        candidates.push({ ...start, facing: nearest });
      }
    }
    // The floor below (F3): an edge pulled into line with one of its corners.
    const corners = belowCorners(view);
    for (const [index, [start, end]] of edges.entries()) {
      if (!corners.length || Math.hypot(end.x - start.x, end.y - start.y) < 1e-6) continue;
      const own = segmentFrame(start, end);
      for (const [cornerIndex, corner] of corners.entries()) {
        const { along, offset } = project(own, corner);
        candidates.push({
          key: `below:${index}:${cornerIndex}`,
          below: true,
          error: Math.abs(offset),
          normal: own.normal,
          delta: { x: own.normal.x * offset, y: own.normal.y * offset },
          guides: [
            {
              from: guideFrom(corner),
              to: at(own, clamp(along, 0, own.length), offset),
              below: true,
            },
          ],
        });
      }
    }
    if (heading) {
      gone ||= goneFrom(originalPoints, points, zoom);
      candidates = pullsAway(candidates, { began: originalPoints, points, gone });
    }
    if (
      (!heading || gone) &&
      !candidates.some((candidate) => captureError(candidate) * zoom <= 8) &&
      originalPoints.length === points.length
    ) {
      const delta = { x: originalPoints[0].x - points[0].x, y: originalPoints[0].y - points[0].y };
      if (
        points.every(
          (point, i) =>
            Math.abs(point.x + delta.x - originalPoints[i].x) < 1e-6 &&
            Math.abs(point.y + delta.y - originalPoints[i].y) < 1e-6
        ) &&
        Math.hypot(delta.x, delta.y) * zoom <= (latch.has('original') ? 13 : 8)
      ) {
        latch = new Set(['original']);
        guides = [{ from: originalPoints[0], to: originalPoints[1] }];
        return points.map((point) => ({ ...point, x: point.x + delta.x, y: point.y + delta.y }));
      }
    }
    const restricted = translationAxis
      ? candidates.flatMap((candidate) => {
          const component = candidate.normal[translationAxis];
          if (Math.abs(component) < 1e-6) return [];
          const amount = dot(candidate.delta, candidate.normal) / component;
          return [
            {
              ...candidate,
              normal: { x: translationAxis === 'x' ? 1 : 0, y: translationAxis === 'y' ? 1 : 0 },
              delta: {
                x: translationAxis === 'x' ? amount : 0,
                y: translationAxis === 'y' ? amount : 0,
              },
              error: Math.abs(amount),
              captureError: captureError(candidate) / Math.abs(component),
            },
          ];
        })
      : candidates;
    const chosen = choose(restricted, zoom);
    if (chosen)
      return points.map((point) => ({
        ...point,
        x: point.x + chosen.delta.x,
        y: point.y + chosen.delta.y,
      }));
    // Tangential corner alignment is useful away from an opposing wall face.
    if (
      points.length > 2 &&
      movingRoom &&
      !candidates.some((candidate) => captureError(candidate) * zoom <= 20)
    ) {
      const snapped = snapPoint(points[0], {
        roomId,
        zoom,
        bypass,
        axes: only ? [only] : undefined,
      });
      const delta = { x: snapped.x - points[0].x, y: snapped.y - points[0].y };
      const free = ['x', 'y'].filter((axis) => snapped[axis] === points[0][axis]);
      return stepped(
        points.map((point) => ({ ...point, x: point.x + delta.x, y: point.y + delta.y })),
        free
      );
    }
    return stepped(points);
  }
  /**
   * A room wall's move. `heading`: the way a finger went before its drag began; with it the wall
   * leaves its line at once (`leave-at-once.js`), that way.
   */
  function snapWallTranslation(points, options = {}) {
    const { originalPoints = [], zoom = 1, bypass = false, perpendicular = false } = options;
    const { heading = null } = options;
    if (perpendicular && originalPoints.length >= 2 && points.length === originalPoints.length) {
      const frame = segmentFrame(originalPoints[0], originalPoints.at(-1));
      const amount = project(frame, points[0]).offset;
      return snapTranslation(
        originalPoints.map((point) => ({
          ...point,
          x: point.x + frame.normal.x * amount,
          y: point.y + frame.normal.y * amount,
        })),
        options
      );
    }
    if (bypass || points.length !== originalPoints.length || !points.length)
      return snapTranslation(points, options);
    const dx = points[0].x - originalPoints[0].x,
      dy = points[0].y - originalPoints[0].y;
    const start = originalPoints[0],
      end = originalPoints.at(-1);
    if (Math.abs(end.x - start.x) < 1e-6) wallAxis = 'x';
    else if (Math.abs(end.y - start.y) < 1e-6) wallAxis = 'y';
    if (!wallAxis && heading) wallAxis = Math.abs(heading.x) >= Math.abs(heading.y) ? 'x' : 'y';
    if (!wallAxis && Math.hypot(dx, dy) * zoom >= 3)
      wallAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    const axis = wallAxis || (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y');
    const constrained = points.map((point, index) => ({
      ...point,
      [axis === 'x' ? 'y' : 'x']: originalPoints[index][axis === 'x' ? 'y' : 'x'],
    }));
    return snapTranslation(constrained, { ...options, translationAxis: axis });
  }
  function snapPoint(point, { roomId, zoom = 1, bypass = false, axes = ['x', 'y'] } = {}) {
    guides = [];
    if (!settings().snapping || bypass) return { ...point };
    const view = currentScene();
    const targets = [
      ...(view.rooms || []).filter((room) => room.id !== roomId).flatMap((room) => room.vertices),
      ...belowCorners(view),
    ];
    const result = { ...point };
    for (const axis of axes) {
      const target = targets
        .filter((entry) => Math.abs(entry[axis] - point[axis]) * zoom <= 8)
        .sort(
          (a, b) =>
            Math.abs(a[axis] - point[axis]) - Math.abs(b[axis] - point[axis]) ||
            Number(Boolean(a.below)) - Number(Boolean(b.below))
        )[0];
      if (!target) continue;
      result[axis] = target[axis];
      guides.push(marked({ from: guideFrom(target), to: { ...result } }, target));
    }
    return result;
  }
  function snapCorner(point, { roomId, vertexId, originalPoint, zoom = 1, bypass = false } = {}) {
    // A free wall's split point bends the wall (4a-4): pulled as an end, both runs kept inside.
    const view = currentScene();
    const bend = (view.corners || []).find((corner) => corner.id === vertexId)?.freeWall;
    const [earlier, later] = (bend?.faceIds || []).map((id) =>
      view.walls?.find((w) => w.id === id)
    );
    if (earlier && later) {
      const ends = [earlier.points[0], later.points.at(-1)];
      const last = lastEnd?.bend === vertexId ? lastEnd.point : originalPoint;
      const shared = { roomId, wallId: earlier.id, zoom, bypass };
      const { point: held } = freeWall(
        (o) => snapBend(point, { ...o, ends, last, start: originalPoint }),
        shared
      );
      lastEnd = { bend: vertexId, point: held };
      return held;
    }
    guides = [];
    if (!originalPoint) return { ...point };
    // Nothing pulls on an axis: the distance moved on the step there (4c-2); Alt keeps it.
    const step = dragStep(view);
    if (bypass || !settings().snapping) return stepCorner(point, originalPoint, step);
    const dx = point.x - originalPoint.x,
      dy = point.y - originalPoint.y;
    if (!cornerAxis && Math.hypot(dx, dy) * zoom >= 3)
      cornerAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    const axis = cornerAxis || (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y');
    const result = {
      ...point,
      [axis === 'x' ? 'y' : 'x']: originalPoint[axis === 'x' ? 'y' : 'x'],
    };
    // Its own slanted wall comes before level and plumb (`corner-slant-pull.js`).
    const moved = { x: dx, y: dy };
    const { vertices = [] } = (view.rooms || []).find((room) => room.id === roomId) || {};
    const slants = once(`slants:${vertexId}`, () => slantsAt(vertices, originalPoint));
    const slant = followedSlant(slants, moved, axis, { zoom, isFollowing: onOwnSlant });
    onOwnSlant = Boolean(slant);
    if (slant) Object.assign(result, onSlant(slant, originalPoint, moved));
    const stood = once(`start:${vertexId}`, () => dragStart({ roomId, vertexId }));
    if (landsOnStart(slants, stood[0], point, axis, zoom)) {
      guides.push({ from: { ...originalPoint }, to: { ...stood[0] } });
      return { ...stood[0] };
    }
    const targets = [
      ...(view.corners || []).filter((corner) => corner.id !== vertexId),
      ...belowCorners(view).map((point) => ({ point, below: true })),
      ...cornerStartPull(result, originalPoint, stood, axis),
    ];
    const nearest = targets
      .filter((c) => Math.abs(c.point[axis] - result[axis]) * zoom <= 8)
      .sort(
        (a, b) =>
          Math.abs(a.point[axis] - result[axis]) - Math.abs(b.point[axis] - result[axis]) ||
          Number(Boolean(a.below)) - Number(Boolean(b.below))
      )[0];
    if (nearest) {
      if (slant) Object.assign(result, slantAt(slant, originalPoint, nearest.point[axis], axis));
      else result[axis] = nearest.point[axis];
      guides.push(marked({ from: guideFrom(nearest.point), to: { ...result } }, nearest));
    } else if (slant) Object.assign(result, onSlant(slant, originalPoint, moved, step));
    else Object.assign(result, stepCorner(result, originalPoint, step, [axis]));
    guides.push({ from: { ...originalPoint }, to: { ...result } });
    return result;
  }
  // Free walls and beams (`free-wall-snapping.js`): the same reach and hold as the other pulls;
  // `width` in metres, its body kept in the room (4a-3b).
  function pull(run, targets, { width, zoom = 1, bypass = false }, extra = {}) {
    const gridSize = currentScene().gridSize || 20;
    const result = run({
      ...extra,
      targets,
      gridSize,
      // The step when nothing pulls: the centimetre, or the inch in imperial (4c).
      stepM: currentScene().lengthStep || undefined,
      free: bypass || !settings().snapping,
      tolerance: (key) => (latch.has(key) ? 13 : 8) / zoom,
      half: width > 0 ? (width * gridSize) / 2 : 0,
    });
    latch = new Set(result.keys);
    guides = result.guides;
    return result;
  }
  function freeWall(run, { roomId, wallId = null, ...options } = {}) {
    const view = currentScene();
    // Its thickness, else a new wall's in the room.
    const width =
      (view.walls || []).find((wall) => wall.id === wallId)?.thickness ??
      (view.rooms || []).find((room) => room.id === roomId)?.freeWallWidth;
    const targets = freeWallTargets(view, { roomId, wallId });
    // The floor below's corners and faces (U6), its walls' midlines and where they meet.
    const below = withFloorBelow(targets, view, [targets.outline], { midlines: true });
    return pull(run, below, { ...options, width });
  }
  // A room beam (3a): what a beam is pulled to, nothing below; `width` its width in metres;
  // stopped against a face, it stays flush there.
  const beam = (run, { roomId, beamId = null, ...options } = {}) =>
    pull(run, beamTargets(currentScene(), { roomId, beamId }), options, { flush: true });
  function snapEndWith(via, point, options) {
    const from = options.from || null;
    // Where this end last fitted while the other end holds (an end stops there).
    const last =
      from && lastEnd?.from && distance(lastEnd.from, from) < 1e-9 ? lastEnd.point : null;
    const level = Boolean(options.level);
    const settled = via(
      (shared) => snapEnd(point, { ...shared, from, last, level }),
      options
    ).point;
    lastEnd = from ? { from: { ...from }, point: { ...settled } } : null;
    return settled;
  }
  const moveWith = (via, points, options) =>
    via(
      (shared) =>
        snapMove(points, {
          ...shared,
          originalPoints: options.originalPoints || points,
          only: options.only || null,
        }),
      options
    ).points;
  const snapFreeWallEnd = (point, options = {}) => snapEndWith(freeWall, point, options);
  const snapFreeWallTranslation = (points, options = {}) => moveWith(freeWall, points, options);
  const snapBeamEnd = (point, options = {}) => snapEndWith(beam, point, options);
  const snapBeamTranslation = (points, options = {}) => moveWith(beam, points, options);
  /**
   * A column's centre (`column-snapping.js`): the same reach and hold. `width` and `height` in
   * metres (the column's width and depth); `from`: where a dragged column last was; `only` (Shift):
   * the axis it moves on. Null when the column fits nowhere near.
   */
  function snapColumn(
    centre,
    {
      roomId,
      columnId = null,
      width,
      height,
      from = null,
      zoom = 1,
      bypass = false,
      only = null,
    } = {}
  ) {
    const view = currentScene();
    const gridSize = view.gridSize || 20;
    const targets = columnTargets(view, { roomId, columnId });
    const held = heldColumnCentre(view, columnId, only);
    const result = snapColumnCentre(
      { ...centre, ...held },
      {
        held,
        size: { width: width * gridSize, height: height * gridSize },
        from,
        // The floor below's corners and faces, and the columns below (U6).
        targets: withFloorBelow(targets, view, targets.region, { columns: true }),
        gridSize,
        stepM: view.lengthStep || undefined,
        free: bypass || !settings().snapping,
        tolerance: (key) => (latch.has(key) ? 13 : 8) / zoom,
      }
    );
    latch = new Set(result.keys);
    guides = result.guides;
    return result.fits ? result.centre : null;
  }
  return {
    begin() {
      referenceScene = copyBuildingPlanData(scene());
      cornerAxis = null;
      onOwnSlant = true;
      wallAxis = null;
      lastEnd = null;
      gone = false;
      asked.clear();
    },
    snapPoint,
    snapCorner,
    snapTranslation,
    snapWallTranslation,
    snapFreeWallEnd,
    snapFreeWallTranslation,
    snapBeamEnd,
    snapBeamTranslation,
    snapColumn,
    edgePan: edge.pan,
    getGuides: () =>
      guides.map((guide) => ({
        from: { ...guide.from },
        to: { ...guide.to },
        ...(guide.below ? { below: true } : {}),
        // A ring around the dragged element's grip (U6): which grip.
        ...(guide.grip ? { grip: guide.grip } : {}),
      })),
    reset() {
      referenceScene = null;
      cornerAxis = null;
      onOwnSlant = true;
      wallAxis = null;
      lastEnd = null;
      gone = false;
      asked.clear();
      latch.clear();
      guides = [];
      edge.reset();
    },
  };
}
