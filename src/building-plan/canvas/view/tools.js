/**
 * The plan's tools: which one is on, what it may do, and the Add commands.
 */
import { addPlanElement } from '../add-elements.js';
import { cancelColumnCorner } from '../column-corners.js';
import { cancelDraw } from '../draw-typing.js';
import { updateLengthTip } from '../length-tip.js';
import { cancelLengthEdit } from '../length-typing.js';
import { planText } from '../plan-text.js';
import { cancelSplit, steppedPlacement } from '../split-typing.js';
import {
  getCapabilities,
  MODE_DRAW_BEAM,
  MODE_DRAW_COLUMN,
  MODE_DRAW_DOOR,
  MODE_DRAW_ROOM,
  MODE_DRAW_WALL,
  MODE_DRAW_WINDOW,
  MODE_SELECT,
} from './modes.js';
import {
  DEFAULT_COLUMN_HEIGHT_M,
  DEFAULT_COLUMN_VERTICAL_HEIGHT_M,
  DEFAULT_COLUMN_WIDTH_M,
  DEFAULT_DOOR_WIDTH_M,
  DEFAULT_WINDOW_WIDTH_M,
} from './sizes.js';

export const TOOLS_METHODS = {
  setMode(mode) {
    cancelLengthEdit(this);
    cancelColumnCorner(this);
    if (this.splitEdit) cancelSplit(this);
    if (this.drawEdit) cancelDraw(this);
    updateLengthTip(this, null);
    this.insertionMark = null;
    this.hintOverride = null;
    if (this.draftStart) this.controller?.interaction?.reset?.();
    this.draftStart = null;
    this.cornerDragState = null;
    this.pinTarget = null;
    this.cutGesture = false;
    this.cutTarget = this.cutDraft = null;
    const caps = getCapabilities(this.controller);
    const modeAllowed =
      mode === MODE_SELECT ||
      (['split', 'rejoin', 'pin'].includes(mode) && caps.canResize) ||
      (mode === MODE_DRAW_ROOM && caps.canDrawRoom) ||
      (mode === MODE_DRAW_WALL && caps.canDrawWall) ||
      (mode === MODE_DRAW_COLUMN && caps.canDrawColumn) ||
      (mode === MODE_DRAW_BEAM && caps.canDrawBeam) ||
      (mode === MODE_DRAW_DOOR && caps.canDrawDoor) ||
      (mode === MODE_DRAW_WINDOW && caps.canDrawWindow);
    if (!modeAllowed) {
      return;
    }
    this.mode = mode;
    // Split, Rejoin and Pin act on the wall a click finds: an element left selected would suggest
    // otherwise (4e hand test, 2026-12-01). The room stays, the entry's.
    if (['split', 'rejoin', 'pin'].includes(mode))
      this.selectedWallId =
        this.selectedDoorId =
        this.selectedWindowId =
        this.selectedColumnId =
        this.selectedBeamId =
        this.selectedWallBeamId =
          null;

    // Ensure a primary room is selected when entering wall mode
    if (mode === MODE_DRAW_WALL && !this.selectedRoomId && Array.isArray(this.rooms)) {
      const primary = this.rooms.find((room) => room && !room.isDimmed) || this.rooms[0];
      if (primary) {
        this.selectedRoomId = primary.id;
      }
    }
    this.wallDraft = null;
    this.roomDraft = null;
    this.beamDraft = null;
    this.dragState = null;
    this.wallDragState = null;
    this.openingDragState = null;
    this.columnDragState = null;
    this.beamDragState = null;
    this.hoverState = null;
    this.updateCursor();
    this.render();
  },

  /**
   * Whether handles that need these capabilities are drawn: a handle shows only where it can be
   * dragged, in the select tool of an editable canvas.
   * @param {...string} needs `canMove`, `canMoveStructural`, `canResize`
   */
  showsHandles(...needs) {
    if (this.readOnly || this.mode !== MODE_SELECT) return false;
    const caps = getCapabilities(this.controller);
    return needs.every((need) => caps[need]);
  },

  cutAllowed() {
    return Boolean(
      this.controller?.getCutPlacement &&
        this.controller.canEdit() &&
        !this.readOnly &&
        this.controller.toolbarState?.canResize
    );
  },

  updateCutPlacement(point, event) {
    if (!this.cutAllowed()) return;
    // A placed split mark stays until a press moves it (4e).
    if (this.mode === 'split' && this.splitEdit && !this.cutGesture) return;
    const options = {
      roomId: this.controller.scope?.roomId,
      preferredRoomId: this.controller.getActiveRoomId?.() || this.selectedRoomId,
      zoom: this.zoomLevel,
      bypass: Boolean(event.altKey),
    };
    // Split's mark on the step when nothing pulls it (4e).
    this.cutDraft =
      this.mode === 'split'
        ? steppedPlacement(this.controller.getCutPlacement(point, options), this)
        : this.controller.getJoinPlacement(point, options);
    if (this.mode === 'split' && this.cutDraft) this.cutTarget = this.cutDraft;
    this.render();
  },

  /**
   * "Add door", "Add window" or "Add column" (3b): adds one where the selection and the insertion
   * mark say (`add-elements.js`), then selects it. Without the selection it needs, the status line
   * says what to select; where it can't go, a refusal says so.
   * @param {'door' | 'window' | 'column'} kind
   */
  async addElement(kind) {
    const result = await addPlanElement(this, kind, {
      door: { width: DEFAULT_DOOR_WIDTH_M },
      window: { width: DEFAULT_WINDOW_WIDTH_M },
      column: {
        width: DEFAULT_COLUMN_WIDTH_M,
        height: DEFAULT_COLUMN_HEIGHT_M,
        vertical: DEFAULT_COLUMN_VERTICAL_HEIGHT_M,
      },
    });
    if (result.status === 'needs') return this.showHint(result.hintKey);
    if (result.status === 'refused') {
      this.receiveIssues([{ code: 'no_room_to_add', message: planText(result.messageKey) }]);
      return;
    }
    if (result.status !== 'added') return;
    const field = {
      door: 'selectedDoorId',
      window: 'selectedWindowId',
      column: 'selectedColumnId',
    };
    const wallId = this.selectedWallId;
    this.selectedDoorId = this.selectedWindowId = this.selectedColumnId = null;
    this.selectedBeamId = null;
    this[field[kind]] = result.id;
    this.selectedWallId = kind === 'column' ? null : wallId;
    this.insertionMark = null;
    this.render();
  },
};
