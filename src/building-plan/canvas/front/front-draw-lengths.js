/**
 * The front view's lengths drawn on a 2D context, from where `front-chains.js` puts them, in px.
 * With `heights` 'left' the levels alone, for a screen too narrow for the partial heights on the
 * right too.
 */
import { drawPill } from '../draw/dimensions.js';

const VALUE = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
// The lines, a tone of the symbols' colour.
const LINE = 0.3;

/** Every line of the lengths, each `[x1, y1, x2, y2]`. */
function linesOf({ levels, height, whole, bottom, side }, both) {
  const down = ({ x, y0, y1 }) => [x, y0, x, y1];
  const along = ({ x0, x1, y }) => [x0, y, x1, y];
  return [
    ...levels.map(({ tick, y }) => [tick[0], y, tick[1], y]),
    ...(both
      ? [
          down(height),
          ...height.ticks.map(along),
          ...height.pills.filter((pill) => pill.leader).map((pill) => along(pill.leader)),
          ...(whole
            ? [down(whole), ...[whole.y0, whole.y1].map((y) => [whole.x - 6, y, whole.x + 6, y])]
            : []),
        ]
      : []),
    along(bottom),
    ...bottom.ticks.map(down),
    ...(side ? [along(side), ...side.ticks.map(down)] : []),
  ];
}

/**
 * @param {CanvasRenderingContext2D} ctx in px, its origin the view's top left
 * @param {ReturnType<typeof import('./front-chains.js').frontChains>} chains
 * @param {{ theme: Readonly<Record<string, string>>, heights?: 'both' | 'left' }} options
 */
export function drawFrontLengths(ctx, chains, { theme, heights = 'both' }) {
  const both = heights === 'both';
  const { levels, height, whole, bottom, side } = chains;
  ctx.save();
  ctx.setLineDash([]);
  ctx.globalAlpha = LINE;
  ctx.strokeStyle = theme.symbol;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of linesOf(chains, both)) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.font = VALUE;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.symbol;
  for (const level of levels) ctx.fillText(level.text, level.x, level.ty);
  const pills = [
    ...(both ? height.pills : []),
    ...(both && whole ? [{ ...whole.pill, x: whole.x, y: (whole.y0 + whole.y1) / 2 }] : []),
    ...bottom.pills,
    ...(side ? [side.pill] : []),
  ];
  for (const pill of pills) drawPill(ctx, { ...pill, angle: 0 }, pill, { theme, pixel: 1 });
  ctx.restore();
}
