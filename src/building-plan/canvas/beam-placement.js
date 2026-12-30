/**
 * Room beams on the canvas (3a, 2026-11-23): drawn, their ends dragged and moved whole through
 * core's beam snapping (`interaction.snapBeamEnd`, `snapBeamTranslation`): an end locks level or
 * plumb, pulls to corners and ends, then lines (the room's faces, free walls' sides and
 * centrelines, columns' sides and centres, other beams' sides and centrelines), lines up with
 * corners and ends on the floor, else takes the 1 cm step; the beam's body stays in its room,
 * flush against a face it is pushed into.
 */

import { beamOutline } from '../beam-body.js';
import { runLength } from './content-lengths.js';
import { linearDragClearances } from './element-lengths.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const tidy = (point) => ({
  x: Math.round(point.x * 1000) / 1000,
  y: Math.round(point.y * 1000) / 1000,
});

const shared = (plan, beam) => ({
  roomId: beam.roomId,
  beamId: beam.beamId ?? null,
  width: beam.width,
  zoom: plan.zoomLevel,
  bypass: Boolean(plan.lastPointerEvent?.altKey),
});

/**
 * Where an end of a beam being drawn or dragged goes for `point`.
 * @param {object} plan the plan canvas
 * @param {{ x: number, y: number }} point
 * @param {{ roomId: string, beamId?: string | null, width: number,
 *   from?: { x: number, y: number } | null, level?: boolean }} beam its width in metres; `from`:
 *   the other end (none for a drawing's first point); `level` (Shift): horizontal or vertical
 *   with it
 */
export function snapBeamEnd(plan, point, beam) {
  const { interaction } = plan.controller;
  return tidy(
    interaction.snapBeamEnd(point, {
      ...shared(plan, beam),
      from: beam.from ?? null,
      level: Boolean(beam.level),
    })
  );
}

/**
 * Where a whole beam being moved goes for its ends moved with the pointer (`points`).
 * @param {object} plan the plan canvas
 * @param {Array<{ x: number, y: number }>} points
 * @param {{ roomId: string, beamId: string, width: number,
 *   originalPoints: Array<{ x: number, y: number }>, only?: 'x' | 'y' | null }} beam `only`
 *   (Shift, SM2): the axis the move keeps to
 */
export function snapBeamMove(plan, points, beam) {
  const { interaction } = plan.controller;
  return interaction
    .snapBeamTranslation(points, {
      ...shared(plan, beam),
      originalPoints: beam.originalPoints,
      only: beam.only ?? null,
    })
    .map(tidy);
}

/**
 * What the canvas keeps for a beam being drawn or dragged: its ends as fractions of its room's
 * box (a beam lies in its room), and the ends themselves.
 * @param {object} plan the plan canvas
 * @param {string} roomId
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} end
 */
export function beamPreview(plan, roomId, start, end) {
  const rect = plan.getRoomRect(roomId);
  if (!rect?.width || !rect?.height) return null;
  const u = (point) => clamp((point.x - rect.x) / rect.width, 0, 1);
  const v = (point) => clamp((point.y - rect.y) / rect.height, 0, 1);
  return {
    startU: u(start),
    startV: v(start),
    endU: u(end),
    endV: v(end),
    startPoint: start,
    endPoint: end,
  };
}

/**
 * Lengths while a beam is drawn or dragged (3a, B7; as a free wall's, 3c-4): drawn, or an end
 * dragged, its length beside it, clear of its side; moved whole, its clearances along its own
 * axes (across from the middle of each side, along from each end) to the room's inside face.
 * Null when no beam gesture runs.
 * @param {object} plan the plan canvas
 * @param {{ minLength: number, pixel: number, newWidth: number }} options canvas units;
 *   `newWidth`: a beam being drawn's width, in metres
 * @returns {Array<object> | null}
 */
export function beamDragLengths(plan, { minLength, pixel, newWidth }) {
  const draft = plan.beamDraft;
  const state = plan.beamDragState;
  if (!draft && !state) return null;
  const halfOf = (width) => ((width || newWidth) * plan.gridSize) / 2;
  const beam = state && (plan.beams || []).find((entry) => entry.id === state.beamId);
  const preview = draft ? draft.preview : state.moved && beam?.preview;
  if (!preview) return [];
  const points = [preview.startPoint, preview.endPoint];
  const halfWidth = halfOf(draft ? newWidth : beam.width);
  if (state?.mode === 'move') {
    const room = (plan.rooms || []).find((entry) => entry.id === beam.roomId);
    return linearDragClearances(
      room,
      { start: points[0], end: points[1], half: halfWidth },
      { minLength }
    );
  }
  // A beam being drawn: its length keyed for the field it is typed in (4g-2).
  const key = draft ? 'draw:beam:length' : undefined;
  return [runLength(points, { halfWidth, pixel, minLength })]
    .filter(Boolean)
    .map((length) => (key ? { ...length, key } : length));
}

/**
 * A beam's outline as the canvas draws it (3a-3, B6), its ends cut along the faces they stop on:
 * core's from the snapshot at rest; through `beamOutline` while the beam is
 * dragged or drawn; null (a plain band) while its room moves.
 * @param {object} plan the plan canvas
 * @param {{ roomId: string, outline?: object[] } | null} beam null for a beam being drawn
 * @param {{ start: object, end: object, widthPx: number, moving: boolean, roomId?: string }} at
 *   where it is drawn now; `moving`: dragged or drawn (not as core last gave it)
 * @returns {Array<{ x: number, y: number }> | null}
 */
export function beamOutlineAt(plan, beam, { start, end, widthPx, moving, roomId = beam?.roomId }) {
  const room = (plan.rooms || []).find((entry) => entry.id === roomId);
  if (!room || room.previewRect) return null;
  if (!moving) return beam?.outline?.length > 2 ? beam.outline : null;
  if (!(room.vertices?.length > 2)) return null;
  const outline = beamOutline(start, end, widthPx / 2, room.vertices, plan.gridSize * 1e-4);
  return outline.length > 2 ? outline : null;
}
