/**
 * A room's own beams (found, drawn, being drawn) and the beams and bands on its walls.
 */
import { beamOutlineAt, beamPreview, snapBeamEnd } from '../beam-placement.js';
import { formatLength } from '../draw/dimensions.js';
import { drawHandle } from '../draw/handles.js';
import { levelTheme } from '../draw/scope-levels.js';
import { nameAboveLine, nameToward } from '../draw/selection-name.js';
import { drawBeamSymbol } from '../draw/symbols.js';
import { drawWallBeams, shownWallBeams, wallBeamNameAt } from '../draw/wall-beams.js';
import { planText } from '../plan-text.js';
import {
  distance,
  metersToLength,
  pointInRect,
  pointInRoom,
  pointToSegmentDistance,
} from './shapes.js';
import {
  DEFAULT_BEAM_HEIGHT_M,
  DEFAULT_BEAM_WIDTH_M,
  OPENING_HANDLE_RADIUS,
  OPENING_HIT_TOLERANCE,
} from './sizes.js';

export const BEAMS_METHODS = {
  /** A beam's end under `point` (`onlyId`: that beam's only). */
  findBeamHandle(point, onlyId = null) {
    const tolerance = this.px(OPENING_HANDLE_RADIUS + 2);
    if (!Array.isArray(this.beams)) return null;
    for (let i = 0; i < this.beams.length; i += 1) {
      const beam = this.beams[i];
      if (!beam || (onlyId && beam.id !== onlyId)) continue;
      if (beam.isDimmed || !this.roomBeamShown(beam)) continue;
      const start = beam._renderStart;
      const end = beam._renderEnd;
      if (start && distance(point, start) <= tolerance) {
        return { beam, handle: 'start' };
      }
      if (end && distance(point, end) <= tolerance) {
        return { beam, handle: 'end' };
      }
    }
    return null;
  },

  findBeamHit(point) {
    const tolerance = this.px(OPENING_HIT_TOLERANCE);
    if (!Array.isArray(this.beams)) return null;
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const beam = this.beams[i];
      if (!beam) continue;
      if (beam.isDimmed || !this.roomBeamShown(beam)) continue;
      const start = beam._renderStart;
      const end = beam._renderEnd;
      if (start && end) {
        const dist = pointToSegmentDistance(point, start, end);
        if (dist <= tolerance) {
          return { type: 'segment', beam };
        }
      }
      const labelRect = beam._labelRect;
      if (labelRect && pointInRect(point, labelRect)) {
        return { type: 'label', beam };
      }
    }
    return null;
  },

  updateBeamDraft(point) {
    if (!this.beamDraft) return;
    const { roomId, start } = this.beamDraft;
    if (!this.getRoomRect(roomId)) return;
    const current = snapBeamEnd(this, point, { roomId, from: start, width: DEFAULT_BEAM_WIDTH_M });
    this.beamDraft.current = current;
    this.beamDraft.preview = beamPreview(this, roomId, start, current);
  },

  getBeamRenderInfo(beam) {
    const roomRect = this.getRoomRect(beam.roomId);
    if (!roomRect || roomRect.width === 0 || roomRect.height === 0) {
      return null;
    }
    const preview = beam.preview || null;
    const startU = preview ? preview.startU : beam.startU;
    const startV = preview ? preview.startV : beam.startV;
    const endU = preview ? preview.endU : beam.endU;
    const endV = preview ? preview.endV : beam.endV;
    const widthMeters = preview && preview.width != null ? preview.width : beam.width;
    const heightMeters = preview && preview.height != null ? preview.height : beam.height;

    const startPoint = {
      x: roomRect.x + startU * roomRect.width,
      y: roomRect.y + startV * roomRect.height,
    };
    const endPoint = {
      x: roomRect.x + endU * roomRect.width,
      y: roomRect.y + endV * roomRect.height,
    };
    const centerPoint = {
      x: (startPoint.x + endPoint.x) / 2,
      y: (startPoint.y + endPoint.y) / 2,
    };
    const lineWidth = Math.max(
      4,
      metersToLength(heightMeters || DEFAULT_BEAM_HEIGHT_M, this.gridSize)
    );
    const label = beam.displayLabel || beam.label;
    beam._renderStart = startPoint;
    beam._renderEnd = endPoint;
    const widthPx = Math.max(4, metersToLength(widthMeters || DEFAULT_BEAM_WIDTH_M, this.gridSize));
    // Its ends cut along the faces they stop on (3a-3, `beam-placement.js`).
    const outline = beamOutlineAt(this, beam, {
      start: startPoint,
      end: endPoint,
      widthPx,
      moving: Boolean(preview),
    });

    return { startPoint, endPoint, centerPoint, lineWidth, widthPx, outline, label };
  },

  /** Room beams show while Show › Beams is on (D1b); the selected one always. */
  roomBeamShown(beam) {
    return this.layers?.beams !== false || beam.id === this.selectedBeamId;
  },

  drawBeam(beam) {
    beam._labelRect = null;
    const info = this.getBeamRenderInfo(beam);
    if (!info) return;
    const ctx = this.ctx;
    const isSelected = this.selectedBeamId === beam.id;
    const tones = levelTheme(this.planTheme, this.levelOf('beams', beam));
    ctx.save();
    drawBeamSymbol(ctx, info.startPoint, info.endPoint, info.widthPx, {
      theme: tones,
      selected: isSelected,
      pixel: 1 / this.zoomLevel,
      outline: info.outline,
    });

    if (isSelected && this.showsHandles('canResize', 'canMoveStructural'))
      [info.startPoint, info.endPoint].forEach((point, index) =>
        drawHandle(ctx, point, {
          theme: this.planTheme,
          pixel: this.px(1),
          hot: this.isHot(`beam:${beam.id}:${index === 0 ? 'start' : 'end'}`),
        })
      );
    ctx.restore();

    if ((this.shouldShowLabel('beams') || isSelected) && info.label) {
      const labelRect = this.drawLabelBadge(info.label, this.beamNameAt(beam, info, isSelected), {
        position: 'center',
        theme: tones,
        color: isSelected ? this.planTheme.accent : null,
      });
      if (labelRect) {
        beam._labelRect = labelRect;
      }
    } else {
      beam._labelRect = null;
    }
  },

  /**
   * Where a beam's name goes (3a): beside it, half its width and 6 px off its side, above a level
   * beam or left of a plumb one, the other side when that is outside its room; selected, past a
   * gesture's lengths on that side too (S9, as a selected wall's name).
   */
  beamNameAt(beam, info, isSelected) {
    const room = (this.rooms || []).find((entry) => entry.id === beam.roomId);
    const size = this.computeLabelRect(info.label, { x: 0, y: 0 }, { position: 'center' });
    const reach =
      isSelected &&
      this.nameReach &&
      (!this.nameReach.roomId || this.nameReach.roomId === beam.roomId)
        ? this.px(this.nameReach.pixels)
        : 0;
    const options = {
      size: size || { width: 0, height: 0 },
      clearance: info.widthPx / 2 + reach + this.px(6),
      isInside: (point) => Boolean(room && pointInRoom(point, room)),
    };
    // Selected at rest: the side its own lengths stand (4d-3, F4).
    const toward = isSelected && reach ? this.nameReach.side : null;
    return toward
      ? nameToward(info.startPoint, info.endPoint, toward, options)
      : nameAboveLine(info.startPoint, info.endPoint, options);
  },

  drawDraftBeam(draft) {
    if (!draft || !draft.preview) return;
    // As the beam will be drawn (3a): its outline at its width, which stays in the room (not a
    // line as wide as its depth).
    const { startPoint, endPoint } = draft.preview;
    const widthPx = metersToLength(DEFAULT_BEAM_WIDTH_M, this.gridSize);
    drawBeamSymbol(this.ctx, startPoint, endPoint, widthPx, {
      theme: this.planTheme,
      selected: false,
      pixel: 1 / this.zoomLevel,
      // Its ends cut along the faces they stop on, as it will be drawn (3a-3).
      outline: beamOutlineAt(this, null, {
        start: startPoint,
        end: endPoint,
        widthPx,
        moving: true,
        roomId: draft.roomId,
      }),
    });
  },

  /** The wall beam or band whose entry is open (D1c), as the canvas knows it, or null. */
  focusedWallBeamId() {
    return this.focus?.collection === 'wallBeams' &&
      (this.wallBeams || []).some((entry) => entry.id === this.focus.id)
      ? this.focus.id
      : null;
  },

  /** Wall beams and bands (D1b, `draw/wall-beams.js`), and the names of beams added by hand. */
  drawWallBeams() {
    const problemIds = new Set(
      (this.problems || []).flatMap((problem) =>
        problem.elements.filter((element) => element.type === 'beam').map((element) => element.id)
      )
    );
    const items = shownWallBeams({
      wallBeams: this.wallBeams,
      walls: this.walls,
      layers: this.layers,
      selectedWallId: this.selectedWallId,
      selectedWallBeamId: this.selectedWallBeamId || this.focusedWallBeamId(),
      problemIds,
      levelOf: (collection, entry) => this.levelOf(collection, entry),
    });
    const gaps = new Map();
    for (const opening of this.physicalOpenings || [])
      gaps.set(opening.wallId, [...(gaps.get(opening.wallId) || []), opening.polygon || []]);
    drawWallBeams(this.ctx, items, {
      theme: this.planTheme,
      pixel: this.px(1),
      gapsOf: (wallId) => gaps.get(wallId) || [],
    });
    // The selected one's name and height beside it, in its room (D1c).
    const selected = items.find((item) => item.tone === 'accent');
    if (selected) {
      const { entry, face } = selected;
      const [p0, , , p3] = entry.points;
      const height = Number.isFinite(entry.underside)
        ? formatLength(entry.underside, this.presentation, { unit: true })
        : null;
      const text = height
        ? planText('plan.beam.height', { name: entry.displayLabel, height })
        : entry.displayLabel;
      this.drawSelectedName(
        text,
        entry.axisPoints[0],
        entry.axisPoints[1],
        face.roomId,
        Math.hypot(p0.x - p3.x, p0.y - p3.y) / 2
      );
    }
    if (!this.shouldShowLabel('beams')) return;
    for (const { entry, face, level } of items) {
      if (entry.band) continue;
      const room = (this.rooms || []).find((candidate) => candidate.id === face.roomId);
      const size = this.computeLabelRect(
        entry.displayLabel,
        { x: 0, y: 0 },
        { position: 'center' }
      );
      if (!size) continue;
      const centre = wallBeamNameAt(entry, {
        size,
        pixel: this.px(1),
        inRoom: (point) => Boolean(room && pointInRoom(point, room)),
      });
      this.drawLabelBadge(entry.displayLabel, centre, {
        position: 'center',
        theme: levelTheme(this.planTheme, level),
      });
    }
  },
};
