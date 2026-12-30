/**
 * What the plan view says beside the drawing: the status line's text for the tool, an edit core
 * refused, and the marks of rows with problems.
 */
import { groupBuildingPlanIssues } from '../../issue-messages.js';
import { alsoChanges } from '../also-changes.js';
import { drawFindingMarkers, findingMarkerAnchors } from '../draw/issue-markers.js';
import { drawRefusalMarks, refusalArrowStart, refusalOutlines } from '../draw/refusal-marks.js';
import { freeEndRunning, freeMoveRunning } from '../move-one-way.js';
import { MODE_DRAW_BEAM, MODE_DRAW_ROOM, MODE_DRAW_WALL, MODE_SELECT } from './modes.js';

export const STATUS_METHODS = {
  /** The status text for the current tool, or null for drawing tools (they say nothing yet). */
  statusTextKey() {
    if (this.hintOverride) return this.hintOverride;
    if (this.view3dShown()) return 'plan.status.view3dTouch';
    if (this.frontShown()) return 'plan.status.view';
    // While a drag shows lengths, the line names their unit (3-L4); a column's corner (4f-2) and
    // a move Shift keeps to one direction (SM4), or an end it keeps level, the keys that change it
    // too.
    if (this.lengthsShown) {
      const unit = this.presentation?.unitFor?.() === 'ft' ? 'ft' : 'm';
      if (freeEndRunning(this)) return `plan.status.endKeys.${unit}`;
      return this.columnCornerState?.moved || freeMoveRunning(this)
        ? `plan.status.dragKeys.${unit}`
        : `plan.status.lengths.${unit}`;
    }
    // Such a move without lengths (a room on its floor): its keys on their own.
    if (freeMoveRunning(this)) return 'plan.status.moveKeys';
    if (this.mode === 'split') return 'plan.status.split';
    if (this.mode === 'rejoin') return 'plan.status.rejoin';
    if (this.mode === 'pin') return 'plan.status.pin';
    // A drag draws, or a click starts a room, free wall or beam typed by its lengths (4g).
    if (this.mode === MODE_DRAW_ROOM) return 'plan.status.room';
    if (this.mode === MODE_DRAW_WALL) return 'plan.status.wall';
    if (this.mode === MODE_DRAW_BEAM) return 'plan.status.beam';
    if (this.mode !== MODE_SELECT) return null;
    return this.cutAllowed() ? 'plan.status.select' : 'plan.status.view';
  },

  /** What the status line adds about a room's lengths (step 2: S9, S12), or null. */
  statusNoteKey() {
    if (this.hintOverride || this.view3dShown()) return null;
    if (this.frontShown()) {
      if (!this.front.layout.lengths) return null;
    } else {
      if (this.lengthsShown) return null;
      if (this.lengthsNote === 'hidden') return 'plan.status.lengthsHidden';
      if (this.lengthsNote !== 'shown') return null;
    }
    return this.presentation?.unitFor?.() === 'ft'
      ? 'plan.status.lengthsNote.ft'
      : 'plan.status.lengthsNote.m';
  },

  updateStatusLine() {
    // Another room an edit changed goes before the lengths' unit, also under a typed length's keys.
    const others = alsoChanges(this);
    const rooms = others && !this.frontShown() && !this.view3dShown() ? others : null;
    this.tellIfNew('status', {
      hintKey: this.statusTextKey(),
      hintParams: (this.hintOverride && this.hintParams) || null,
      noteKey: rooms?.key ?? this.statusNoteKey(),
      noteParams: rooms?.params ?? null,
    });
  },

  /**
   * Shows a hint in the status line (a command waiting for a selection; a double-click on what the
   * entry can't open, with its `params`) until the next press.
   */
  showHint(key, params = null) {
    this.hintOverride = key;
    this.hintParams = params;
    this.updateStatusLine();
  },

  /**
   * Issues from the controller (an edit core refused) or the host (undo / redo), grouped by
   * message; an empty list clears them. A refusal reported during a gesture keeps where the
   * gesture would have put the element, until the next gesture, × or Esc (1e).
   */
  showIssues(issues) {
    const messages = groupBuildingPlanIssues(issues);
    if (!messages.length && !this.messages.length) return;
    const same =
      messages.length === this.messages.length &&
      messages.every((entry, index) => entry.message === this.messages[index].message);
    this.messages = messages;
    this.messageGhost = messages.length ? this.gestureGhost : null;
    if (!same) {
      this.messageIndex = 0;
      this.reportMessages();
    }
    this.render();
  },

  /** Shows message `index` of several (it wraps), with its outline. */
  showMessage(index) {
    const count = this.messages.length;
    if (!count) return;
    this.messageIndex = ((index % count) + count) % count;
    this.reportMessages();
    this.render();
  },

  dismissMessages() {
    this.showIssues([]);
  },

  reportMessages() {
    const current = this.messages[this.messageIndex];
    this.tell('messages', {
      messages: this.messages.map((entry) => entry.message),
      index: this.messageIndex,
      codes: [...new Set((current?.issues || []).map((issue) => issue.code).filter(Boolean))],
    });
  },

  /** Rows with validation findings (index paths), marked on their elements with a "!" (1e, M2). */
  setFindingMarkers(paths) {
    const markers = Array.isArray(paths) ? paths : [];
    // A frontend works them out again after each edit, the same ones most of the time.
    if (JSON.stringify(markers) === JSON.stringify(this.findingMarkers)) return;
    this.findingMarkers = markers;
    this.render();
  },

  drawFindings() {
    if (!this.findingMarkers.length) return;
    drawFindingMarkers(this.ctx, findingMarkerAnchors(this, this.findingMarkers), {
      color: this.planTheme.error,
      ground: this.planTheme.room,
      zoom: this.zoomLevel,
    });
  },

  /** The ghost, and the outline of the elements the message shown names, over everything. */
  drawRefusal() {
    if (!this.messages.length) return;
    const ghost = this.messageGhost;
    drawRefusalMarks(this.ctx, {
      // The arrow starts where the element is shown now: where it stopped, or where it went back.
      ghost: ghost && { ...ghost, from: refusalArrowStart(this, ghost) },
      outlines: refusalOutlines(this, this.messages[this.messageIndex]?.issues),
      color: this.planTheme.error,
      zoom: this.zoomLevel,
    });
  },
};
