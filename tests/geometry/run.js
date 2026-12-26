import { parseArgs } from 'node:util';
import { describeChanges } from './changes.js';
import { pairsNotBack } from './pair-changes.js';
import { PARTS, countOf } from './parts.js';
import { PLANS } from './plans.js';
import { readStored, writeStored } from './stored-results.js';

// The geometry suite: every drag of its parts, beside the stored results. Fails on any change.
//   npm run test:geometry                          all of it, one process
//   npm run test:geometry -- --part singles        one part: singles, long, splits or pairs
//   npm run test:geometry -- --plan two,own-c0     some plans, or one slant of a plan
//   npm run test:geometry -- --all                 every change listed, not ten of a kind
//   npm run test:geometry -- --update              the changes are meant: store them
//   npm run test:geometry -- --part pairs --back   each second drag dragged back too

const { values } = parseArgs({
  options: {
    part: { type: 'string' },
    plan: { type: 'string' },
    all: { type: 'boolean', default: false },
    update: { type: 'boolean', default: false },
    back: { type: 'boolean', default: false },
  },
});
const fail = (told) => {
  console.error(told);
  process.exit(2);
};
const known = (list, all, what) => {
  const unknown = list.filter((name) => !all.includes(name));
  if (unknown.length) fail(`No such ${what}: ${unknown.join(', ')}. There are ${all.join(', ')}.`);
  return list;
};
const parts = known(values.part?.split(',') ?? Object.keys(PARTS), Object.keys(PARTS), 'part');
const idOf = ([name, slant]) => `${name}-${slant}`;
const chosen = values.plan?.split(',');
if (chosen) {
  const slants = PARTS.singles.plans.map(idOf);
  known(
    chosen.filter((id) => !slants.includes(id)),
    Object.keys(PLANS),
    'plan'
  );
}
const isChosen = ([name, slant]) =>
  !chosen || chosen.includes(name) || chosen.includes(idOf([name, slant]));
const toTry = parts.map((part) => [part, PARTS[part].plans.filter(isChosen)]);
if (!toTry.some(([, plans]) => plans.length))
  fail(`Nothing to try: ${parts} has no ${values.plan}.`);

const groups = Object.entries(PARTS).flatMap(([part, { plans }]) =>
  plans.map((plan) => `${part}/${idOf(plan)}`)
);
const seconds = (since) => `${((performance.now() - since) / 1000).toFixed(0)} s`;
const began = performance.now();
const changes = [];
const total = { drags: 0, refused: 0, unstored: 0 };
const notBack = [];

function tryPlan(part, [name, slant]) {
  const since = performance.now();
  const { names } = PLANS[name];
  const group = `${part}/${idOf([name, slant])}`;
  const { run: runPlan, compare } = PARTS[part];
  let run;
  try {
    run = runPlan(name, slant, part === 'pairs' ? { back: values.back } : {});
  } catch (error) {
    // A slant or a door that no longer goes: nothing to drag, and nothing to store.
    changes.push({ group, key: 'the plan', kind: 'start', was: 'drawn', now: error.message });
    console.log(`${group}: the plan can't be drawn any more`);
    return;
  }
  const { drags, refused } = countOf(run);
  total.drags += drags;
  total.refused += refused;
  const stored = readStored(group, names);
  const found = stored ? compare(stored, run, { names }) : [];
  const changed = new Set(found.map(({ key }) => key));
  if (!stored) total.unstored++;
  if (values.update && (!stored || found.length))
    writeStored(group, run, names, { stored, groups, isSame: (key) => !changed.has(key) });
  changes.push(...found.map((change) => ({ ...change, group })));
  if (values.back && part === 'pairs')
    notBack.push(...pairsNotBack(run, names).map((entry) => ({ ...entry, group })));
  const told = stored ? `${found.length} changed` : 'nothing stored yet';
  console.log(`${group}: ${drags} drags, ${told}, ${seconds(since)}`);
}

for (const [part, plans] of toTry) for (const plan of plans) tryPlan(part, plan);

console.log(
  `\n${total.drags} drags, ${total.refused} of them refused; ${changes.length} changes. ${seconds(began)}`
);
if (changes.length) console.log(describeChanges(changes, { limit: values.all ? Infinity : 10 }));
if (values.back) {
  console.log(`\nPairs dragged back that don't return: ${notBack.length}`);
  for (const { group, key, off } of notBack) console.log(`  ${group}: ${key}: ${off.join('; ')}`);
}
const isChanged = changes.length || total.unstored;
if (values.update) console.log(isChanged ? '\nStored.' : '\nNothing to store.');
else if (isChanged) {
  console.log('\nIf this is meant: npm run test:geometry -- --update, and look at refused.txt.');
  process.exitCode = 1;
}
