/**
 * What is selected on the plan, by a click or from outside (a list's row, the entry's own element),
 * and how strongly each element is drawn for the entry open.
 */
import {
  applyMarks,
  HIGHLIGHT_FIELDS,
  pickElement,
  picksOn,
  setMarks,
} from '../canvas-selection.js';
import { cancelColumnCorner } from '../column-corners.js';
import { elementAtPath } from '../draw/issue-markers.js';
import { NO_SCOPE, OUT } from '../draw/scope-levels.js';
import { pointInRoom } from './shapes.js';

export const SELECTION_METHODS = {
  /** Selects the element of a row (an index path), as `selectElement`; false if not shown. */
  selectRow(indexPath) {
    const found = elementAtPath(this, indexPath);
    return found ? this.selectElement({ collection: found.collection, id: found.entry.id }) : false;
  },

  /**
   * On a Floor canvas or the plan page, which edit no room's contents, a press on anything inside
   * a room selects the room: what a double-click there opens, and the row the Rooms list marks
   * (2026-11-22). Nothing happens on a canvas scoped to a room.
   * @param {string | null | undefined} roomId
   */
  selectRoomOf(roomId) {
    if (!roomId || this.controller?.scope?.roomId) return;
    this.selectElement({ collection: 'rooms', id: roomId });
  },

  /**
   * Selects an element from outside the canvas (an item of the issues list) as a click on it
   * does, so the selection is reported and the entry's list marks its row.
   * @param {{ collection: string, id: string }} target
   * @returns {boolean} false when the canvas doesn't show it
   */
  selectElement(target) {
    // A locked canvas keeps it as a click's pick (`canvas-selection.js`), unless picks are off.
    if (picksOn(this)) return pickElement(this, target);
    const field = target && HIGHLIGHT_FIELDS[target.collection];
    const entry = field && (this[target.collection] || []).find((item) => item.id === target.id);
    if (!entry) return false;
    this.insertionMark = null;
    for (const other of Object.values(HIGHLIGHT_FIELDS)) this[other] = null;
    this[field] = target.id;
    if (target.collection !== 'rooms' && entry.roomId) this.selectedRoomId = entry.roomId;
    this.render();
    return true;
  },

  /** The front view's click (A2): picks an element, or none (the entry's own again). */
  pickElement(target) {
    if (this.readOnly) return picksOn(this) && pickElement(this, target);
    return target ? this.selectElement(target) : false;
  },

  /** Tells `onSelect` what is selected, when that changes (doors before walls before rooms). */
  reportSelection() {
    if (typeof this.onSelect !== 'function') return;
    const pick = [
      ['wallBeams', 'selectedWallBeamId'],
      ['doors', 'selectedDoorId'],
      ['windows', 'selectedWindowId'],
      ['columns', 'selectedColumnId'],
      ['beams', 'selectedBeamId'],
      ['walls', 'selectedWallId'],
      ['rooms', 'selectedRoomId'],
    ].find(([, field]) => this[field]);
    const key = pick ? `${pick[0]}:${this[pick[1]]}` : '';
    if (key === this.reportedSelection) return;
    this.reportedSelection = key;
    const entry = pick ? (this[pick[0]] || []).find((item) => item.id === this[pick[1]]) : null;
    this.onSelect(entry ? { collection: pick[0], entry } : null);
  },

  /**
   * Marks one element as selected from outside the canvas (a view-only entry shows its element,
   * a hovered list row its own). It is applied again after every data refresh; null clears it.
   * @param {{ collection: 'walls'|'doors'|'windows'|'columns'|'beams'|'rooms', id: string } | null} highlight
   */
  setHighlight(highlight) {
    setMarks(this, highlight);
  },

  applyHighlight() {
    applyMarks(this);
  },

  clearSelection() {
    cancelColumnCorner(this);
    this.insertionMark = null;
    this.selectedRoomId = null;
    this.selectedWallId = null;
    this.selectedDoorId = null;
    this.selectedWindowId = null;
    this.selectedColumnId = null;
    this.selectedBeamId = null;
    this.selectedWallBeamId = null;
    this.wallDragState = null;
    this.openingDragState = null;
    this.columnDragState = null;
    this.beamDragState = null;
    this.beamDraft = null;
    this.hoverState = null;
    this.rooms.forEach((room) => {
      if (room.previewRect) delete room.previewRect;
    });
    this.walls.forEach((wall) => {
      if (wall.previewPoints) delete wall.previewPoints;
    });
    if (Array.isArray(this.doors)) {
      this.doors.forEach((door) => {
        if (door.preview && door.preview.points) {
          delete door.preview;
        }
      });
    }
    if (Array.isArray(this.windows)) {
      this.windows.forEach((window) => {
        if (window.preview && window.preview.points) {
          delete window.preview;
        }
      });
    }
    if (Array.isArray(this.columns)) {
      this.columns.forEach((column) => {
        if (column.preview) {
          delete column.preview;
        }
      });
    }
    if (Array.isArray(this.beams)) {
      this.beams.forEach((beam) => {
        if (beam.preview) {
          delete beam.preview;
        }
      });
    }
    this.updateCursor();
    this.render();
  },

  /** How strongly an element is drawn (`draw/scope-levels.js`). */
  levelOf(collection, entry) {
    return (this.levels || NO_SCOPE).of(collection, entry);
  },

  /** Whether `point` lies on a faded room or wall, outside the room in scope. */
  isFadedAt(point) {
    if (!point || !this.levels) return false;
    const faded = (collection, entry) => this.levelOf(collection, entry) === OUT;
    return (
      (this.rooms || []).some((room) => faded('rooms', room) && pointInRoom(point, room)) ||
      (this.wallFootprints || []).some(
        (wall) =>
          faded('footprints', wall) &&
          wall.polygons.some((vertices) => pointInRoom(point, { vertices }))
      )
    );
  },
};
