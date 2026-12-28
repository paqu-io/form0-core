/**
 * What is selected on the plan, by a click or from outside (a list's row, the entry's own element),
 * and how strongly each element is drawn for the entry open.
 */
import { applyMarks, pickElement, picksOn, setMarks } from '../canvas-selection.js';
import { cancelColumnCorner } from '../column-corners.js';
import { lookAtSelected } from '../covered.js';
import { elementAtPath } from '../draw/issue-markers.js';
import { NO_SCOPE, OUT } from '../draw/scope-levels.js';
import { shownEntry } from '../selected.js';
import { pointInRoom } from './shapes.js';

export const SELECTION_METHODS = {
  /**
   * Selects the element of a row (an index path), as `select`; false if not shown.
   * @param {Array<{ key: string, index: number }>} indexPath
   * @param {{ look?: boolean }} [options] `look`: the view goes to it, in the middle and
   *   large, as to a length that is typed; from Front and 3D to the plan, unless Front shows it
   */
  selectRow(indexPath, { look = false } = {}) {
    const found = elementAtPath(this, indexPath);
    if (!found) return false;
    const selected = this.select({ collection: found.collection, id: found.entry.id });
    if (!selected || !look || this.frontShowsRow(indexPath)) return selected;
    this.hide3d({ atOnce: true });
    this.showPlan();
    lookAtSelected(this);
    return selected;
  },

  /**
   * On a Floor canvas or the plan page, which edit no room's contents, a press on anything inside
   * a room selects the room: what a double-click there opens, and the row the Rooms list marks
   * (2026-11-22). Nothing happens on a canvas scoped to a room.
   * @param {string | null | undefined} roomId
   */
  selectRoomOf(roomId) {
    if (!roomId || this.controller?.scope?.roomId) return;
    this.select({ collection: 'rooms', id: roomId });
  },

  /**
   * Selects an element from outside the canvas (an item of the issues list) as a click on it
   * does, so the selection is reported and the entry's list marks its row.
   * @param {{ collection: string, id: string }} target
   * @returns {boolean} false when the canvas doesn't show it
   */
  select(target) {
    // A locked canvas keeps it as a click's pick (`canvas-selection.js`), unless picks are off.
    if (picksOn(this)) return pickElement(this, target);
    if (!shownEntry(this, target)) return false;
    this.insertionMark = null;
    this.selection = { collection: target.collection, id: target.id };
    this.render();
    return true;
  },

  /** The front view's click (A2): picks an element, or none (the entry's own again). */
  pickElement(target) {
    if (this.readOnly) return picksOn(this) && pickElement(this, target);
    return target ? this.select(target) : false;
  },

  /** Tells what is selected (`reports.js`). */
  reportSelection() {
    const entry = shownEntry(this, this.selection);
    if (!entry) return this.tell('selection', null);
    const { collection, id } = this.selection;
    const { physicalWallId, path } = entry;
    this.tellIfNew('selection', {
      collection,
      id,
      roomId: collection === 'rooms' ? id : entry.roomId,
      path,
      ...(physicalWallId ? { wallId: physicalWallId } : {}),
      ...(collection === 'doors' || collection === 'windows' ? { openingId: entry.subjectId } : {}),
      ...(collection === 'wallBeams' ? { beamId: entry.subjectId } : {}),
    });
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
    this.selection = null;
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
