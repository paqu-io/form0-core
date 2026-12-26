/**
 * The building plan on a 2D canvas, for every frontend: it follows a controller
 * (`BuildingPlanCanvasController`), draws the plan, and turns a pointer's gestures into its edits.
 * It has no DOM. A frontend extends it with its screen (the web's: form0-react's `plan-canvas.js`):
 * - `ctx`, a 2D context, and `canvas`, what it draws on, whose `width` and `height` are the
 *   bitmap's; `setSize` sets them from the box on screen;
 * - what the plan asks of the screen: `tell`, `setCursor`, `holdPointer`, `releasePointer`,
 *   `nextFrame`, `cancelFrame`, `lessMotion` (see `index.js`).
 *
 * Then it calls `start()`, gives the pointer (`gestures.js`: `pointerDown`, `pointerMove`,
 * `pointerUp`, `pointerCancel`, `pointerLeave`, `doubleClick`), the wheel (`wheelZoom`) and the
 * keys (`dragKey`, `escapeKey`), and `destroy()` when the plan closes.
 *
 * Its methods are in the files beside this one, by subject.
 */
import { createBuildingPlanPresentation } from '../../presentation.js';
import { DEFAULT_PLAN_THEME } from '../draw/plan-theme.js';
import { cancelLengthEdit } from '../length-typing.js';
import { stopViewMotion } from '../view-motion.js';
import { MODE_SELECT } from './modes.js';
import { DEFAULT_GRID_SIZE } from './sizes.js';
import { BEAM_GESTURES_METHODS } from './beam-gestures.js';
import { BEAMS_METHODS } from './beams.js';
import { COLUMN_GESTURES_METHODS } from './column-gestures.js';
import { COLUMNS_METHODS } from './columns.js';
import { CORNERS_METHODS } from './corners.js';
import { DRAG_LENGTHS_METHODS } from './drag-lengths.js';
import { GESTURES_METHODS } from './gestures.js';
import { HOVER_METHODS } from './hover.js';
import { LENGTHS_METHODS } from './lengths.js';
import { NAMES_METHODS } from './names.js';
import { OPENING_GESTURES_METHODS } from './opening-gestures.js';
import { OPENING_EDITS_METHODS } from './opening-edits.js';
import { OPENINGS_METHODS } from './openings.js';
import { RENDER_METHODS } from './render.js';
import { ROOM_GESTURES_METHODS } from './room-gestures.js';
import { ROOMS_METHODS } from './rooms.js';
import { SELECTION_METHODS } from './selection.js';
import { SNAPSHOT_METHODS } from './snapshot.js';
import { STATUS_METHODS } from './status.js';
import { TOOL_GESTURES_METHODS } from './tool-gestures.js';
import { TOOLS_METHODS } from './tools.js';
import { WALL_GESTURES_METHODS } from './wall-gestures.js';
import { WALL_PICKING_METHODS } from './wall-picking.js';
import { WALLS_METHODS } from './walls.js';
import { ZOOM_METHODS } from './zoom.js';

const DEFAULT_LABEL_SETTINGS = {
  rooms: true,
  walls: true,
  doors: true,
  windows: true,
  columns: true,
  beams: true,
};

export class PlanView {
  constructor({
    controller,
    labelSettings = {},
    presentation,
    readOnly = false,
    onFloorTabs = null,
    onStatus = null,
    onMessages = null,
  }) {
    // The host draws the floor tabs from this report.
    this.onFloorTabs = typeof onFloorTabs === 'function' ? onFloorTabs : null;
    // ...and the status line: the tool's hint (onStatus) and an edit core refused (onMessages).
    this.onStatus = typeof onStatus === 'function' ? onStatus : null;
    this.onMessages = typeof onMessages === 'function' ? onMessages : null;
    // A refused edit (1e): its messages, the one shown, and where the gesture would have put the
    // element (the ghost of the running gesture, and the one kept with the messages).
    this.messages = [];
    this.messageIndex = 0;
    this.gestureGhost = null;
    this.messageGhost = null;
    // Rows with validation findings, marked on their elements (1e, M2): index paths.
    this.findingMarkers = [];
    this.controller = controller;
    this.presentation = presentation || createBuildingPlanPresentation();
    // The step drags land on, from the plan's units (4c); the door question's language (G33).
    this.controller?.setMeasurementSystem?.(this.presentation.measurementSystem);
    this.controller?.setLocale?.(this.presentation.locale);
    this.labelSettings = { ...DEFAULT_LABEL_SETTINGS, ...labelSettings };
    this.readOnly = readOnly;

    this.mode = MODE_SELECT;
    // An element marked from outside (a view-only entry, a hovered list row): { collection, id }.
    this.highlight = null;
    // The entry's own element (1e, V1), and the scope levels of the last render.
    this.focus = null;
    this.levels = null;
    // The view fits the plan once it has rooms and a size (on open, after a floor switch).
    this.fitPending = true;
    this.rooms = [];
    this.walls = [];
    this.doors = [];
    this.windows = [];
    this.columns = [];
    this.beams = [];
    this.wallBeams = [];
    this.physicalOpenings = [];
    this.floors = [];
    this.activeFloorIndex = 0;
    this.hasFloors = false;
    this.selectedRoomId = null;
    this.selectedWallId = null;
    this.selectedDoorId = null;
    this.selectedWindowId = null;
    this.selectedColumnId = null;
    this.selectedBeamId = null;
    this.selectedWallBeamId = null;

    this.dragState = null;
    this.wallDragState = null;
    this.openingDragState = null;
    this.columnDragState = null;
    this.beamDragState = null;
    this.wallDraft = null;
    this.roomDraft = null;
    this.beamDraft = null;
    this.hoverState = null;

    this.gridSize = DEFAULT_GRID_SIZE;
    if (this.controller && typeof this.controller.setGridSize === 'function') {
      this.controller.setGridSize(this.gridSize);
    }

    // Zoom and pan state
    this.zoomLevel = 1;
    this.panOffset = { x: 0, y: 0 };
    this.onZoomChange = null; // Callback for React integration

    // Panning state (always allowed, even in readOnly mode)
    this.isPanning = false;
    this.panStartPoint = null;
    this.panStartOffset = null;

    this.unsubscribe = null;
  }

  /** Follows the controller from now on, and draws. */
  start() {
    this.subscribeToController();
    this.render();
  }

  /** Stops what runs (a length being typed, a move of the view, frames) and the following. */
  destroy() {
    stopViewMotion(this);
    cancelLengthEdit(this);
    this.stopEdgePan();
    if (this.moveFrame != null) this.cancelFrame(this.moveFrame);
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  /**
   * Colours from the form theme, resolved by the host (`draw/plan-theme.js`).
   * @param {typeof DEFAULT_PLAN_THEME} theme
   */
  setTheme(theme) {
    this.theme = theme || null;
    this.render();
  }

  /** The colours in use: the host's theme, or the light defaults until it arrives. */
  get planTheme() {
    return this.theme || DEFAULT_PLAN_THEME;
  }

  setLabelSettings(settings = {}) {
    const next = { ...DEFAULT_LABEL_SETTINGS, ...settings };
    const changed = Object.keys(DEFAULT_LABEL_SETTINGS).some(
      (key) => this.labelSettings[key] !== next[key]
    );
    this.labelSettings = next;
    if (changed) {
      this.render();
    }
  }

  shouldShowLabel(type) {
    if (!this.labelSettings) return true;
    if (Object.prototype.hasOwnProperty.call(this.labelSettings, type)) {
      return Boolean(this.labelSettings[type]);
    }
    return true;
  }

  setPresentation(presentation) {
    this.presentation = presentation;
    this.controller?.setMeasurementSystem?.(presentation?.measurementSystem);
    this.controller?.setLocale?.(presentation?.locale);
  }

  /**
   * The entry's own element, { collection, id } (1e, V1): drawn in full, the rest of its room at
   * half strength. Unlike `highlight`, a hovered list row doesn't change it.
   */
  setFocus(focus) {
    this.focus = focus || null;
    this.render();
  }

  /** What the plan shows (step 2): the Show menu's switches, `{ floorBelow }`. */
  setLayers(layers) {
    this.layers = { ...layers };
    this.render();
  }
}

// Its methods, a file per subject.
Object.assign(
  PlanView.prototype,
  BEAM_GESTURES_METHODS,
  BEAMS_METHODS,
  COLUMN_GESTURES_METHODS,
  COLUMNS_METHODS,
  CORNERS_METHODS,
  DRAG_LENGTHS_METHODS,
  GESTURES_METHODS,
  HOVER_METHODS,
  LENGTHS_METHODS,
  NAMES_METHODS,
  OPENING_GESTURES_METHODS,
  OPENING_EDITS_METHODS,
  OPENINGS_METHODS,
  RENDER_METHODS,
  ROOM_GESTURES_METHODS,
  ROOMS_METHODS,
  SELECTION_METHODS,
  SNAPSHOT_METHODS,
  STATUS_METHODS,
  TOOL_GESTURES_METHODS,
  TOOLS_METHODS,
  WALL_GESTURES_METHODS,
  WALL_PICKING_METHODS,
  WALLS_METHODS,
  ZOOM_METHODS
);
