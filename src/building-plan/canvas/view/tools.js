/**
 * The plan's tools: which one is on, what it may do, and the Add commands.
 */
import { addPlanElement } from '../add-elements.js';
import { cancelColumnCorner } from '../column-corners.js';
import { cancelDraw } from '../draw-typing.js';
import { updateLengthTip } from '../length-tip.js';
import { cancelLengthEdit } from '../length-typing.js';
import { planText } from '../plan-text.js';
import { cancelSplit, startSplit, steppedPlacement, wallToSplit } from '../split-typing.js';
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
import { primaryRoom, selectedRoom, selectedRoomId } from '../selected.js';

export const TOOLS_METHODS = {
  /**
   * Turns a tool on: 'select', 'draw-room', 'draw-wall', 'draw-beam', 'split', 'rejoin' or 'pin'
   * ('draw-column', 'draw-door' and 'draw-window' too; `addElement` is the usual way for those). One
   * that what is open doesn't allow leaves the tool there was; on Front and in 3D there is only 'select'.
   * Split starts on the wall selected (`startSplit`).
   */
  setTool(mode) {
    if (mode !== MODE_SELECT && (this.frontShown() || this.view3dShown())) return;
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
    const toSplit = mode === 'split' && this.mode !== mode ? wallToSplit(this) : null;
    this.mode = mode;
    // Split, Rejoin and Pin act on the wall a click finds: an element left selected would suggest
    // otherwise (4e hand test, 2026-12-01). The room stays, the entry's; and for a panel, the wall
    // its Split is on.
    if (['split', 'rejoin', 'pin'].includes(mode) && !(toSplit && this.onePanel))
      this.selection = selectedRoom(this);

    // Ensure a primary room is selected when entering wall mode
    if (mode === MODE_DRAW_WALL && !selectedRoom(this)) this.selection = primaryRoom(this);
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
    this.tell('tool', mode);
    if (toSplit) startSplit(this, toSplit);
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
        getCapabilities(this.controller).canResize
    );
  },

  updateCutPlacement(point, event) {
    if (!this.cutAllowed()) return;
    // A placed split mark stays until a press moves it (4e).
    if (this.mode === 'split' && this.splitEdit && !this.cutGesture) return;
    const options = {
      roomId: this.controller.scope?.roomId,
      preferredRoomId: this.controller.getActiveRoomId?.() || selectedRoomId(this),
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
      this.showIssues([{ code: 'no_room_to_add', message: planText(result.messageKey) }]);
      return;
    }
    if (result.status !== 'added') return;
    this.selectDrawn(`${kind}s`, result.id);
    this.insertionMark = null;
    this.render();
  },
};
