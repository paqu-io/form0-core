import { differences } from './differences.js';
import { WAYS_BACK } from './drags.js';
import { looksWrong } from './looks-wrong.js';
import { TURNS } from './singles.js';

// A run beside the stored results: what changed, the most serious kind first.

export const KINDS = [
  ['start', 'The plan itself is drawn otherwise'],
  ['refused', 'Went, and is refused now'],
  ['wrong', 'Goes, and looks wrong now'],
  ['stays', 'Dragged back, no longer returns'],
  ['turned', 'Mirrored or turned, no longer goes the same way'],
  ['drags', 'Other drags than stored'],
  ['result', 'Another result'],
  ['reason', 'Refused as before, for another reason'],
  ['better', 'Was refused or did not return, and does now'],
  ['names', "Only walls' names"],
];

/** Stored to 0.01 mm: 0.02 mm or more off is another result. */
const TOLERANCE = 2e-5;

/**
 * @param {{ start: Object, results: Map }} stored
 * @param {{ start: Object, tried: Map, results: Map }} run
 * @param {Object} options
 * @param {string[]} options.names the rooms'
 * @param {boolean} [options.partial] the run tried only some of the stored drags, on the plan as drawn
 * @returns {Array<{ key: string, kind: string, was: string, now: string, wrong: string[] }>}
 */
export function changesBetween(stored, run, { names, partial = false }) {
  const found = [];
  const add = (key, kind, was, now, wrong = []) => found.push({ key, kind, was, now, wrong });
  const compare = (a, b) => differences(a, b, { names, tolerance: TOLERANCE });
  const say = (list) => list.map(({ text }) => text).join('; ');
  const isNames = (list) => list.every(({ kind }) => kind === 'names');

  const compareStarts = () => {
    const list = compare(stored.start, run.start);
    if (list.length) add('start', isNames(list) ? 'names' : 'start', 'as stored', say(list));
    if (partial) return;
    for (const turn of TURNS) {
      const key = `start / ${turn}`;
      if (stored.results.has(key) !== run.results.has(key))
        add(
          key,
          'start',
          ...(run.results.has(key) ? ['as drawn', 'otherwise'] : ['otherwise', 'as drawn'])
        );
    }
  };

  /** Whether the drag goes in both, so that its ways back can be compared. */
  const compareDrag = (key, drag) => {
    const [was, now] = [stored.results.get(key), run.results.get(key)];
    if (!was) add(key, 'drags', 'not stored', now.refusal ?? 'goes');
    else if (was.refusal || now.refusal) {
      if (was.refusal === now.refusal) return false;
      const kind = !was.refusal ? 'refused' : now.refusal ? 'reason' : 'better';
      add(key, kind, was.refusal ?? 'goes', now.refusal ?? 'goes');
    } else {
      const list = compare(was.state, now.state);
      const [asked, asks] = [was.state, now.state].map((state) => state.asks ?? 'nothing');
      if (asked !== asks) list.push({ kind: 'asks', text: `asks ${asks}, before ${asked}` });
      if (!list.length) return true;
      // A plan that is only opened has nothing dragged to look at.
      const flags = (start, state) => (drag.at ? looksWrong(start, state, drag, names) : []);
      const known = new Set(flags(stored.start, was.state).map((x) => x.what));
      const wrong = flags(run.start, now.state).filter((x) => !known.has(x.what));
      const kind = isNames(list) ? 'names' : wrong.length ? 'wrong' : 'result';
      add(
        key,
        kind,
        'as stored',
        say(list),
        wrong.map((x) => x.text)
      );
      return true;
    }
    return false;
  };

  const compareWayBack = (key) => {
    const [was, now] = [stored.results.get(key), run.results.get(key)];
    if (!was && !now) return;
    // Not stored: the plan returns.
    const [before, after] = [was?.state ?? stored.start, now?.state ?? run.start];
    const left = (start, state) => say(compare(start, state)) || 'returns';
    const told = [
      was?.refusal ?? left(stored.start, before),
      now?.refusal ?? left(run.start, after),
    ];
    if (was?.refusal || now?.refusal) {
      if (was?.refusal === now?.refusal) return;
      if (!was || !now) add(key, was ? 'better' : 'stays', ...told);
      else if (was.refusal) add(key, now.refusal ? 'reason' : 'result', ...told);
      else add(key, 'refused', ...told);
      return;
    }
    const list = compare(before, after);
    if (!list.length) return;
    const [returned, returns] = told.map((text) => text === 'returns');
    add(key, isNames(list) ? 'names' : returned ? 'stays' : returns ? 'better' : 'result', ...told);
  };

  const compareTurned = (key) => {
    const [was, now] = [stored.results.get(key), run.results.get(key)];
    if (!was && !now) return;
    const told = (entry) => entry?.refusal ?? (entry ? 'goes otherwise' : 'as drawn');
    if (was?.state && now?.state) {
      const list = compare(was.state, now.state);
      if (!isNames(list)) add(key, 'turned', 'as stored', say(list));
    } else if (told(was) !== told(now)) add(key, now ? 'turned' : 'better', told(was), told(now));
  };

  compareStarts();
  for (const [key, drag] of run.tried) {
    if (compareDrag(key, drag)) for (const step of WAYS_BACK) compareWayBack(`${key} / ${step}`);
    if (!partial) for (const turn of TURNS) compareTurned(`${key} / ${turn}`);
  }
  if (!partial)
    for (const key of stored.results.keys())
      if (!run.tried.has(key.split(' / ')[0]) && !key.includes(' / '))
        add(key, 'drags', 'stored', 'no such corner or wall');
  return found;
}

/** The changes as text, by kind; `limit` of each. */
export function describeChanges(list, { limit = 10 } = {}) {
  const lines = [];
  for (const [kind, title] of KINDS) {
    const of = list.filter((change) => change.kind === kind);
    if (!of.length) continue;
    lines.push('', `${title}: ${of.length}`);
    for (const { group, key, was, now, wrong } of of.slice(0, limit)) {
      lines.push(`  ${group ? `${group}: ` : ''}${key}`, `    was: ${was}`, `    now: ${now}`);
      if (wrong?.length) lines.push(`    looks wrong: ${wrong.join('; ')}`);
    }
    if (of.length > limit) lines.push(`  … ${of.length - limit} more`);
  }
  return lines.join('\n');
}
