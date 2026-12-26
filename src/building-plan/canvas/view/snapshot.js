/**
 * What the plan view takes from its controller: each snapshot's elements, the floor shown, and the
 * selection that still exists.
 */
import { OPENING_STEP_M } from '../opening-snap.js';

export const SNAPSHOT_METHODS = {
  subscribeToController() {
    if (!this.controller) return;
    this.unsubscribe = this.controller.subscribe((snapshot) => {
      const prevActiveFloor = this.activeFloorIndex;
      const prevFloorCount = this.floors ? this.floors.length : 0;

      this.rooms = snapshot.rooms || [];
      this.walls = snapshot.walls || [];
      this.lengthStep = snapshot.lengthStep || OPENING_STEP_M;
      this.wallFootprints = snapshot.wallFootprints;
      this.editingCuts = snapshot.editingCuts || [];
      this.columns = snapshot.columns || [];
      this.beams = snapshot.beams || [];
      // Wall beams and bands per room face (D1a), and the openings' gaps they pass over.
      this.wallBeams = snapshot.wallBeams || [];
      this.physicalOpenings = snapshot.physicalOpenings || [];
      // Problems to fix (4a): a band with one is drawn in the error colour (D1c).
      this.problems = snapshot.problems || [];
      this.doors = snapshot.doors || [];
      this.windows = snapshot.windows || [];
      this.floors = snapshot.floors || [];
      // The floor directly below, drawn under this one (F2).
      this.floorBelow = snapshot.floorBelow || null;
      // Every visible wall face with its plaster (step 2, core), previews included.
      this.plasterSurfaces = snapshot.plasterSurfaces || [];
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

      // Auto-select a primary room (preferring non-dimmed) when none is selected; none while a
      // question sets the selection aside (G34).
      if (
        !this.questionView &&
        !this.selectedRoomId &&
        Array.isArray(this.rooms) &&
        this.rooms.length > 0
      ) {
        const primary = this.rooms.find((room) => room && !room.isDimmed) || this.rooms[0];
        if (primary) {
          this.selectedRoomId = primary.id;
        }
      }

      if (prevActiveFloor !== this.activeFloorIndex || prevFloorCount !== this.floors.length) {
        this.selectedRoomId = null;
        this.selectedWallId = null;
        this.wallDragState = null;
        this.selectedDoorId = null;
        this.selectedWindowId = null;
        this.openingDragState = null;
      } else {
        if (this.selectedRoomId && !this.rooms.find((room) => room.id === this.selectedRoomId)) {
          this.selectedRoomId = null;
        }
        if (this.selectedWallId && !this.walls.find((wall) => wall.id === this.selectedWallId)) {
          this.selectedWallId = null;
        }
        if (this.selectedDoorId && !this.doors.find((door) => door.id === this.selectedDoorId)) {
          this.selectedDoorId = null;
        }
        if (
          this.selectedWindowId &&
          !this.windows.find((window) => window.id === this.selectedWindowId)
        ) {
          this.selectedWindowId = null;
        }
        if (
          this.selectedColumnId &&
          !this.columns.find((column) => column.id === this.selectedColumnId)
        ) {
          this.selectedColumnId = null;
        }
        if (this.selectedBeamId && !this.beams.find((beam) => beam.id === this.selectedBeamId)) {
          this.selectedBeamId = null;
        }
        if (
          this.selectedWallBeamId &&
          !this.wallBeams.find((entry) => entry.id === this.selectedWallBeamId)
        )
          this.selectedWallBeamId = null;
      }

      this.applyHighlight();
      if (this.fitPending && this.fitToContent({ render: false })) this.fitPending = false;
      this.renderFloorTabs();
      this.updateCursor();
      this.render();
    });
  },

  renderFloorTabs() {
    // Tabs in level order (core's `order`; today's engine: as added).
    const floors = [...(this.floors || [])].sort(
      (a, b) => (a.order ?? a.index) - (b.order ?? b.index)
    );
    this.onFloorTabs?.({
      tabs: floors.map((floor) => ({
        index: floor.index,
        label:
          floor.label ||
          'Floor #' +
            ((typeof floor.displayIndex === 'number' ? floor.displayIndex : floor.index) + 1),
        active: floor.index === this.activeFloorIndex,
        // The floor's row, for the findings the plan page lists (1e, M2).
        rowId: floor.rowId ?? null,
        id: floor.id ?? null,
      })),
      // The floor drawn under the one shown, named in the tab row (F2).
      below: this.floorBelow?.label || null,
    });
  },

  handleFloorTabClick(index) {
    if (index === this.activeFloorIndex) {
      return;
    }
    this.selectedRoomId = null;
    this.selectedWallId = null;
    this.wallDragState = null;
    this.dismissMessages();
    this.activeFloorIndex = index;
    this.renderFloorTabs();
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
