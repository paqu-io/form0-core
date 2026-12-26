import { changesBetween } from './changes.js';
import { pairChanges } from './pair-changes.js';
import { pairDrags } from './pairs.js';
import { LONG_PLANS, PAIR_PLANS, PLANS, SPLIT_PLANS } from './plans.js';
import { longDrags, singleDrags } from './singles.js';
import { splitDrags } from './splits.js';

// The suite's parts: which plans each tries, how, and how its results are compared.

const everySlant = Object.entries(PLANS).flatMap(([name, { slants }]) =>
  Object.keys(slants).map((slant) => [name, slant])
);

export const PARTS = {
  singles: { plans: everySlant, run: singleDrags, compare: changesBetween },
  long: { plans: LONG_PLANS, run: longDrags, compare: changesBetween },
  splits: { plans: SPLIT_PLANS, run: splitDrags, compare: pairChanges },
  pairs: { plans: PAIR_PLANS, run: pairDrags, compare: pairChanges },
};

/** How many drags a run tried, and how many of them don't go. A Split counts too. */
export function countOf(run) {
  const tried = [...(run.after?.values() ?? []), ...(run.refusedApart ? [] : [run])];
  const refused = ({ tried: drags, results }) =>
    [...drags.keys()].filter((key) => results.get(key).refusal).length;
  const sum = (count) => tried.reduce((total, part) => total + count(part), 0);
  return { drags: sum((part) => part.tried.size), refused: sum(refused) };
}
