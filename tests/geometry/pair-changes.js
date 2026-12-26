import { changesBetween } from './changes.js';
import { differences } from './differences.js';
import { pairKey } from './pairs.js';
import { isSameState } from './plan-state.js';

// A run of pairs beside the stored results. When a first drag ends otherwise, so does nearly every
// drag after it: those are counted on its line, and only what is refused now is listed.

const isRefusedNow = ({ kind, refusal }) => kind === 'refused' || (kind === 'drags' && refusal);

/** @returns {Array<{ key: string, kind: string, was: string, now: string, wrong: string[] }>} */
export function pairChanges(stored, run, { names }) {
  // A first drag refused then and now is with the single drags, not here.
  const listed = ([key]) =>
    !run.refusedApart || stored.results.has(key) || run.results.get(key).state;
  const firsts = { ...run, tried: new Map([...run.tried].filter(listed)) };
  const found = changesBetween(stored, firsts, { names });
  const changeOf = new Map(found.map((change) => [change.key, change]));
  for (const [first, now] of run.after) {
    const before = stored.after.get(first);
    if (!before) continue;
    const changes = changesBetween(before, now, { names })
      .filter(({ key }) => key !== 'start')
      .map((change) => ({ ...change, refusal: now.results.get(change.key)?.refusal }));
    const change = changeOf.get(first);
    const isListed = !change
      ? () => true
      : change.kind === 'names'
        ? ({ kind }) => kind !== 'names'
        : isRefusedNow;
    const own = changes.filter(isListed);
    for (const { key, kind, was, now: is, wrong } of own)
      found.push({ key: pairKey(first, key), kind, was, now: is, wrong });
    const rest = changes.length - own.length;
    if (rest) change.now += `; with it, ${rest} of the ${now.tried.size} drags after it`;
  }
  return found;
}

/**
 * The second drags that don't return in a run with `back`. A wall that is gone or named otherwise may;
 * a drag that changed nothing has nothing to return from.
 */
export function pairsNotBack(run, names) {
  const found = [];
  for (const [first, { start, results }] of run.after)
    for (const [second, { state, back }] of results) {
      if (!back || back.refusal === 'gone' || isSameState(state, start)) continue;
      const off = back.refusal
        ? [back.refusal]
        : differences(start, back.state, { names })
            .filter(({ kind }) => kind !== 'names')
            .map(({ text }) => text);
      if (off.length) found.push({ key: pairKey(first, second), off });
    }
  return found;
}
