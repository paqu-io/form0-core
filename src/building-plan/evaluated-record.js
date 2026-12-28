import { copyBuildingPlanData as copy, equalValue } from './model.js';

const STATES = ['errors', 'visible', 'required', 'read_only'];
const idOf = (row) => row.id ?? row.record_id;

/** What the rows of a collection are: the plan's own, or a list an author added to `node`. */
function nodeOfRows(meta, key, node) {
  const own = meta.repeatables.find((entry) => entry.preferredKey === key);
  if (own) return own;
  const list = node?.fields?.find(
    (field) => field.type === 'RepeatableSection' && field.preferredKey === key
  );
  return list ? { fields: list.children } : null;
}

function evaluatedRow(meta, row, evaluated, node) {
  const next = {};
  const values = {};
  for (const field of node?.fields || []) {
    if (field.type !== 'CalculatedField') continue;
    const value = evaluated.values?.[field.dataName] ?? null;
    if (!equalValue(row.values[field.dataName], value)) values[field.dataName] = copy(value);
  }
  if (Object.keys(values).length) next.values = { ...row.values, ...values };
  for (const state of STATES)
    if (evaluated[state] && !equalValue(row[state], evaluated[state]))
      next[state] = copy(evaluated[state]);
  const lists = {};
  for (const [key, rows] of Object.entries(row.repeatable || {})) {
    const given = new Map();
    for (const entry of evaluated.repeatable?.[key] || [])
      if (!given.has(idOf(entry))) given.set(idOf(entry), entry);
    const inside = nodeOfRows(meta, key, node);
    const list = rows.map((entry) => {
      const match = given.get(idOf(entry));
      return match ? evaluatedRow(meta, entry, match, inside) : entry;
    });
    if (list.some((entry, index) => entry !== rows[index])) lists[key] = list;
  }
  if (Object.keys(lists).length) next.repeatable = { ...row.repeatable, ...lists };
  return Object.keys(next).length ? { ...row, ...next } : row;
}

/**
 * A plan's record with what an evaluation worked out for its rows: their calculated values, their
 * errors and what they show, ask and lock. The record given stays as it is, and a row for which
 * nothing is new is that record's own.
 * @param {object} meta the plan's metadata
 * @param {object} record
 * @param {object} evaluated the evaluator's `snapshot` of it
 * @returns {object} `record` itself where nothing is new
 */
export const evaluatedRecord = (meta, record, evaluated) =>
  evaluatedRow(meta, record, evaluated, null);
