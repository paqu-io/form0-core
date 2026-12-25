import { parseArgs } from 'node:util';
import { changesBetween, describeChanges } from './changes.js';
import { PLANS } from './plans.js';
import { singleDrags } from './singles.js';
import { readStored, writeStored } from './stored-results.js';

// The geometry suite: every drag of `plans.js`, beside the stored results. Fails on any change.
//   npm run test:geometry                          all of it, one process
//   npm run test:geometry -- --plan two,own        some plans
//   npm run test:geometry -- --all                 every change listed, not ten of a kind
//   npm run test:geometry -- --update              the changes are meant: store them

const { values } = parseArgs({
  options: {
    plan: { type: 'string' },
    all: { type: 'boolean', default: false },
    update: { type: 'boolean', default: false },
  },
});
const chosen = values.plan?.split(',') ?? Object.keys(PLANS);
const unknown = chosen.filter((name) => !PLANS[name]);
if (unknown.length) {
  console.error(`No such plan: ${unknown.join(', ')}. There are ${Object.keys(PLANS).join(', ')}.`);
  process.exit(2);
}

const entries = Object.entries(PLANS).flatMap(([name, { slants, names }]) =>
  Object.keys(slants).map((slant) => ({ name, slant, names, group: `singles/${name}-${slant}` }))
);
const groups = entries.map(({ group }) => group);
const seconds = (since) => `${((performance.now() - since) / 1000).toFixed(0)} s`;
const began = performance.now();
const changes = [];
let drags = 0;
let refused = 0;
let unstored = 0;

for (const { name, slant, names, group } of entries) {
  if (!chosen.includes(name)) continue;
  const since = performance.now();
  let run;
  try {
    run = singleDrags(name, slant);
  } catch (error) {
    // A slant or a door that no longer goes: nothing to drag, and nothing to store.
    changes.push({ group, key: 'the plan', kind: 'start', was: 'drawn', now: error.message });
    console.log(`${group}: the plan can't be drawn any more`);
    continue;
  }
  drags += run.tried.size;
  refused += [...run.tried.keys()].filter((key) => run.results.get(key).refusal).length;
  const stored = readStored(group, names);
  const found = stored ? changesBetween(stored, run, { names }) : [];
  const changed = new Set(found.map(({ key }) => key));
  if (!stored) unstored++;
  if (values.update && (!stored || found.length))
    writeStored(group, run, names, { stored, groups, isSame: (key) => !changed.has(key) });
  changes.push(...found.map((change) => ({ ...change, group })));
  const told = stored ? `${found.length} changed` : 'nothing stored yet';
  console.log(`${group}: ${run.tried.size} drags, ${told}, ${seconds(since)}`);
}

console.log(
  `\n${drags} drags, ${refused} of them refused; ${changes.length} changes. ${seconds(began)}`
);
if (changes.length) console.log(describeChanges(changes, { limit: values.all ? Infinity : 10 }));
const isChanged = changes.length || unstored;
if (values.update) console.log(isChanged ? '\nStored.' : '\nNothing to store.');
else if (isChanged) {
  console.log('\nIf this is meant: npm run test:geometry -- --update, and look at refused.txt.');
  process.exitCode = 1;
}
