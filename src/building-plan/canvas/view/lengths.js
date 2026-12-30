/**
 * The lengths shown on the plan: a drag's own, else the selected element's or the room's.
 */
import { draftRoomLengths } from '../drag-lengths.js';
import { afterDrawDrawn } from '../draw-typing.js';
import { PILL_HEIGHT } from '../draw/dimension-layout.js';
import {
  DIMENSION_OFFSET,
  formatLength,
  layDimensions,
  paintDimensions,
} from '../draw/dimensions.js';
import { drawSlopeTriangle } from '../draw/slope-triangle.js';
import { columnRestLengths, freeWallChainLengths, linearRestLengths } from '../element-lengths.js';
import { changedSince, lengthPixel, shownReadOnly } from '../length-pills.js';
import { afterLengthsDrawn } from '../length-typing.js';
import { roomLengths, roomTooSmall } from '../room-lengths.js';
import { elementSlopeFor, roomSlopeFor, slopeFades, slopeShownKey } from '../slope-lengths.js';
import { afterSplitDrawn } from '../split-typing.js';
import { typedNow } from '../typed-field.js';
import { distance, lengthToMeters, pointInRoom } from './shapes.js';
import { selectedId, selectedRoomId } from '../selected.js';

// How far into the room a dragged opening's chain of lengths stands off its side (3-L3).
const OPENING_CHAIN_OFFSET = 26;

export const LENGTHS_METHODS = {
  /**
   * Which lengths show. A gesture's own while it runs (step 3: 3-L1, 3-L5; the room being drawn
   * included), and they replace the room's (S10). Otherwise, while Lengths is on, a room's (step
   * 2: S8, S9; `room-lengths.js`), unless the room is too small on screen (S12).
   * @param {{ x: number, y: number, width: number, height: number } | null} draftRoom
   */
  planLengths(draftRoom) {
    const drag = draftRoom
      ? draftRoomLengths(draftRoom)
      : this.openingDragState
        ? this.openingDragLengths()
        : this.mode === 'split' && this.cutDraft
          ? this.splitMarkLengths()
          : (this.contentDragLengths() ?? this.roomDragLengths());
    const none = { drag, draft: Boolean(draftRoom), room: [], roomId: null, reach: 0, note: null };
    // The selected element's name stands past a gesture's lengths too (S9), in any room.
    if (drag.length) {
      const fallback = draftRoom ? DIMENSION_OFFSET : OPENING_CHAIN_OFFSET;
      const deepest = Math.max(...drag.map((dimension) => dimension.offset ?? fallback));
      return { ...none, reach: deepest + PILL_HEIGHT / 2 };
    }
    if (this.layers?.lengths === false) return none;
    const target = this.lengthsTarget();
    if (!target) return none;
    if (roomTooSmall(target.room.vertices, 1 / lengthPixel(this)))
      return { ...none, note: 'hidden' };
    // A selected column, free wall or room beam shows only its own lengths (4d-1b: E1 changed
    // after the 4d-1 hand test, the room's ran through a column against a wall; 4d-2); the
    // room's come back when it isn't. A free wall's runs together (it is selected whole).
    const pixel = { pixel: lengthPixel(this) };
    const own = target.column
      ? columnRestLengths(target.column)
      : target.freeWall
        ? (this.walls || [])
            .filter(
              (entry) => entry.sidePoints && entry.physicalWallId === target.freeWall.physicalWallId
            )
            .flatMap((entry) => linearRestLengths(entry, pixel))
        : linearRestLengths(target.roomBeam, pixel);
    if (own.length) {
      // A free wall's or beam's name stands past its own lengths, on their side (4d-3, F4).
      const deepest = target.column
        ? null
        : own.reduce((best, dim) => (dim.offset > (best?.offset ?? 0) ? dim : best), null);
      const name = deepest ? { reach: deepest.offset + PILL_HEIGHT / 2, side: deepest.normal } : {};
      // A diagonal free wall's or beam's run, rise and angle (D11), while its length or one of
      // them is open; none for a bent free wall.
      const rows = target.freeWall
        ? (this.walls || []).filter(
            (entry) => entry.sidePoints && entry.physicalWallId === target.freeWall.physicalWallId
          )
        : [];
      const entry = target.freeWall ? (rows.length === 1 ? rows[0] : null) : target.roomBeam;
      const slope = target.column
        ? null
        : (key, keep) => elementSlopeFor(entry, key, { gridSize: this.gridSize, keep });
      return { ...none, room: own, roomId: target.room.id, note: 'shown', slope, ...name };
    }
    // A door or window on a free wall: the room's sides and that free wall's chain (4d-3, F1).
    const chain = freeWallChainLengths(target.openingWall, pixel);
    // A corner whose side beyond is pinned stays when a length is typed (step 4, 4b).
    const pinnedFaceIds = (this.walls || []).filter((wall) => wall.pinned).map((wall) => wall.id);
    const { dimensions, reach } = roomLengths(target.room, {
      faceId: target.faceId,
      openingId: target.openingId,
      beamId: target.beamId,
      minLength: this.gridSize / 200,
      pinnedFaceIds,
    });
    // A diagonal side's run, rise and angle (D11), while its length or one of them is open,
    // whether the room or one of the side's rows is selected.
    const slope = (key, keep) =>
      roomSlopeFor(target.room, key, { gridSize: this.gridSize, pinnedFaceIds, keep });
    return {
      ...none,
      room: [...dimensions, ...chain],
      roomId: target.room.id,
      reach,
      note: 'shown',
      slope,
    };
  },

  /**
   * Whose lengths show (S8): the entry's room; else the selected room (the plan page and a Floor
   * canvas always have one). The selected wall row, door or window (or the entry's own) adds its
   * side's chain (S9). None for a room the canvas is moving itself (no sides for it).
   */
  lengthsTarget() {
    const find = (collection, id) => (this[collection] || []).find((entry) => entry.id === id);
    const selected = (collection) => find(collection, selectedId(this, collection)) || null;
    let opening = selected('doors') || selected('windows');
    let wall = selected('walls');
    // A wall beam or band (D1c): selected, else the entry's own.
    const beam =
      !opening && !wall
        ? find('wallBeams', selectedId(this, 'wallBeams') || this.focusedWallBeamId())
        : null;
    // A column (step 4, 4d-1): selected, else the entry's own.
    const column =
      !opening && !wall && !beam
        ? find(
            'columns',
            selectedId(this, 'columns') ||
              (this.focus?.collection === 'columns' ? this.focus.id : null)
          )
        : null;
    // A room beam (4d-2): selected, else the entry's own.
    const roomBeam =
      !opening && !wall && !beam && !column
        ? find(
            'beams',
            selectedId(this, 'beams') || (this.focus?.collection === 'beams' ? this.focus.id : null)
          )
        : null;
    const focus = !opening && !wall && !beam ? this.focus : null;
    if (focus?.collection === 'walls') wall = find('walls', focus.id);
    else if (focus?.collection === 'doors' || focus?.collection === 'windows')
      opening = find(focus.collection, focus.id);
    const roomId =
      this.controller?.scope?.roomId ||
      opening?.roomId ||
      wall?.roomId ||
      beam?.roomId ||
      column?.roomId ||
      roomBeam?.roomId ||
      selectedRoomId(this);
    const room = (this.rooms || []).find((entry) => entry.id === roomId);
    if (!room?.sides || room.previewRect) return null;
    const host = opening ? find('walls', opening.wallId) : null;
    return {
      room,
      faceId: wall && !wall.sidePoints ? wall.id : null,
      openingId: opening ? opening.subjectId || opening.id : null,
      beamId: beam ? beam.subjectId : null,
      column: column || null,
      // A free wall (4d-2): selected, or the entry's own; the one a door or window stands on (4d-3).
      freeWall: wall?.sidePoints ? wall : null,
      openingWall: host?.sidePoints ? host : null,
      roomBeam: roomBeam || null,
    };
  },

  /**
   * Where what `planLengths` found goes, for the room's name to keep clear of (`room-name.js`). A
   * pill that doesn't fit goes past its line's end, inside the room first (S11): the lengths' room,
   * else the room in scope, else any.
   */
  layLengths(lengths) {
    const dimensions = lengths.drag.length ? lengths.drag : lengths.room;
    const fallback = lengths.draft ? DIMENSION_OFFSET : OPENING_CHAIN_OFFSET;
    const roomId = lengths.roomId || this.controller?.scope?.roomId;
    const inside = (this.rooms || []).find((room) => room.id === roomId);
    const hot = this.hoverState?.type === 'length' ? this.hoverState.key : null;
    // One panel, as on a phone: the field is over the keyboard, so the length's own pill shows what
    // is typed (2026-12-27: without it the plan didn't say which length that was).
    const field = typedNow(this);
    const typed = this.onePanel ? (field?.text ?? null) : null;
    // While a diagonal's run, rise and angle show, the other lengths fade (D11, 2026-12-21).
    const slope = this.shownSlope(lengths);
    const laid = layDimensions(
      this.ctx,
      dimensions.map((dimension) => ({
        ...dimension,
        text: formatLength(
          lengthToMeters(distance(dimension.from, dimension.to), this.gridSize),
          this.presentation
        ),
        offset: dimension.offset ?? fallback,
        // While a value is typed, the lengths it changes (4e-0).
        changing:
          dimension.changing ||
          (!lengths.drag.length && changedSince(this.lengthBaseline, dimension, this.gridSize)),
        // Step 4: the length you can type under the pointer, and the one being typed; one that
        // can't be typed, without its pill where others can (4d-4).
        hot: Boolean(dimension.key) && hot === `length:${dimension.key}`,
        editing: Boolean(dimension.key) && field?.key === dimension.key,
        typed,
        readOnly: shownReadOnly(this, dimension, { gesture: lengths.drag.length > 0 }),
        faded: slopeFades(slope, dimension),
      })),
      {
        pixel: lengthPixel(this),
        isInside: (point) =>
          inside
            ? pointInRoom(point, inside)
            : (this.rooms || []).some((room) => pointInRoom(point, room)),
      }
    );
    return { ...laid, dimensions, slope, hot, gesture: lengths.drag.length > 0, roomId };
  },

  /**
   * Draws the lengths where `layLengths` put them, over the plan. The status line names the unit
   * (3-L4, S9), or says to zoom in while the room's are hidden (S12).
   */
  drawLengths(lengths, laid = this.layLengths(lengths)) {
    const { dimensions, slope, hot } = laid;
    const pills = paintDimensions(this.ctx, laid, {
      theme: this.planTheme,
      pixel: lengthPixel(this),
    });
    this.lengthsShown = lengths.drag.length > 0;
    this.lengthsNote = lengths.note;
    // What a press on a pill types (step 4, `length-typing.js`): the room's lengths only, and a
    // selected diagonal's run, rise and angle (D11).
    this.lengthPills = this.lengthsShown
      ? []
      : [
          ...pills.map((pill, index) => ({ ...pill, dimension: dimensions[index] })),
          ...this.drawSlope(slope, hot, pills),
        ];
    this.lengthPillsRoomId = lengths.roomId;
    afterLengthsDrawn(this);
    afterSplitDrawn(this, pills, dimensions);
    afterDrawDrawn(this, pills, dimensions);
    this.updateStatusLine();
  },

  /**
   * The diagonal whose run, rise and angle show (D11): while its length or one of them is open,
   * or Tab or a pressed pill opens one next (decided 2026-12-21 after the hand test), from the
   * open edit's kept end; null for none.
   */
  shownSlope(lengths) {
    const key = slopeShownKey(this);
    if (!key || this.questionView || lengths.drag.length || !lengths.slope) return null;
    return lengths.slope(key, this.lengthEdit?.keep);
  },

  /**
   * The shown diagonal's triangle and its pills (`draw/slope-triangle.js`), clear of the
   * lengths' (`pills`).
   * @returns {Array<object>} its pills
   */
  drawSlope(slope, hot, pills) {
    if (!slope) return [];
    return drawSlopeTriangle(this.ctx, slope, {
      theme: this.planTheme,
      pixel: lengthPixel(this),
      presentation: this.presentation,
      hot,
      editing: this.lengthEdit?.key ?? null,
      typed: this.onePanel ? (this.lengthEdit?.text ?? null) : null,
      changing: (dimension) => changedSince(this.lengthBaseline, dimension, this.gridSize),
      avoid: pills,
    });
  },
};
