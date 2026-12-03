import { copyBuildingPlanData as copy, equalValue, own } from './model.js';

const entityArray = (value) =>
  Array.isArray(value) &&
  value.every((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string');
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);

/** Identity-based patches survive unrelated row additions and removals. */
export function diffBuildingPlanSnapshots(before, after, path = [], changes = []) {
  if (equalValue(before, after)) return changes;
  if (entityArray(before) && entityArray(after)) {
    // Undo reinserts removals in original order, including adjacent facing/edge entries.
    for (let i = before.length - 1; i >= 0; i--) {
      const item = before[i];
      if (!after.some((entry) => entry.id === item.id))
        changes.push({
          path: [...path, { id: item.id }],
          before: copy(item),
          beforePresent: true,
          afterPresent: false,
          beforeIndex: i,
        });
    }
    for (let i = 0; i < after.length; i++) {
      const item = after[i];
      const previous = before.find((entry) => entry.id === item.id);
      if (!previous)
        changes.push({
          path: [...path, { id: item.id }],
          after: copy(item),
          beforePresent: false,
          afterPresent: true,
          afterIndex: i,
        });
      else diffBuildingPlanSnapshots(previous, item, [...path, { id: item.id }], changes);
    }
    const commonBefore = before
      .filter((item) => after.some((entry) => entry.id === item.id))
      .map((item) => item.id);
    const commonAfter = after
      .filter((item) => before.some((entry) => entry.id === item.id))
      .map((item) => item.id);
    if (!equalValue(commonBefore, commonAfter))
      changes.push({
        kind: 'order',
        path,
        before: before.map((item) => item.id),
        after: after.map((item) => item.id),
      });
  } else if (object(before) && object(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (!own(before, key) || !own(after, key))
        changes.push({
          path: [...path, key],
          before: own(before, key) ? copy(before[key]) : undefined,
          after: own(after, key) ? copy(after[key]) : undefined,
          beforePresent: own(before, key),
          afterPresent: own(after, key),
        });
      else diffBuildingPlanSnapshots(before[key], after[key], [...path, key], changes);
    }
  } else
    changes.push({
      path,
      before: copy(before),
      after: copy(after),
      beforePresent: true,
      afterPresent: true,
    });
  return changes;
}

function locate(root, path) {
  let parent = root;
  for (const part of path.slice(0, -1)) {
    parent =
      typeof part === 'string'
        ? parent?.[part]
        : Array.isArray(parent)
          ? parent.find((entry) => entry.id === part.id)
          : undefined;
    if (!parent || typeof parent !== 'object') return null;
  }
  const part = path.at(-1);
  if (typeof part === 'string')
    return { parent, key: part, present: own(parent, part), value: parent[part] };
  if (!Array.isArray(parent)) return null;
  const key = parent.findIndex((entry) => entry.id === part.id);
  return { parent, key, present: key >= 0, value: key >= 0 ? parent[key] : undefined };
}

export function patch(root, change, inverse) {
  if (change.kind === 'order') {
    const entry = locate(root, change.path);
    if (!entry || !Array.isArray(entry.value)) return false;
    // The order change comes after the array's own additions and removals (G22). Applied, they
    // are done: the array holds the entries of `after`, the added ones perhaps out of place.
    // Undone, it comes first: the array is still `after`; entries the edit added go to the end,
    // where their own changes remove them, and removed ones return at their index once the rest
    // are in their former order.
    const ids = entry.value.map((item) => item.id);
    const found = inverse
      ? equalValue(ids, change.after)
      : ids.length === change.after.length && change.after.every((id) => ids.includes(id));
    if (!found) return false;
    const order = inverse ? change.before : change.after;
    const byId = new Map(entry.value.map((item) => [item.id, item]));
    entry.parent[entry.key] = [
      ...order.filter((id) => byId.has(id)).map((id) => byId.get(id)),
      ...entry.value.filter((item) => !order.includes(item.id)),
    ];
    return true;
  }
  const entry = locate(root, change.path);
  if (!entry) return false;
  const expectedPresent = inverse ? change.afterPresent : change.beforePresent;
  const expected = inverse ? change.after : change.before;
  if (entry.present !== expectedPresent || (expectedPresent && !equalValue(entry.value, expected)))
    return false;
  const present = inverse ? change.beforePresent : change.afterPresent;
  const value = inverse ? change.before : change.after;
  if (typeof change.path.at(-1) === 'string') {
    if (present) entry.parent[entry.key] = copy(value);
    else delete entry.parent[entry.key];
  } else if (!present) entry.parent.splice(entry.key, 1);
  else if (entry.present) entry.parent[entry.key] = copy(value);
  else entry.parent.splice(inverse ? change.beforeIndex : change.afterIndex, 0, copy(value));
  return true;
}

export function applyChanges(snapshot, changes, inverse = false) {
  for (const change of inverse ? [...changes].reverse() : changes)
    if (!patch(snapshot, change, inverse)) return false;
  return true;
}
