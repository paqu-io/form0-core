import { equalValue } from '../model.js';

/**
 * An answer kept short however large the plan is (2026-12-26): a floor's height can change 120
 * walls, and whoever reads the answer, a person or an AI that pays for every word, needs "120
 * walls: height 3 to 2.7". What is left out is in `inspect last`, element by element.
 */

/** As many of a kind are listed one by one: the walls of a room just added, by their ids. */
const LISTED = 8;
/** As many of those that changed exactly alike, before one entry says it for all. */
const LISTED_ALIKE = 3;
const LONG_TEXT = 100;

const isPlace = (value) => value != null && [value.x, value.y].every(Number.isFinite);
const isShort = (value) =>
  value == null ||
  ['number', 'boolean'].includes(typeof value) ||
  (typeof value === 'string' && value.length <= LONG_TEXT) ||
  (typeof value.other === 'string' && value.other.length <= LONG_TEXT);

/** The entries in groups by `key`, in the order they came. */
function alike(entries, key) {
  const groups = new Map();
  for (const entry of entries) {
    const name = JSON.stringify(key(entry));
    if (groups.has(name)) groups.get(name).push(entry);
    else groups.set(name, [entry]);
  }
  return [...groups.values()];
}

/** Where what stands in a room is. */
const PLACES = { column: ['position'], beam: ['start', 'end'], free_wall: ['start', 'end'] };

/** What differs, with its values; a shape, a list or a long text is only named. */
const shortDifference = ({ from, to, ...named }, places = []) => {
  const isTold = places.includes(named.field) ? isPlace : isShort;
  return isTold(from) && isTold(to) ? { ...named, from, to } : named;
};

/**
 * What differs in a group: each thing once, with how many it differs in where not in all, and its
 * values where they are the same in each.
 */
function differencesIn(group) {
  return alike(
    group.flatMap(({ id, what }) => what.map((entry) => ({ id, ...entry }))),
    ({ field }) => field
  ).map((entries) => {
    const [{ field, from, to }] = entries;
    const count = new Set(entries.map(({ id }) => id)).size;
    const same = entries.every((entry) => equalValue([entry.from, entry.to], [from, to]));
    const reason = entries[0].reason;
    const explained = reason && entries.every((entry) => equalValue(entry.reason, reason));
    const named = {
      field,
      ...(count < group.length ? { count } : {}),
      ...(explained ? { reason } : {}),
    };
    return same ? shortDifference({ ...named, from, to }, PLACES[group[0].kind]) : named;
  });
}

const counted = (group) => ({
  kind: group[0].kind,
  count: group.length,
  ...(group.length <= LISTED ? { ids: group.map(({ id }) => id) } : {}),
  ...(group[0].what ? { what: differencesIn(group) } : {}),
});

/** A room's wall with one end moved, by a corner or the wall beside it; moved whole, others tell. */
function movedEnd(what) {
  const ends = what.map(({ field }) => field).filter((field) => ['start', 'end'].includes(field));
  return ends.length === 1 ? ends : [];
}

function listed({ what, answers, ...entry }) {
  if (answers) {
    const short = Object.entries(answers).filter(([, value]) => isShort(value));
    return { ...entry, answers: Object.fromEntries(short.slice(0, LISTED)) };
  }
  if (!what) return entry;
  const places = entry.kind === 'wall' ? movedEnd(what) : PLACES[entry.kind];
  return { ...entry, what: what.map((one) => shortDifference(one, places)) };
}

/** A list with the elements of a kind counted past the first few, but for the ones `named`. */
function shortList(entries, named) {
  const own = entries.filter(({ id }) => named.has(id));
  const others = entries.filter(({ id }) => !named.has(id));
  return [
    ...own.map(listed),
    ...alike(others, ({ kind }) => kind).flatMap((group) => {
      if (group.length > LISTED) return [counted(group)];
      return alike(group, ({ id, what }) => what ?? id).flatMap((same) =>
        same.length > LISTED_ALIKE ? [counted(same)] : same.map(listed)
      );
    }),
  ];
}

/** A reason that many elements share is said once, with the elements when they are few. */
function shortIssues(issues) {
  return alike(issues, ({ code, message }) => [code, message]).map((group) => {
    if (group.length === 1) return group[0];
    const [{ code, message }] = group;
    const subjects = group.map(({ subject }) => subject).filter(Boolean);
    const few = subjects.length && subjects.length <= LISTED;
    return { code, message, count: group.length, ...(few ? { subjects } : {}) };
  });
}

/**
 * @param {object} answer a command's, with everything it touched
 * @param {object} [command] what was asked: an element it names is always listed by itself
 */
export function shortAnswer(answer, command) {
  const named = new Set(
    Object.values(command || {})
      .filter((value) => typeof value === 'string')
      .map((value) => value.split(':').at(-1))
  );
  return {
    ...answer,
    created: shortList(answer.created, named),
    changed: shortList(answer.changed, named),
    removed: shortList(answer.removed, named),
    issues: shortIssues(answer.issues),
  };
}
