import { planText } from './plan-text.js';

/**
 * What a plan shows (step 2), for `PlanView`'s `setLayers`: on at the start (S2) but bands (D1b).
 * `lengths` is a room's lengths (a drag's always show); `floorBelow` also turns the floor below's
 * pulls on and off (S4); `beams` room beams and beams added to walls; `bands` every wall's ring
 * beam, lintel and sill bands (a selected wall shows its own either way).
 */
export const DEFAULT_PLAN_LAYERS = Object.freeze({
  lengths: true,
  plaster: true,
  floorBelow: true,
  beams: true,
  bands: false,
});

/**
 * The Show menu's switches (step 2, S2; from form0-react 2026-12-27): the plan's layers, one the
 * floor doesn't have listed disabled. In 3D (2026-12-24) one is left to choose, the floors below;
 * the others stay in their places, disabled, saying whether 3D shows them.
 * @param {{
 *   layers: typeof DEFAULT_PLAN_LAYERS,
 *   below: string | null,
 *   inEntry?: boolean,
 *   in3d?: boolean,
 * }} options `below`: the name of the floor under the one shown; `inEntry`: a room's or an
 *   element's entry
 * @returns {Array<{ key: string, label: string, hint: string, on: boolean, disabled?: boolean,
 *   offByDefault?: boolean }>} `key`: the layer to switch
 */
export function planShowItems({ layers, below, inEntry = false, in3d = false }) {
  const fixed = (shown) =>
    in3d && {
      hint: planText(shown ? 'plan.show.always3d' : 'plan.show.never3d'),
      on: shown,
      disabled: true,
    };
  return [
    {
      key: 'lengths',
      label: planText('plan.show.lengths'),
      hint: planText(inEntry ? 'plan.show.lengthsHintEntry' : 'plan.show.lengthsHint'),
      on: layers.lengths !== false,
      ...fixed(false),
    },
    {
      key: 'plaster',
      label: planText('plan.show.plaster'),
      hint: planText('plan.show.plasterHint'),
      on: layers.plaster !== false,
      ...fixed(false),
    },
    {
      key: 'floorBelow',
      label: planText(in3d ? 'plan.show.floorsBelow' : 'plan.show.floorBelow'),
      hint: below
        ? planText(in3d ? 'plan.show.floorsBelowHint' : 'plan.show.floorBelowHint', {
            floor: below,
          })
        : planText('plan.show.floorBelowNone'),
      on: layers.floorBelow !== false,
      disabled: !below,
    },
    {
      key: 'beams',
      label: planText('plan.show.beams'),
      hint: planText('plan.show.beamsHint'),
      on: layers.beams !== false,
      ...fixed(true),
    },
    {
      key: 'bands',
      label: planText('plan.show.bands'),
      hint: planText('plan.show.bandsHint'),
      on: layers.bands === true,
      offByDefault: true,
      ...fixed(true),
    },
  ];
}

/** Whether the plan hides something it shows at the start: a dot on "Show" says so. */
export const planHidesSome = (items) =>
  items.some((item) => !item.on && !item.disabled && !item.offByDefault);
