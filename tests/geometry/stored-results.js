import { WAYS_BACK } from './drags.js';
import { cut, linesOf, refusalsOf, writeLines, writeRefusals } from './expected-files.js';
import { pairKey } from './pairs.js';
import { changeText, parseState, stateText } from './plan-state.js';
import { TURNS } from './singles.js';

// The stored results: `expected/<part>/<plan>-<slant>.txt`, a line per drag with what it changes on
// the plan. Under it what its ways back and the turned plans leave, when that differs, and every drag
// tried from the plan it left, with what that changes from there:
//   B 5,3 down 0.1 > B 0,0 W1 0.2; …
//     saved > door1 4.054,3.1 W3.1
//     B 5,3.1 left 0.1 > B 0,0 W1 0.2; …
// What is refused is only in `expected/refused.txt`.

const STEPS = [...WAYS_BACK, ...TURNS];
const THEN = pairKey('', '');

/** The lines as entries, each with those indented under it. */
function entriesOf(lines) {
  const above = [{ under: [] }];
  for (const line of lines) {
    const [key, text] = cut(line.trimStart(), ' > ');
    const entry = { key, text, under: [] };
    above.length = (line.length - line.trimStart().length) / 2 + 1;
    above.at(-1).under.push(entry);
    above.push(entry);
  }
  return above[0].under;
}

/** What the drags of `entries` leave, by key, with their `<key> / <step>`. */
function readDrags(entries, start, names) {
  const results = new Map();
  const add = (key, text) =>
    results.set(
      key,
      text === 'gone' ? { refusal: text, text } : { text, state: parseState(text, names, start) }
    );
  for (const { key, text, under } of entries) {
    add(key, text);
    for (const entry of under)
      if (STEPS.includes(entry.key)) add(`${key} / ${entry.key}`, entry.text);
  }
  return results;
}

/**
 * @param {string[]} lines a stored file's
 * @param {Array<[string, string]>} refusals what is refused in it, and why
 * @returns {{ start: Object, startText: string, after: Map<string, { start, results }>,
 *   results: Map<string, { refusal?: string, text?: string, state?: Object }> } | null} as a run gives
 *   them, with the texts; `null` when nothing is stored for the plan
 */
export function parseStored(lines, refusals, names) {
  const [head, ...drags] = entriesOf(lines);
  if (!head) return null;
  const start = parseState(head.text, names);
  const results = readDrags(drags, start, names);
  const after = new Map();
  for (const { key, under } of drags) {
    const { state } = results.get(key);
    if (!state) continue;
    const seconds = under.filter((entry) => !STEPS.includes(entry.key));
    after.set(key, { start: state, results: readDrags(seconds, state, names) });
  }
  for (const [key, refusal] of refusals) {
    if (!key.includes(THEN)) results.set(key, { refusal });
    else {
      const [first, second] = cut(key, THEN);
      after.get(first).results.set(second, { refusal });
    }
  }
  return { start, startText: head.text, results, after };
}

/** A drag's line and those of its steps; what is refused goes to `refuse`. */
function dragLines({ start, results }, drag, names, { storedText, refuse }) {
  const lines = [];
  const add = (key, label) => {
    const result = results.get(key);
    if (!result) return;
    const { refusal, state } = result;
    if (refusal && refusal !== 'gone') refuse(key, refusal);
    else lines.push(`${label} > ${storedText(key) ?? refusal ?? changeText(start, state, names)}`);
  };
  add(drag, drag);
  // A drag refused as drawn may go on a turned plan: its line is named in full.
  const isRefused = !lines.length;
  for (const step of STEPS) add(`${drag} / ${step}`, isRefused ? `${drag} / ${step}` : `  ${step}`);
  return lines;
}

/**
 * A run as stored: its lines, and what is refused.
 * @param {Object} [options]
 * @param {Object} [options.stored] the results before
 * @param {(key: string) => boolean} [options.isSame] a result that is as the stored one keeps its line
 * @returns {{ lines: string[], refused: Array<[string, string]> }}
 */
export function linesOfRun(run, names, { stored, isSame } = {}) {
  const keepsStart = stored && isSame('start');
  const lines = [`start > ${keepsStart ? stored.startText : stateText(run.start, names)}`];
  const refused = [];
  const ofRun = {
    storedText: (key) => (keepsStart && isSame(key) ? stored.results.get(key)?.text : undefined),
    refuse: (key, why) => refused.push([key, why]),
  };
  for (const key of ['start', ...run.tried.keys()]) {
    if (run.refusedApart && run.results.get(key)?.refusal) continue;
    lines.push(...dragLines(run, key, names, ofRun));
    const from = run.after?.get(key);
    if (!from) continue;
    const was = keepsStart && isSame(key) && stored.after.get(key);
    const ofPairs = {
      storedText: (second) =>
        was && isSame(pairKey(key, second)) ? was.results.get(second)?.text : undefined,
      refuse: (second, why) => refused.push([pairKey(key, second), why]),
    };
    for (const second of from.tried.keys())
      lines.push(...dragLines(from, second, names, ofPairs).map((line) => `  ${line}`));
  }
  return { lines, refused };
}

export const readStored = (group, names) => parseStored(linesOf(group), refusalsOf(group), names);

export function writeStored(group, run, names, { stored, isSame, groups }) {
  const { lines, refused } = linesOfRun(run, names, { stored, isSame });
  writeLines(group, lines);
  writeRefusals(group, refused, groups);
}
