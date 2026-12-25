import { beamPreview, snapBeamEnd } from './beam-placement.js';
import { runLength } from './content-lengths.js';

/**
 * Drawing by typing, the canvas's side of core (step 4, 4g-1 and 4g-2): where the pointer puts the
 * other end or corner of what is being drawn (snapped as its drag snaps it), what core is asked
 * and sent for a free wall or a room beam, and a free wall being drawn's length.
 */

/** @typedef {{ x: number, y: number }} Point */

/**
 * Where the pointer puts the far corner or end of what is being drawn by typing, snapped.
 * @param {object} canvas the plan canvas
 * @param {Point} point
 */
export function drawPointer(canvas, point) {
  const edit = canvas.drawEdit;
  if (!edit) return point;
  if (edit.kind === 'room') return canvas.snapDraftCorner(point);
  if (edit.kind === 'beam')
    return snapBeamEnd(canvas, point, {
      roomId: edit.roomId,
      from: edit.start,
      width: edit.target.width,
    });
  const room = (canvas.rooms || []).find((entry) => entry.id === edit.roomId);
  return room ? canvas.snapFreeWallPoint(point, room, { from: edit.start }) : point;
}

/**
 * Core's side of a free wall or room beam drawn by typing (`line-draw-edit.js`): `check(start,
 * toward, length)`, core's verdict on its `create_free_wall` or `create_beam` and the end it
 * works out; `create(start, end)`, as a drag creates one (the beam with the legacy wall fields
 * the canvas keeps); `clear()`, a reported refusal dropped.
 * @param {object} canvas the plan canvas
 * @param {{ kind: 'wall' | 'beam', roomId: string, width?: number, height?: number }} options a
 *   beam's width and depth, metres
 */
export function lineTarget(canvas, { kind, roomId, width = null, height = null }) {
  const { controller } = canvas;
  const clear = () => controller.clearPreview({ clearIssues: true });
  if (kind === 'wall')
    return {
      width: null,
      check: (start, toward, length) =>
        controller.checkFreeWall(roomId, [start, toward], { length }),
      create: (start, end) => controller.createWall(roomId, [start, end]),
      clear,
    };
  const values = (start, end) => {
    const preview = beamPreview(canvas, roomId, start, end);
    if (!preview) return null;
    const { startPoint: _start, endPoint: _end, ...fields } = preview;
    return { ...fields, width, height };
  };
  return {
    width,
    check: (start, toward, length) => {
      const fields = values(start, toward);
      return fields ? controller.checkBeam(roomId, fields, { length }) : null;
    },
    create: (start, end) => {
      const fields = values(start, end);
      return fields ? controller.createBeam(roomId, fields) : null;
    },
    clear,
  };
}

/**
 * A free wall being drawn (4g-2, dragged or typed): its length along the centreline, clear of its
 * face as a beam being drawn shows its own, keyed for the field; null when none is drawn.
 * @param {object} canvas the plan canvas, its `wallDraft` and rooms (their `freeWallWidth`)
 * @param {{ minLength: number, pixel: number }} limits canvas units
 */
export function wallDraftLengths(canvas, { minLength, pixel }) {
  const draft = canvas.wallDraft;
  if (!draft?.start || !draft.end) return null;
  const room = (canvas.rooms || []).find((entry) => entry.id === draft.roomId);
  const halfWidth = ((room?.freeWallWidth || 0) * canvas.gridSize) / 2;
  const length = runLength([draft.start, draft.end], { halfWidth, pixel, minLength });
  return length ? [{ ...length, key: 'draw:wall:length' }] : [];
}
