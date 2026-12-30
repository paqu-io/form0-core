/**
 * The plan drawn whole, in its order: what is later lies over what is before.
 */
import { drawFloorBelow } from '../draw/floor-below.js';
import { drawGrid as drawPlanGrid } from '../draw/grid.js';
import { drawGuides } from '../draw/guides.js';
import { drawHandle, drawHeading } from '../draw/handles.js';
import { drawInsertionMark } from '../draw/insertion-mark.js';
import { drawPlasterBands, plasterBands } from '../draw/plaster-bands.js';
import { scopeLevels } from '../draw/scope-levels.js';
import { followTyped } from '../covered.js';
import { reportOpeningFlips } from '../opening-flips.js';
import { planText } from '../plan-text.js';
import { drawQuestion } from '../question-mode.js';
import { MODE_DRAW_ROOM } from './modes.js';

export const RENDER_METHODS = {
  /** Where what is drawn by typing starts, and which way it goes: a finger doesn't hover there. */
  drawTypedStart({ corner, start, toward }) {
    const style = { theme: this.planTheme, pixel: this.px(1) };
    if (corner) drawHandle(this.ctx, corner, style);
    else drawHeading(this.ctx, start, toward, style);
  },

  render() {
    if (!this.ctx) return;
    // A move draws once, when all it changes is known (`flushPointerMove`).
    if (this.rendersHeld) {
      this.renderWaits = true;
      return;
    }
    this.updateStatusLine();
    this.reportSelection();
    this.reportPanel();
    this.reportFront();
    this.report3d();

    const ctx = this.ctx;
    const { width, height } = this.canvas;
    // No size yet, neither told (`setSize`) nor the canvas's own: what there is was told above, and
    // is drawn once it has its place.
    if (this.viewWidth === undefined && !width) return;

    // Clear the whole bitmap (no transform)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (this.view3dDrawn()) return this.draw3d();
    this.putOut3d();
    if (this.frontShown()) return this.drawFront();

    // Zoom and pan are in CSS pixels; the pixel ratio maps them onto the bitmap.
    const ratio = this.pixelRatio || 1;
    const scale = this.zoomLevel * ratio;
    ctx.setTransform(scale, 0, 0, scale, this.panOffset.x * ratio, this.panOffset.y * ratio);

    this.drawGrid();

    if (!this.hasFloors) {
      // The overlay covers the canvas in CSS pixels
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.drawNoFloorOverlay();
      return;
    }

    this.levels = scopeLevels({
      roomId: this.controller?.scope?.roomId || null,
      focus: this.focus,
      plan: this,
    });
    this.selectedOutline = null;
    // Names go over every element, whichever is drawn first (`paintNames`).
    this.waitingNames = [];
    this.rooms.forEach((room) => this.drawRoom(room));
    // Over the room surfaces, under this floor's walls (F2).
    drawFloorBelow(this.ctx, this.shownFloorBelow(), { theme: this.planTheme, pixel: this.px(1) });
    // Plaster bands (step 2), over the room surfaces, under the walls.
    if (this.layers?.plaster !== false && this.plastered)
      drawPlasterBands(
        this.ctx,
        plasterBands(this.plasterSurfaces, { unitsPerMetre: this.gridSize, pixel: this.px(1) }),
        {
          theme: this.planTheme,
          levelOf: (surface) => {
            const footprint = (this.wallFootprints || []).find(
              (entry) => entry.id === surface.wallId
            );
            return footprint ? this.levelOf('footprints', footprint) : undefined;
          },
        }
      );

    // The lengths: a gesture's own, else the room's (step 2, 2c), worked out before the walls so
    // the selected element's name can stand past them; drawn last.
    const draftRoom = this.draftRoomRect();
    const lengths = this.planLengths(draftRoom);
    this.nameReach = lengths.reach
      ? {
          roomId: lengths.roomId,
          pixels: lengths.reach * (this.lengthScale || 1),
          side: lengths.side || null,
        }
      : null;

    this.drawPhysicalWalls();
    this.drawSelectedOutline();
    this.walls.forEach((wall) => this.drawWall(wall));
    this.drawHeldCornerWalls();
    this.drawAlignmentGuides();

    // Beams over columns (3a): a beam is overhead, its outline shows across a column.
    this.columns.forEach((column) => this.drawColumn(column));
    this.beams.filter((beam) => this.roomBeamShown(beam)).forEach((beam) => this.drawBeam(beam));

    this.drawOpenings();
    // Wall beams and bands (D1b), over the openings' gaps.
    this.drawWallBeams();
    this.lengthsLaid = this.layLengths(lengths);
    this.paintNames();
    drawInsertionMark(this.ctx, this);
    this.drawEditingCuts();
    this.drawCornerControls();
    this.drawWallGrip();

    if (this.wallDraft && this.wallDraft.start && this.wallDraft.end) {
      this.drawDraftWall(this.wallDraft.start, this.wallDraft.end);
    }

    if (this.beamDraft && this.beamDraft.preview) {
      this.drawDraftBeam(this.beamDraft);
    }

    if (draftRoom) this.drawDraftRoom(draftRoom);
    else if (this.draftStart && this.mode === MODE_DRAW_ROOM)
      drawHandle(this.ctx, this.draftStart, { theme: this.planTheme, pixel: this.px(1) });
    if (this.onePanel && this.drawEdit) this.drawTypedStart(this.drawEdit);
    this.drawLengths(lengths, this.lengthsLaid);
    this.lengthsLaid = null;

    this.drawFindings();
    // A plan question open: what it names, not the gesture's refused ghost (G34).
    if (!this.questionView) this.drawRefusal();
    drawQuestion(this);
    // What is typed next may be elsewhere: the view goes there (one panel, a phone's).
    followTyped(this);

    // Reset transform for any subsequent operations
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // A selected door's or window's flip buttons (door swing and windows, 2026-12-17): told
    // where, when that changed.
    reportOpeningFlips(this);
  },

  drawGrid() {
    drawPlanGrid(this.ctx, {
      bounds: this.getVisibleWorldBounds(),
      metre: this.gridSize,
      zoom: this.zoomLevel,
      pixelRatio: this.pixelRatio || 1,
      theme: this.planTheme,
      measurementSystem: this.presentation?.measurementSystem,
    });
  },

  drawAlignmentGuides() {
    // Lines from what a pull lined up with; rings on what it took below (`draw/guides.js`).
    drawGuides(this.ctx, this.controller?.interaction?.getGuides() || [], {
      theme: this.planTheme,
      pixel: 1 / this.zoomLevel,
    });
  },

  drawNoFloorOverlay() {
    const ctx = this.ctx;
    ctx.save();
    const view = this.getViewSize();
    ctx.fillStyle = this.planTheme.overlay;
    ctx.fillRect(0, 0, view.width, view.height);

    ctx.fillStyle = this.planTheme.labelMuted;
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(planText('plan.floor.addFirst'), view.width / 2, view.height / 2);
    ctx.restore();
  },
};
