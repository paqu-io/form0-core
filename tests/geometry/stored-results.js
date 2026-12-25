import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { changeText, parseState, stateText } from './plan-state.js';

// The stored results: `expected/<part>/<plan>-<slant>.txt`, a line per drag with what it changes on
// the plan, and under it what the way back and the turned plans leave when that differs:
//   B 5,3 down 0.1 > B 0,0 W1 0.2; …
//     saved > door1 4.054,3.1 W3.1
// What is refused is only in `expected/refused.txt`, one line each, so that a new refusal is a line
// in the commit:
//   singles/two-c0: R2 5,2.8s left 0.1 > refused wall_clearance_conflict

const pathOf = (name) => fileURLToPath(new URL(`./expected/${name}.txt`, import.meta.url));
const linesOf = (name) => {
  const path = pathOf(name);
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
};
const write = (name, lines) => {
  const path = pathOf(name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join('\n')}\n`);
};
const cut = (line, by) => {
  const at = line.indexOf(by);
  return [line.slice(0, at), line.slice(at + by.length)];
};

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
  for (const line of linesOf('refused')) {
    const [of, rest] = cut(line, ': ');
    if (of !== group) continue;
    const [key, refusal] = cut(rest, ' > ');
    results.set(key, { refusal });
  }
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
    if (isRefusal(result)) refused.push(`${group}: ${key} > ${result.refusal}`);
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
  write(group, lines);
  const others = linesOf('refused').filter((line) => cut(line, ': ')[0] !== group);
  const order = (line) => groups.indexOf(cut(line, ': ')[0]);
  write(
    'refused',
    [...others, ...refused].sort((a, b) => order(a) - order(b))
  );
}
