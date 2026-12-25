import { cut, linesOf, refusalsOf, writeLines, writeRefusals } from './expected-files.js';
import { changeText, parseState, stateText } from './plan-state.js';

// The single drags' stored results: `expected/singles/<plan>-<slant>.txt`, a line per drag with what
// it changes on the plan, and under it what the way back and the turned plans leave when that differs:
//   B 5,3 down 0.1 > B 0,0 W1 0.2; …
//     saved > door1 4.054,3.1 W3.1

/**
 * @returns {{ start: Object, results: Map<string, { refusal?: string, text?: string, state?: Object }> }
 *   | null} `null` when nothing is stored for the plan
 */
export function readStored(group, names) {
  const lines = linesOf(group);
  if (!lines.length) return null;
  const texts = new Map();
  let drag;
  for (const line of lines) {
    const [key, text] = cut(line.trimStart(), ' > ');
    if (!line.startsWith(' ')) drag = key;
    texts.set(line.startsWith(' ') ? `${drag} / ${key}` : key, text);
  }
  const start = parseState(texts.get('start'), names);
  texts.delete('start');
  const results = new Map();
  for (const [key, text] of texts)
    results.set(
      key,
      text === 'gone' ? { refusal: text, text } : { text, state: parseState(text, names, start) }
    );
  for (const [key, refusal] of refusalsOf(group)) results.set(key, { refusal });
  return { start, startText: cut(lines[0], ' > ')[1], results };
}

/** Stores a run. A result that `isSame` as the stored one keeps its line. */
export function writeStored(group, run, names, { stored, isSame, groups }) {
  const keep = (key, text) =>
    stored && isSame(key) ? (stored.results.get(key)?.text ?? text) : text;
  const isRefusal = ({ refusal }) => refusal && refusal !== 'gone';
  const lines = [
    `start > ${stored && isSame('start') ? stored.startText : stateText(run.start, names)}`,
  ];
  const refused = [];
  const add = (key, indent, label) => {
    const result = run.results.get(key);
    if (!result) return;
    if (isRefusal(result)) refused.push([key, result.refusal]);
    else
      lines.push(
        `${indent}${label} > ${keep(key, result.refusal ?? changeText(run.start, result.state, names))}`
      );
  };
  const steps = ['back', 'saved', 'mirrored', 'quarter'];
  for (const step of steps) add(`start / ${step}`, '', `start / ${step}`);
  for (const key of run.tried.keys()) {
    const isGone = isRefusal(run.results.get(key));
    add(key, '', key);
    // A drag refused as drawn may go on a turned plan: its line is named in full.
    for (const step of steps)
      add(`${key} / ${step}`, isGone ? '' : '  ', isGone ? `${key} / ${step}` : step);
  }
  writeLines(group, lines);
  writeRefusals(group, refused, groups);
}
