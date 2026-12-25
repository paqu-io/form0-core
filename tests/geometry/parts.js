import { changesBetween } from './changes.js';
import { pairChanges } from './pair-changes.js';
import { pairDrags } from './pairs.js';
import { PAIR_PLANS, PLANS } from './plans.js';
import { singleDrags } from './singles.js';
import { readStoredPairs, writeStoredPairs } from './stored-pairs.js';
import { readStored, writeStored } from './stored-results.js';

// The suite's parts: which plans each tries, how, and how its results are read, compared and stored.

const everySlant = Object.entries(PLANS).flatMap(([name, { slants }]) =>
  Object.keys(slants).map((slant) => [name, slant])
);
const countOf = ({ results }) => ({
  drags: results.size,
  refused: [...results.values()].filter(({ refusal }) => refusal).length,
});

export const PARTS = {
  singles: {
    plans: everySlant,
    run: singleDrags,
    count: ({ tried, results }) =>
      countOf({ results: new Map([...tried.keys()].map((key) => [key, results.get(key)])) }),
    read: readStored,
    compare: changesBetween,
    write: writeStored,
  },
  pairs: {
    plans: PAIR_PLANS,
    run: pairDrags,
    count: ({ after }) =>
      [...after.values()].map(countOf).reduce(
        (sum, { drags, refused }) => ({
          drags: sum.drags + drags,
          refused: sum.refused + refused,
        }),
        { drags: 0, refused: 0 }
      ),
    read: readStoredPairs,
    compare: pairChanges,
    write: writeStoredPairs,
  },
};
