import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

// The files under `expected/`: a text per plan, and `refused.txt` with every refusal, one line each:
//   singles/two-c0: R2 5,2.8s left 0.1 > refused wall_clearance_conflict

const pathOf = (name) => fileURLToPath(new URL(`./expected/${name}.txt`, import.meta.url));

export const linesOf = (name) => {
  const path = pathOf(name);
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
};

export const writeLines = (name, lines) => {
  const path = pathOf(name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join('\n')}\n`);
};

/** The two parts of a line, before and after the first `by`. */
export const cut = (line, by) => {
  const at = line.indexOf(by);
  return [line.slice(0, at), line.slice(at + by.length)];
};

/** @returns {Array<[string, string]>} what is refused in a group, and why */
export const refusalsOf = (group) =>
  linesOf('refused')
    .map((line) => cut(line, ': '))
    .filter(([of]) => of === group)
    .map(([, rest]) => cut(rest, ' > '));

/** Replaces a group's refusals; `groups` gives the file its order. */
export function writeRefusals(group, refusals, groups) {
  const others = linesOf('refused').filter((line) => cut(line, ': ')[0] !== group);
  const lines = refusals.map(([key, why]) => `${group}: ${key} > ${why}`);
  const order = (line) => groups.indexOf(cut(line, ': ')[0]);
  writeLines(
    'refused',
    [...others, ...lines].sort((a, b) => order(a) - order(b))
  );
}
