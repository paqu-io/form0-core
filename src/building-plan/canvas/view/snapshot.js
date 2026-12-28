/**
 * What the plan view takes from its controller: each snapshot's elements, the floor shown, and the
 * selection that still exists.
 */
import { OPENING_STEP_M } from '../opening-snap.js';
import { lazily } from '../../lazily.js';
import { firstShown, primaryRoom, selectionTrail } from '../selected.js';

export const SNAPSHOT_METHODS = {
  subscribeToController() {
    if (!this.controller) return;
    this.unsubscribe = this.controller.subscribe((snapshot) => {
      const prevActiveFloor = this.activeFloorIndex;
      const prevFloorCount = this.floors ? this.floors.length : 0;
      const trail = selectionTrail(this);
      this.front.views.clear();
      this.in3d.data = null;

      this.rooms = snapshot.rooms || [];
      this.walls = snapshot.walls || [];
      this.lengthStep = snapshot.lengthStep || OPENING_STEP_M;
      this.wallFootprints = snapshot.wallFootprints;
      this.editingCuts = snapshot.editingCuts || [];
      this.corners = snapshot.corners || [];
      this.columns = snapshot.columns || [];
      this.beams = snapshot.beams || [];
      // Wall beams and bands per room face (D1a), and the openings' gaps they pass over.
      this.wallBeams = snapshot.wallBeams || [];
      this.physicalOpenings = snapshot.physicalOpenings || [];
      // Problems to fix (4a): a band with one is drawn in the error colour (D1c).
      this.problems = snapshot.problems || [];
      this.tellIfNew('problems', this.problems);
      this.doors = snapshot.doors || [];
      this.windows = snapshot.windows || [];
      this.floors = snapshot.floors || [];
      // The floor directly below, drawn under this one (F2).
      this.floorBelow = snapshot.floorBelow || null;
      // Every visible wall face with its plaster (step 2, core), previews included.
      // Worked out when drawn, and only on a floor with some.
      this.plastered = snapshot.plastered !== false;
      lazily(this, 'plasterSurfaces', () => snapshot.plasterSurfaces || []);
      // What an open plan question names (G34), drawn over the plan.
      this.question = snapshot.question || null;
      this.activeFloorIndex =
        typeof snapshot.activeFloorIndex === 'number' ? snapshot.activeFloorIndex : 0;
      this.hasFloors = this.floors.length > 0;
      if (prevActiveFloor !== this.activeFloorIndex) this.fitPending = true;
      if (prevFloorCount === 0 && this.hasFloors && this.wallFootprints?.length) {
        // Initial framing includes material outside room faces at the floor origin.
        // Later previews and completed gestures never recenter the viewport.
        const points = this.wallFootprints.flatMap((wall) => wall.polygons.flat());
        if (points.length)
          this.panOffset = {
            x: Math.max(0, 8 - Math.min(...points.map((point) => point.x))),
            y: Math.max(0, 8 - Math.min(...points.map((point) => point.y))),
          };
      }

      // The selection follows the plan: an element that is gone leaves its wall selected, or its
      // room; with none, a room is (a question sets the selection aside, G34); a floor switch
      // clears it.
      if (prevActiveFloor !== this.activeFloorIndex || prevFloorCount !== this.floors.length) {
        this.selection = null;
        this.wallDragState = null;
        this.openingDragState = null;
      } else if (this.selection) this.selection = firstShown(this, trail);
      else if (!this.questionView && !this.showsTools()) this.selection = primaryRoom(this);

      this.applyHighlight();
      if (this.fitPending && this.fitPlan({ render: false })) this.fitPending = false;
      this.reportFloors();
      this.updateCursor();
      this.render();
    });
  },

  /** Whether nothing selected is a state to stay in: one panel, showing a floor's tools. */
  showsTools() {
    return this.onePanel && !this.controller?.scope?.roomId;
  },

  /** Tells the floors to choose from (`reports.js`). */
  reportFloors() {
    // In level order (core's `order`; today's engine: as added).
    const all = [...(this.floors || [])].sort(
      (a, b) => (a.order ?? a.index) - (b.order ?? b.index)
    );
    // With a floor or a room open, its own floor's only (2026-11-22); all if it isn't there yet.
    const own = all.filter((floor) => floor.id === this.controller?.scope?.floorId);
    this.tellIfNew('floors', {
      floors: (own.length ? own : all).map((floor) => ({
        id: floor.id ?? null,
        index: floor.index,
        label:
          floor.label ||
          'Floor #' +
            ((typeof floor.displayIndex === 'number' ? floor.displayIndex : floor.index) + 1),
        active: floor.index === this.activeFloorIndex,
        // The floor's row, for the findings the plan page lists (1e, M2).
        rowId: floor.rowId ?? null,
      })),
      // The floor drawn under the one shown, named in the tab row (F2).
      below: this.floorBelow?.label || null,
    });
  },

  /**
   * Shows another floor of the building (`floors`, `reports.js`); a floor's or a room's own is shown
   * by opening it (`open`).
   * @param {string} floorId
   */
  showFloor(floorId) {
    const index = this.floors.find((floor) => floor.id === floorId)?.index;
    if (index === undefined || index === this.activeFloorIndex) return;
    this.selection = null;
    this.wallDragState = null;
    this.dismissMessages();
    this.activeFloorIndex = index;
    this.reportFloors();
    if (this.controller && typeof this.controller.setActiveFloor === 'function') {
      this.controller.setActiveFloor(index);
    }
    this.updateCursor();
    this.render();
  },

  /** The floor below as drawn and fitted to: none while its switch is off (step 2, S4). */
  shownFloorBelow() {
    return this.layers?.floorBelow === false ? null : this.floorBelow;
  },

  getRoomById(roomId) {
    return this.rooms.find((room) => room.id === roomId) || null;
  },

  getRoomRect(roomId) {
    const room = this.getRoomById(roomId);
    if (!room) return null;
    return room.previewRect || room.rect || null;
  },
};
