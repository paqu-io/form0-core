import { cut, linesOf, refusalsOf, writeLines, writeRefusals } from './expected-files.js';
import { pairKey } from './pairs.js';
import { changeText, parseState, stateText } from './plan-state.js';

// The pairs' stored results: `expected/pairs/<plan>-<slant>.txt`, a line per first drag with what it
// changes on the plan, and under it a line per second drag with what that changes from there:
//   B 5,3 down 0.1 > B 0,0 W1 0.2; …
//     B 5,3.1 left 0.1 > B 0,0 W1 0.2; …
// A second drag that is refused is only in `expected/refused.txt`; a first one, with the single drags.

/** @returns {{ start, results: Map, after: Map } | null} as `pairDrags` gives them, with the texts */
export function readStoredPairs(group, names) {
  const [head, ...lines] = linesOf(group);
  if (!head) return null;
  const startText = cut(head, ' > ')[1];
  const start = parseState(startText, names);
  const results = new Map();
  const after = new Map();
  let from;
  for (const line of lines) {
    const [key, text] = cut(line.trimStart(), ' > ');
    if (line.startsWith(' ')) {
      from.results.set(key, { text, state: parseState(text, names, from.start) });
    } else {
      const state = parseState(text, names, start);
      results.set(key, { text, state });
      after.set(key, (from = { start: state, results: new Map() }));
    }
  }
  for (const [key, refusal] of refusalsOf(group)) {
    const [first, second] = cut(key, pairKey('', ''));
    after.get(first).results.set(second, { refusal });
  }
  return { start, startText, results, after };
}

/** Stores a run. A result that `isSame` as the stored one keeps its line. */
export function writeStoredPairs(group, run, names, { stored, isSame, groups }) {
  const lines = [
    `start > ${stored && isSame('start') ? stored.startText : stateText(run.start, names)}`,
  ];
  const refused = [];
  for (const [first, there] of run.results) {
    if (there.refusal) continue;
    const keeps = stored && isSame('start') && isSame(first);
    const was = stored?.results.get(first)?.text;
    lines.push(`${first} > ${(keeps && was) || changeText(run.start, there.state, names)}`);
    const { start, results } = run.after.get(first) ?? { results: [] };
    for (const [second, { refusal, state }] of results) {
      const key = pairKey(first, second);
      if (refusal) {
        refused.push([key, refusal]);
        continue;
      }
      const before = keeps && isSame(key) && stored.after.get(first)?.results.get(second)?.text;
      lines.push(`  ${second} > ${before || changeText(start, state, names)}`);
    }
  }
  writeLines(group, lines);
  writeRefusals(group, refused, groups);
}
