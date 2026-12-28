/**
 * The 3D view's colours (2026-12-24): core says what each surface and line is (its `tone`), this
 * gives it a colour mixed from the plan's own four, so it follows the form theme as the plan and
 * Front do. No lights: how dark a face is (`shade`) comes from the way it looks. One rule for every
 * renderer: core's own (`plan-scene.js`) and form0-react's.
 */

/** @typedef {number[]} Rgb red, green and blue, 0 to 255 */
/** @typedef {{ ink: Rgb, card: Rgb, ground: Rgb, accent: Rgb }} View3dBase */

const SHADE = 5; // per cent of ink between the lightest face and the darkest
// Per cent of ink over the room's surface.
const SURFACES = {
  wall: 8,
  band: 19,
  wall_top: 84,
  reveal: 15,
  leaf: 5,
  column: 18,
  column_top: 84,
  beam: 24,
  beam_top: 40,
  floor: 0,
};
// The same over the ground: what stands around the room, and under the walls faded out of the way.
const ON_GROUND = { footprint: 24, around: 15 };
/** What is seen from above, darker than a face. */
export const TOPS = new Set(['wall_top', 'column_top', 'beam_top']);
// Per cent of the accent over an own surface; the rest of them take it whole.
const OWN = { wall: 26, band: 26, leaf: 35, column: 30, beam: 30 };
const LINES = { edge: 75, thin: 32 };
const LINES_ON_GROUND = { around: 28 };
const GLASS = { opacity: 0.16, own: 0.4 };
const UNKNOWN = 45; // per cent of a face's colour left when its height is unknown

const mix = (color, percent, base) =>
  color.map((value, index) => (value * percent + base[index] * (100 - percent)) / 100);

/**
 * @param {{ tone: string, own: boolean, shade: number, unknown?: boolean }} surface core's
 * @param {View3dBase} base
 * @returns {{ rgb: Rgb, opacity: number }}
 */
export function surfacePaint({ tone, own, shade, unknown = false }, base) {
  const { ink, card, ground, accent } = base;
  const solid = (rgb) => ({ rgb, opacity: 1 });
  if (tone === 'glass') return { rgb: accent, opacity: own ? GLASS.own : GLASS.opacity };
  if (own && TOPS.has(tone)) return solid(accent);
  if (tone in ON_GROUND) return solid(mix(ink, ON_GROUND[tone], ground));
  const ownShade = TOPS.has(tone) || tone === 'floor' ? 0 : SHADE * shade;
  const plain = mix(ink, (SURFACES[tone] ?? SURFACES.wall) + ownShade, card);
  if (own && tone in OWN) return solid(mix(accent, OWN[tone], plain));
  return solid(unknown ? mix(plain, UNKNOWN, card) : plain);
}

/**
 * @param {{ tone: string, own: boolean }} line core's
 * @param {View3dBase} base
 * @returns {Rgb}
 */
export function linePaint({ tone, own }, { ink, card, ground, accent }) {
  if (own) return accent;
  if (tone in LINES_ON_GROUND) return mix(ink, LINES_ON_GROUND[tone], ground);
  return mix(ink, LINES[tone] ?? LINES.edge, card);
}

/**
 * How see-through a part is that core shows only in part (`buildingPlan3dShownParts`): its lines
 * and its top hold longer than its faces, so what is left of a wall in the way still reads as one.
 * @param {number} shown 0 to 1
 * @param {string | null} tone a surface's; null for a line
 * @returns {number} 0 to 1
 */
export function fadedTo(shown, tone) {
  if (tone === null) return shown ** 0.5;
  return TOPS.has(tone) ? shown ** 0.8 : shown;
}

/** `#rgb`, `#rrggbb`, `rgb()` or `rgba()` as red, green and blue; black for anything else. */
function rgbOf(color) {
  const text = String(color ?? '').trim();
  const hex = /^#([\da-f]{3,8})$/i.exec(text)?.[1];
  if (hex) {
    const pairs = hex.length < 6 ? [...hex].map((digit) => digit + digit) : hex.match(/../g);
    return pairs.slice(0, 3).map((pair) => parseInt(pair, 16));
  }
  const numbers = text.match(/[\d.]+/g) || [];
  return [0, 1, 2].map((index) => Number(numbers[index]) || 0);
}

/**
 * The four colours, from the plan's theme.
 * @param {typeof import('../draw/plan-theme.js').DEFAULT_PLAN_THEME} theme
 * @returns {View3dBase}
 */
export const view3dBase = ({ symbol, room, ground, accent }) => ({
  ink: rgbOf(symbol),
  card: rgbOf(room),
  ground: rgbOf(ground),
  accent: rgbOf(accent),
});
