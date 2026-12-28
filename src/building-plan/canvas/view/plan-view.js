/**
 * The building plan on a 2D canvas, for every frontend: it follows a controller
 * (`BuildingPlanCanvasController`), draws the plan, and turns a pointer's gestures into its edits.
 * It has no DOM. How a frontend uses it, and the names it can count on: `../index.js`. Its methods
 * are in the files beside this one, by subject.
 */
import { createBuildingPlanPresentation } from '../../presentation.js';
import { DEFAULT_PLAN_THEME } from '../draw/plan-theme.js';
import { frontState } from '../front/front-place.js';
import { cancelLengthEdit } from '../length-typing.js';
import { view3dState } from '../view-3d/view-3d-place.js';
import { stopViewMotion } from '../view-motion.js';
import { MODE_SELECT } from './modes.js';
import { DEFAULT_GRID_SIZE } from './sizes.js';
import { BEAM_GESTURES_METHODS } from './beam-gestures.js';
import { BEAMS_METHODS } from './beams.js';
import { COLUMN_GESTURES_METHODS } from './column-gestures.js';
import { COLUMNS_METHODS } from './columns.js';
import { CORNERS_METHODS } from './corners.js';
import { DRAG_LENGTHS_METHODS } from './drag-lengths.js';
import { FRONT_METHODS } from './front.js';
import { FRONT_TOUCH_METHODS } from './front-touch.js';
import { GESTURES_METHODS } from './gestures.js';
import { HOVER_METHODS } from './hover.js';
import { LENGTHS_METHODS } from './lengths.js';
import { NAMES_METHODS } from './names.js';
import { OPENING_GESTURES_METHODS } from './opening-gestures.js';
import { OPENING_EDITS_METHODS } from './opening-edits.js';
import { OPENINGS_METHODS } from './openings.js';
import { PANEL_METHODS } from './panel.js';
import { RENDER_METHODS } from './render.js';
import { REPORTS_METHODS } from './reports.js';
import { ROOM_GESTURES_METHODS } from './room-gestures.js';
import { ROOMS_METHODS } from './rooms.js';
import { SELECTION_METHODS } from './selection.js';
import { SNAPSHOT_METHODS } from './snapshot.js';
import { STATUS_METHODS } from './status.js';
import { TOOL_GESTURES_METHODS } from './tool-gestures.js';
import { TOOLS_METHODS } from './tools.js';
import { TOUCH_METHODS } from './touch.js';
import { VIEW_3D_METHODS } from './view-3d.js';
import { VIEW_3D_TOUCH_METHODS } from './view-3d-touch.js';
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
  /** The view's units in a metre: given to the controller (`gridSize`), it starts in them. */
  static gridSize = DEFAULT_GRID_SIZE;
  /**
   * @param {object} options
   * @param {object} options.controller the plan's `BuildingPlanCanvasController`
   * @param {object} [options.presentation] `createBuildingPlanPresentation`: language and units
   * @param {object} [options.labelSettings] which elements show their name (`setLabelSettings`)
   * @param {boolean} [options.readOnly] nothing is edited, whatever is open
   * @param {boolean} [options.lockedSelection] a click selects even when read only
   * @param {boolean} [options.windowSwing] windows show how they open, and their buttons
   * @param {boolean} [options.onePanel] the frontend shows the tools and what is selected in one
   *   place (a phone's panel): a floor's rooms are selected only by a tap, and a drawing tool gives
   *   way to Select once it drew
   * @param {number} [options.lengthScale] how much larger than on a web page the lengths are drawn
   */
  constructor({
    controller,
    labelSettings = {},
    presentation,
    readOnly = false,
    lockedSelection = false,
    windowSwing = false,
    onePanel = false,
    lengthScale = 1,
  }) {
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
    this.lockedSelection = lockedSelection;
    this.windowSwing = windowSwing;
    this.onePanel = onePanel;
    this.lengthScale = lengthScale;

    this.mode = MODE_SELECT;
    // An element marked from outside (a view-only entry, a hovered list row): { collection, id }.
    this.highlight = null;
    // The entry's own element (1e, V1), and the scope levels of the last render.
    this.focus = null;
    this.levels = null;
    // The view fits the plan once it has rooms and a size (on open, after a floor switch).
    this.fitPending = true;
    // How much of its bottom is covered, in screen pixels (`covered.js`).
    this.covered = 0;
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
    // The one element selected, { collection, id } (`selected.js`), or null.
    this.selection = null;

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
    this.controller?.setGridSize?.(this.gridSize);

    // Zoom and pan (always allowed, even in readOnly mode)
    this.zoomLevel = 1;
    this.panOffset = { x: 0, y: 0 };
    this.isPanning = false;
    this.panStartPoint = null;
    this.panStartOffset = null;

    // The fingers down and what they do (`touch.js`), and the frame that shows the view they moved;
    // Front and 3D, which can take the plan's place (`front.js`, `view-3d.js`), and what draws 3D.
    this.touch = null;
    this.touchFrame = null;
    this.front = frontState();
    this.in3d = view3dState();
    this.scene3d = null;
    this.sceneLit = false;

    this.unsubscribe = null;
  }

  /** Follows the controller from now on, and draws: the whole building, unless it has more open. */
  start() {
    if (this.controller && !this.controller.scope) this.controller.setScope?.(null);
    this.subscribeToController();
    this.render();
  }

  /**
   * Opens a floor (`{ floorId }`) or a room (`{ roomId }`): it is shown, fitted to the view, and
   * what belongs there can be edited (`canvas-scope.js`); null, the whole building, to look at.
   * What is open already only stays so.
   * @param {{ floorId?: string | null, roomId?: string | null } | null} scope
   */
  open(scope) {
    const { floorId = null, roomId = null } = this.controller.scope || {};
    this.controller.setScope(scope);
    const now = this.controller.scope;
    if (now.floorId === floorId && now.roomId === roomId) return;
    this.leaveFront();
    this.leave3d();
    this.dismissMessages();
    this.setTool(MODE_SELECT);
    this.clearSelection();
    this.fitPlan();
  }

  /**
   * Changes what the constructor was given.
   * @param {{ readOnly?: boolean, lockedSelection?: boolean, windowSwing?: boolean }} options
   */
  setOptions({
    readOnly = this.readOnly,
    lockedSelection = this.lockedSelection,
    windowSwing = this.windowSwing,
  }) {
    Object.assign(this, { readOnly, lockedSelection, windowSwing });
    this.render();
  }

  /** Stops what runs (a length being typed, a move of the view, frames) and the following. */
  destroy() {
    stopViewMotion(this);
    this.leaveFront();
    this.leave3d();
    cancelLengthEdit(this);
    this.stopEdgePan();
    if (this.moveFrame != null) this.cancelFrame(this.moveFrame);
    if (this.touchFrame != null) this.cancelFrame(this.touchFrame);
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
    this.sceneLit = Boolean(this.scene3d);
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
    if (changed) this.render();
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

  /**
   * What the plan shows (step 2), each on unless false but `bands`: `lengths` a room's lengths (a
   * drag's always show), `plaster`, `floorBelow` (and its pulls on a drag), `beams`, and `bands`,
   * every wall's ring beam, lintel and sill bands, off unless true.
   * @param {{ lengths?: boolean, plaster?: boolean, floorBelow?: boolean, beams?: boolean,
   *   bands?: boolean }} layers
   */
  setLayers(layers) {
    this.layers = { ...layers };
    this.controller?.setFloorBelowPulls?.(this.layers.floorBelow !== false);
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
  FRONT_METHODS,
  FRONT_TOUCH_METHODS,
  GESTURES_METHODS,
  HOVER_METHODS,
  LENGTHS_METHODS,
  NAMES_METHODS,
  OPENING_GESTURES_METHODS,
  OPENING_EDITS_METHODS,
  OPENINGS_METHODS,
  PANEL_METHODS,
  RENDER_METHODS,
  REPORTS_METHODS,
  ROOM_GESTURES_METHODS,
  ROOMS_METHODS,
  SELECTION_METHODS,
  SNAPSHOT_METHODS,
  STATUS_METHODS,
  TOOL_GESTURES_METHODS,
  TOOLS_METHODS,
  TOUCH_METHODS,
  VIEW_3D_METHODS,
  VIEW_3D_TOUCH_METHODS,
  WALL_GESTURES_METHODS,
  WALL_PICKING_METHODS,
  WALLS_METHODS,
  ZOOM_METHODS
);
