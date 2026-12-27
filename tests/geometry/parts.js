import { changesBetween } from './changes.js';
import { pairChanges } from './pair-changes.js';
import { pairDrags } from './pairs.js';
import { LONG_PLANS, PAIR_PLANS, PLANS, SPLIT_PLANS } from './plans.js';
import { SAVED_ROOMS, recordedDrags, savedFloors } from './saved-plans.js';
import { longDrags, singleDrags } from './singles.js';
import { splitDrags } from './splits.js';

// The suite's parts: which plans each tries, how, and how its results are compared. A part of saved
// plans is one group: its only plan is `[]`.

const everySlant = Object.entries(PLANS).flatMap(([name, { slants }]) =>
  Object.keys(slants).map((slant) => [name, slant])
);

export const PARTS = {
  singles: { plans: everySlant, run: singleDrags, compare: changesBetween },
  long: { plans: LONG_PLANS, run: longDrags, compare: changesBetween },
  splits: { plans: SPLIT_PLANS, run: splitDrags, compare: pairChanges },
  pairs: { plans: PAIR_PLANS, run: pairDrags, compare: pairChanges },
  floors: { plans: [[]], run: savedFloors, compare: changesBetween, what: 'floors' },
  recorded: { plans: [[]], run: recordedDrags, compare: pairChanges },
};

/** The rooms' names on a plan. */
export const roomsOf = ([name]) => (name ? PLANS[name].names : SAVED_ROOMS);
/** `two-c0`; nothing for a part of saved plans. */
export const idOf = (plan) => plan.join('-');
export const groupOf = (part, plan) => [part, ...(plan.length ? [idOf(plan)] : [])].join('/');

/** How many drags or floors a run tried, and how many of them don't go. A Split counts too. */
export function countOf(run) {
  const isApart = run.refusedApart || run.onlyOpened;
  const tried = [...(run.after?.values() ?? []), ...(isApart ? [] : [run])];
  const refused = ({ tried: drags, results }) =>
    [...drags.keys()].filter((key) => results.get(key).refusal).length;
  const sum = (count) => tried.reduce((total, part) => total + count(part), 0);
  return { count: sum((part) => part.tried.size), refused: sum(refused) };
}
