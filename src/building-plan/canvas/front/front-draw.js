/**
 * The front view drawn on a 2D context, from its laid out shapes (`front-shapes.js`), in px: the
 * walls, what is on them and against them, the problems' clash areas, the floor line. The colours
 * are the plan's: a tone of the symbols' over the rooms'.
 */
import { drawFindingMarkers } from '../draw/issue-markers.js';
import { planText } from '../plan-text.js';

const SANS = 'Inter, system-ui, sans-serif';
const NAME = `600 10px ${SANS}`;
const OPENING_NAME = `600 11px ${SANS}`;
// How strongly a side's other walls show, and in an element's entry what isn't the element.
const FADED = 0.32;
const DIMMED = 0.5;
// The tone of what is drawn, as a share of the symbols' colour.
const TONES = { wall: 0.1, beam: 0.24, column: 0.18, freeWall: 0.1, opening: 0 };
// From an element's corner to its marker, which `drawFindingMarkers` adds itself.
const MARKER_OFFSET = 11;

const strengthOf = (shape) => (shape.faded ? FADED : shape.dimmed ? DIMMED : 1);

/** A path of `M`, `L` and `Z` as the layout writes them. */
export function tracePath(ctx, d) {
  ctx.beginPath();
  for (const [, command, points] of d.matchAll(/([MLZ])([^MLZ]*)/g)) {
    if (command === 'Z') ctx.closePath();
    else {
      const [x, y] = points
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (command === 'M') ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
}

function strokeLine(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Fills a shape's box, or what is left of it where doors and windows cut it (`outline`). */
function fillShape(ctx, { x, y, w, h, outline: cut = null }) {
  if (cut === null) return ctx.fillRect(x, y, w, h);
  tracePath(ctx, cut);
  ctx.fill();
}

function strokeShape(ctx, { x, y, w, h, outline: cut = null }) {
  if (cut === null) return ctx.strokeRect(x, y, w, h);
  tracePath(ctx, cut);
  ctx.stroke();
}

/** A shape in a tone of the symbols' over the rooms' colour. */
function fillTone(ctx, shape, tone, theme, strength) {
  ctx.globalAlpha = strength;
  ctx.fillStyle = theme.room;
  fillShape(ctx, shape);
  if (tone) {
    ctx.globalAlpha = strength * tone;
    ctx.fillStyle = theme.symbol;
    fillShape(ctx, shape);
  }
  ctx.globalAlpha = strength;
}

/** The shape's outline; with its height unknown, its top dashed. */
function outline(ctx, shape, theme, width) {
  const { x, y, w, h, unknown = false } = shape;
  ctx.strokeStyle = theme.symbol;
  ctx.lineWidth = width;
  if (!unknown) return strokeShape(ctx, shape);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y);
  ctx.stroke();
  ctx.setLineDash([6, 4]);
  strokeLine(ctx, x, y, x + w, y);
  ctx.setLineDash([]);
}

/** What is selected, or what the entry is about. */
function markSelected(ctx, shape, theme, strength = 1) {
  ctx.globalAlpha = strength * 0.22;
  ctx.fillStyle = theme.accent;
  fillShape(ctx, shape);
  ctx.globalAlpha = strength;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2;
  strokeShape(ctx, shape);
}

function drawPiece(ctx, piece, theme) {
  const strength = piece.shown ? 1 : FADED;
  fillTone(ctx, piece, TONES.wall, theme, strength);
  outline(ctx, piece, theme, 1.25);
}

/** A door's or window's elevation mark: dashed when it opens away; its sashes' line solid. */
function drawSwing(ctx, { centre, d, away }, theme) {
  ctx.strokeStyle = theme.symbol;
  ctx.lineWidth = 0.75;
  if (centre) {
    tracePath(ctx, centre);
    ctx.stroke();
  }
  if (!d) return;
  if (away) ctx.setLineDash([5, 4]);
  tracePath(ctx, d);
  ctx.stroke();
  ctx.setLineDash([]);
}

const ANCHORS = { middle: 'center', end: 'right' };

/** Something on the wall or against it: its box and its marks. */
function drawElement(ctx, shape, { kind, width }, theme) {
  const strength = strengthOf(shape);
  const { x, y, w, h } = shape;
  fillTone(ctx, shape, TONES[kind], theme, strength);
  outline(ctx, shape, theme, width);
  // A room beam seen end on: crossed, as a cut one is.
  if (shape.endOn) {
    ctx.lineWidth = 0.75;
    strokeLine(ctx, x, y, x + w, y + h);
    strokeLine(ctx, x + w, y, x, y + h);
  }
  if (shape.swing) drawSwing(ctx, shape.swing, theme);
  if (shape.selected || shape.subject) markSelected(ctx, shape, theme, strength);
  ctx.globalAlpha = 1;
}

/** Its name, over all that is drawn: a window or a clash can reach into a band's. */
function drawName(ctx, shape, { font, muted }, theme) {
  const { label } = shape;
  if (!label) return;
  ctx.globalAlpha = strengthOf(shape);
  ctx.font = font;
  ctx.textAlign = ANCHORS[label.anchor] || 'left';
  ctx.fillStyle = shape.subject ? theme.accent : muted ? theme.labelMuted : theme.symbol;
  ctx.fillText(shape.name, label.x, label.y);
  ctx.globalAlpha = 1;
}

const BEAM = { kind: 'beam', width: 1, font: NAME };
const OPENING = { kind: 'opening', width: 1.25, font: OPENING_NAME, muted: true };

/** What is on the walls and against them, in the order it is drawn. */
const elementsOf = ({ beams, columns, freeWalls, roomBeams, openings }) => [
  ...beams.map((shape) => [shape, BEAM]),
  ...columns.map((shape) => [shape, { kind: 'column', width: 1.5, font: NAME }]),
  ...freeWalls.map((shape) => [shape, { kind: 'freeWall', width: 1.5, font: NAME }]),
  ...roomBeams.map((shape) => [shape, BEAM]),
  ...openings.map((shape) => [shape, OPENING]),
];

/** The parts from the one on top down, for a press: what is on the walls, then the walls. */
export const frontParts = (shapes) => [
  ...elementsOf(shapes)
    .map(([shape]) => shape)
    .reverse(),
  ...shapes.pieces,
];

function note(ctx, text, { x, y }, theme) {
  ctx.font = OPENING_NAME;
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.labelMuted;
  ctx.fillText(text, x, y);
}

/**
 * @param {CanvasRenderingContext2D} ctx in px, its origin the view's top left
 * @param {ReturnType<typeof import('./front-shapes.js').frontShapes>} shapes
 * @param {Readonly<Record<string, string>>} theme the plan's
 */
export function drawFrontShapes(ctx, shapes, theme) {
  const { pieces, problems, folds, floor, unknown, missing, markers } = shapes;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.textBaseline = 'alphabetic';
  // The side's other walls under the one shown.
  for (const piece of pieces) if (!piece.shown) drawPiece(ctx, piece, theme);
  for (const piece of pieces) if (piece.shown) drawPiece(ctx, piece, theme);
  for (const piece of pieces) if (piece.selected) markSelected(ctx, piece, theme);
  // An element's entry's own (A4) over the rest.
  const elements = elementsOf(shapes);
  for (const [shape, style] of elements) if (!shape.subject) drawElement(ctx, shape, style, theme);
  for (const [shape, style] of elements) if (shape.subject) drawElement(ctx, shape, style, theme);
  for (const problem of problems) {
    const strength = problem.dimmed ? DIMMED : 1;
    ctx.globalAlpha = strength * 0.3;
    ctx.fillStyle = theme.error;
    ctx.fillRect(problem.x, problem.y, problem.w, problem.h);
    ctx.globalAlpha = strength;
    ctx.strokeStyle = theme.error;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(problem.x, problem.y, problem.w, problem.h);
  }
  ctx.globalAlpha = 1;
  for (const [shape, style] of elements) drawName(ctx, shape, style, theme);
  ctx.strokeStyle = theme.symbol;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  for (const fold of folds) strokeLine(ctx, fold.x, fold.y0, fold.x, fold.y1);
  ctx.setLineDash([]);
  ctx.lineWidth = 2;
  strokeLine(ctx, floor.x0, floor.y, floor.x1, floor.y);
  if (unknown) note(ctx, planText('plan.front.heightUnknown'), unknown, theme);
  if (missing) note(ctx, planText('plan.front.notDrawn', { name: missing.name }), missing, theme);
  const anchors = markers.map(({ x, y }) => ({ x: x - MARKER_OFFSET, y: y + MARKER_OFFSET }));
  drawFindingMarkers(ctx, anchors, { color: theme.error, ground: theme.room });
  ctx.restore();
}
