/**
 * Names on the plan: their boxes, the selected element's beside its line, all drawn over the
 * elements.
 */
import { nameBeside, nameToward } from '../draw/selection-name.js';
import { drawPlanLabel } from '../draw/symbols.js';
import { pointInRoom } from './shapes.js';

const LABEL_FONT_SIZE = 12;

// Room names are the plan's main labels: a little larger than wall, opening and element names.
const ROOM_LABEL_FONT_SIZE = 14;

const labelFont = (scale = 1, size = LABEL_FONT_SIZE) =>
  `600 ${size * scale}px Inter, system-ui, sans-serif`;
const LABEL_PADDING_X = 6;
const LABEL_PADDING_Y = 4;

export const NAMES_METHODS = {
  computeLabelRect(
    text,
    anchor,
    {
      position = 'top',
      paddingX = LABEL_PADDING_X,
      paddingY = LABEL_PADDING_Y,
      scale = 1,
      strong = false,
    } = {}
  ) {
    if (!this.ctx || !text) return null;
    const ctx = this.ctx;
    // Names keep their size on screen at any zoom (canvas units shrink as the view zooms in).
    scale /= this.zoomLevel || 1;
    ctx.save();
    ctx.font = labelFont(scale, strong ? ROOM_LABEL_FONT_SIZE : LABEL_FONT_SIZE);
    const metrics = ctx.measureText(text);
    const textHeight =
      (metrics.actualBoundingBoxAscent || 8 * scale) +
      (metrics.actualBoundingBoxDescent || 4 * scale);
    const width = metrics.width + paddingX * scale * 2;
    const height = textHeight + paddingY * scale * 2;
    let x = anchor.x - width / 2;
    let y = anchor.y - height;
    if (position === 'bottom') {
      y = anchor.y;
    } else if (position === 'center') {
      y = anchor.y - height / 2;
    }
    ctx.restore();
    return { x, y, width, height };
  },

  /**
   * A name on the plan as plain text with a halo; its rectangle is returned for hit testing.
   * Room names (`strong`) use the label colour, the others the muted one.
   */
  drawLabelBadge(text, anchor, options = {}) {
    if (!this.ctx || !text) return null;
    const rect = this.computeLabelRect(text, anchor, options);
    if (!rect) return null;
    // A faded element's name is grey on the ground (`options.theme`, 1e V1).
    const theme = options.theme || this.planTheme;
    const scale = (options.scale || 1) / (this.zoomLevel || 1);
    const paint = () =>
      drawPlanLabel(
        this.ctx,
        text,
        { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
        {
          font: labelFont(scale, options.strong ? ROOM_LABEL_FONT_SIZE : LABEL_FONT_SIZE),
          color: options.color || (options.strong ? theme.label : theme.labelMuted),
          halo: theme.room,
          haloWidth: 3 * scale,
        }
      );
    if (this.waitingNames) this.waitingNames.push(paint);
    else paint();
    return rect;
  },

  /**
   * The name of a selected wall or opening, beside its line on the room's side, in the selection
   * colour (`draw/selection-name.js`). `clearance`: from the line to the room (half a wall's
   * thickness for an opening drawn on the wall's axis). Returns its rectangle, for hit testing.
   */
  drawSelectedName(text, start, end, roomId, clearance = 0, away = null, lines = []) {
    const room = (this.rooms || []).find((entry) => entry.id === roomId);
    const size = this.computeLabelRect(text, { x: 0, y: 0 }, { position: 'center' });
    if (!size) return null;
    // A selected wall's bands and beams under its name (D1b), placed with it as one block.
    const row = { position: 'center', paddingY: 1 };
    const rows = lines.map((line) => this.computeLabelRect(line, { x: 0, y: 0 }, row));
    const block = {
      width: Math.max(size.width, ...rows.map((entry) => entry?.width || 0)),
      height: size.height + rows.reduce((sum, entry) => sum + (entry?.height || 0), 0),
    };
    // Which side of the line a point is on; `away` (a free wall's body) keeps the name off it.
    const side = (point) =>
      Math.sign((end.x - start.x) * (point.y - start.y) - (end.y - start.y) * (point.x - start.x));
    // Past the lengths on its side, in the room they're about (step 2, S9); a gesture's, any room.
    const here = this.nameReach && (!this.nameReach.roomId || this.nameReach.roomId === roomId);
    const reach = here ? this.px(this.nameReach.pixels) : 0;
    const options = {
      size: block,
      clearance: clearance + reach + this.px(6),
      isInside: (point) =>
        Boolean(room && pointInRoom(point, room)) && (!away || side(point) !== side(away)),
    };
    // A selected free wall's own lengths' side (4d-3), unless its own entry names "This side".
    const toward = here && !away ? this.nameReach.side : null;
    const centre = toward
      ? nameToward(start, end, toward, options)
      : nameBeside(start, end, options);
    let top = centre.y - block.height / 2;
    const rect = this.drawLabelBadge(
      text,
      { x: centre.x, y: top + size.height / 2 },
      { position: 'center', color: this.planTheme.accent }
    );
    top += size.height;
    for (const [index, line] of lines.entries()) {
      const height = rows[index]?.height || 0;
      this.drawLabelBadge(line, { x: centre.x, y: top + height / 2 }, row);
      top += height;
    }
    return rect;
  },

  /** The names of the elements drawn so far, over all of them: a door covered the next wall's. */
  paintNames() {
    const names = this.waitingNames || [];
    this.waitingNames = null;
    names.forEach((paint) => paint());
  },
};
