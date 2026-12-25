/**
 * Plan symbols in one ink colour, following drafting conventions: an opening is cut into its
 * wall, a column is cut (filled like a wall), a beam sits above the cut (dashed). Selection is
 * the accent. All lengths are canvas units; `pixel` is one screen pixel in canvas units.
 */

/**
 * @typedef {{ startPoint: {x:number,y:number}, endPoint: {x:number,y:number},
 *   perpendicular: {x:number,y:number} }} OpeningGeometry
 * @typedef {{ thickness: number, theme: Record<string,string>, selected?: boolean,
 *   pixel: number, swing?: DoorSwing | null }} SymbolOptions
 * @typedef {{ hinge: 'start' | 'end' | null, side: 1 | -1, sashes?: 1 | 2 }} DoorSwing core's,
 *   in the drawn door's or window's frame: the hinge at its start or end point (none on a double
 *   casement), the leaf or sashes along `perpendicular` (1) or not (-1); a window's sashes
 */

function line(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

const offset = (point, normal, distance) => ({
  x: point.x + normal.x * distance,
  y: point.y + normal.y * distance,
});

/** Clears the wall band where the opening is and draws its two jambs. */
function cut(ctx, geometry, { thickness, theme, selected, pixel }) {
  const { startPoint, endPoint, perpendicular: n } = geometry;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = theme.room;
  ctx.lineWidth = thickness + pixel;
  line(ctx, startPoint, endPoint);
  ctx.strokeStyle = selected ? theme.accent : theme.symbol;
  ctx.lineWidth = (selected ? 2 : 1.25) * pixel;
  for (const end of [startPoint, endPoint])
    line(ctx, offset(end, n, -thickness / 2), offset(end, n, thickness / 2));
}

/**
 * A leaf or sash open square to the wall from its hinge jamb (`hinge`), on the face of the side it
 * opens to (`n`, a unit normal), `length` long, and a thin quarter arc from its tip to `latch` on
 * that face, the short way round (door swing, symbol B, and windows, 2026-12-17).
 */
function drawLeaf(ctx, { hinge, latch, n, length, thickness, selected, pixel }) {
  const pivot = offset(hinge, n, thickness / 2);
  const tip = offset(pivot, n, length);
  const jamb = offset(latch, n, thickness / 2);
  ctx.lineCap = 'butt';
  ctx.lineWidth = (selected ? 2 : 1.25) * pixel;
  line(ctx, pivot, tip);
  const from = Math.atan2(tip.y - pivot.y, tip.x - pivot.x);
  const to = Math.atan2(jamb.y - pivot.y, jamb.x - pivot.x);
  const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  ctx.lineWidth = (selected ? 1.25 : 0.75) * pixel;
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, length, from, to, turn < 0);
  ctx.stroke();
}

/** The swing's normal: the drawn axis's perpendicular, or the other way. */
const swingNormal = (geometry, swing) => ({
  x: geometry.perpendicular.x * swing.side,
  y: geometry.perpendicular.y * swing.side,
});

/**
 * A door: the cut, a dashed threshold line, and its leaf and swing (door swing, symbol B,
 * 2026-12-17): the leaf open square to the wall from the hinge jamb, on the face of the side it
 * opens to, as long as the door is wide, and a thin quarter arc from its tip to the other jamb.
 * Without `swing` (none given), the cut and the threshold only.
 * @param {CanvasRenderingContext2D} ctx
 * @param {OpeningGeometry} geometry
 * @param {SymbolOptions} options
 */
export function drawDoorSymbol(ctx, geometry, options) {
  ctx.save();
  cut(ctx, geometry, options);
  const { theme, selected, pixel, swing, thickness } = options;
  const ink = selected ? theme.accent : theme.symbol;
  ctx.strokeStyle = ink;
  ctx.lineWidth = (selected ? 2 : 1) * pixel;
  ctx.setLineDash([3 * pixel, 3 * pixel]);
  line(ctx, geometry.startPoint, geometry.endPoint);
  ctx.setLineDash([]);
  const { startPoint, endPoint } = geometry;
  const width = Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y);
  if (swing && width > 0) {
    const [hinge, latch] = swing.hinge === 'end' ? [endPoint, startPoint] : [startPoint, endPoint];
    const n = swingNormal(geometry, swing);
    drawLeaf(ctx, { hinge, latch, n, length: width, thickness, selected, pixel });
  }
  ctx.restore();
}

/**
 * A window: the cut, two glass lines and a thin middle line, all solid; with a `swing` (windows,
 * 2026-12-17), its sash drawn as a door's leaf: a single casement's from the hinge jamb, the
 * window's width long; a double casement's two (`sashes` 2, no `hinge`) from both jambs, half the
 * width each, their arcs meeting in the middle. A double casement also gets a line square to the
 * wall at its middle, across the band face to face, at the glass lines' weight, where the sashes
 * meet, so it reads apart from a single. `showSwing` false (`FormRenderer`'s
 * `buildingPlanWindowSwing` off, its default): no sash nor arc, the double's line still drawn.
 * @param {CanvasRenderingContext2D} ctx
 * @param {OpeningGeometry} geometry
 * @param {SymbolOptions & { showSwing?: boolean }} options
 */
export function drawWindowSymbol(ctx, geometry, options) {
  ctx.save();
  cut(ctx, geometry, options);
  const { theme, selected, pixel, thickness, swing, showSwing = true } = options;
  const n = geometry.perpendicular;
  const glass = (selected ? 2 : 1.25) * pixel;
  ctx.strokeStyle = selected ? theme.accent : theme.symbol;
  ctx.lineWidth = glass;
  for (const side of [-1, 1])
    line(
      ctx,
      offset(geometry.startPoint, n, side * thickness * 0.22),
      offset(geometry.endPoint, n, side * thickness * 0.22)
    );
  ctx.lineWidth = 0.75 * pixel;
  line(ctx, geometry.startPoint, geometry.endPoint);
  const { startPoint, endPoint } = geometry;
  const width = Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y);
  if (!swing || width <= 0) {
    ctx.restore();
    return;
  }
  const middle = { x: (startPoint.x + endPoint.x) / 2, y: (startPoint.y + endPoint.y) / 2 };
  if (swing.sashes === 2) {
    ctx.lineWidth = glass;
    line(ctx, offset(middle, n, -thickness / 2), offset(middle, n, thickness / 2));
  }
  if (showSwing) {
    const normal = swingNormal(geometry, swing);
    const leaf = (hinge, latch, length) =>
      drawLeaf(ctx, { hinge, latch, n: normal, length, thickness, selected, pixel });
    if (swing.sashes === 2) {
      leaf(startPoint, middle, width / 2);
      leaf(endPoint, middle, width / 2);
    } else if (swing.hinge === 'end') leaf(endPoint, startPoint, width);
    else leaf(startPoint, endPoint, width);
  }
  ctx.restore();
}

/** How opaque a column's fill is (after the unit 3 hand test: see-through, not solid). */
const COLUMN_FILL_ALPHA = 0.55;

/**
 * A column, cut by the plan, as the toolbar icon draws it: its outline and both diagonals in the
 * wall's tone, on the room's surface (half see-through); the outline in the accent when
 * selected. (Filled like a
 * wall, a column flush against one read as a notch in it: unit 3, 2026-11-20.)
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x:number,y:number,width:number,height:number}} rect
 * @param {{ theme: Record<string,string>, selected?: boolean, pixel: number }} options
 */
export function drawColumnSymbol(ctx, rect, { theme, selected, pixel }) {
  const { x, y, width, height } = rect;
  ctx.save();
  // Half see-through, so what lies under it (a wall it stands in, the grid) shows while placing.
  ctx.globalAlpha = COLUMN_FILL_ALPHA;
  ctx.fillStyle = theme.room;
  ctx.fillRect(x, y, width, height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.wall;
  ctx.lineWidth = 1.5 * pixel;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y + height);
  ctx.moveTo(x + width, y);
  ctx.lineTo(x, y + height);
  ctx.stroke();
  // Inside its edges, so a column flush against a wall keeps its outline.
  const line = (selected ? 2 : 1.5) * pixel;
  ctx.strokeStyle = selected ? theme.accent : theme.wall;
  ctx.lineWidth = line;
  ctx.strokeRect(x + line / 2, y + line / 2, width - line, height - line);
  ctx.restore();
}

/**
 * A beam: a dashed outline as wide as the beam, since it sits above the cut plane.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x:number,y:number}} start
 * @param {{x:number,y:number}} end
 * @param {number} width canvas units
 * @param {{ theme: Record<string,string>, selected?: boolean, pixel: number,
 *   outline?: Array<{ x: number, y: number }> | null }} options `outline`: core's (its ends cut)
 */
export function drawBeamSymbol(ctx, start, end, width, { theme, selected, pixel, outline = null }) {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (!length) return;
  const n = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length };
  const half = width / 2;
  // Core's outline when given (3a-3: its ends cut along the faces they stop on), else a band.
  const corners =
    outline?.length > 2
      ? outline
      : [
          offset(start, n, half),
          offset(end, n, half),
          offset(end, n, -half),
          offset(start, n, -half),
        ];
  ctx.save();
  ctx.strokeStyle = selected ? theme.accent : theme.symbol;
  ctx.lineWidth = (selected ? 2 : 1.25) * pixel;
  ctx.setLineDash([6 * pixel, 4 * pixel]);
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (const corner of corners.slice(1)) ctx.lineTo(corner.x, corner.y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/**
 * A name on the plan: plain text with a halo in the room colour, so it reads over lines.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {{x:number,y:number}} centre
 * @param {{ font: string, color: string, halo: string, haloWidth: number }} options
 */
export function drawPlanLabel(ctx, text, centre, { font, color, halo, haloWidth }) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = halo;
  ctx.lineWidth = haloWidth;
  ctx.strokeText(text, centre.x, centre.y);
  ctx.fillStyle = color;
  ctx.fillText(text, centre.x, centre.y);
  ctx.restore();
}
