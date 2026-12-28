import { parse } from 'acorn';
import { collectFreeReferences } from '../utilities/free-references.js';
import { COLLECTION_NAMES } from '../utilities/repeatable-collections.js';

/** `'size'` in `REPEATABLESUM($defects, 'size')`: the one text of a calculation that is a name. */
function collectionTarget(node, parent) {
  const [list, target] = parent?.type === 'CallExpression' ? parent.arguments : [];
  if (list !== node || !COLLECTION_NAMES.has(parent.callee.name)) return null;
  return target?.type === 'Literal' && typeof target.value === 'string' ? target : null;
}

/**
 * Scope free field references while preserving literal text, object keys and local bindings.
 * @param {string} source
 * @param {Map<string, string>} aliases each name as the author wrote it, with the one it is stored by
 * @param {Map<string, Map<string, string>>} [lists] the same for the fields of each list, by its name
 */
export function scopeBuildingPlanExpression(source, aliases, lists = new Map()) {
  if (typeof source !== 'string' || !source.trim()) return source;
  let syntax;
  try {
    syntax = parse(source, { ecmaVersion: 'latest', allowReturnOutsideFunction: true });
  } catch {
    // Existing expression diagnostics own invalid JavaScript; never guess at a rewrite.
    return source;
  }
  const replacements = new Map();
  for (const { node, parent } of collectFreeReferences(syntax)) {
    if (!node.name.startsWith('$') || !aliases.has(node.name.slice(1))) continue;
    const value = `$${aliases.get(node.name.slice(1))}`;
    replacements.set(node.start, {
      end: node.end,
      value: parent?.type === 'Property' && parent.shorthand ? `${node.name}: ${value}` : value,
    });
    const target = collectionTarget(node, parent);
    const stored = target && lists.get(node.name.slice(1))?.get(target.value);
    if (stored) replacements.set(target.start, { end: target.end, value: `'${stored}'` });
  }
  let result = source;
  for (const [start, { end, value }] of [...replacements].sort((a, b) => b[0] - a[0]))
    result = result.slice(0, start) + value + result.slice(end);
  return result;
}

export function scopeBuildingPlanConditions(value, aliases, fieldKeys = new Map()) {
  if (Array.isArray(value))
    return value.map((entry) => scopeBuildingPlanConditions(entry, aliases, fieldKeys));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (key === 'field_id' && typeof entry === 'string')
        return [key, fieldKeys.get(entry) || entry];
      if (['field', 'field_name', 'data_name'].includes(key) && typeof entry === 'string')
        return [key, aliases.get(entry) || entry];
      return [key, scopeBuildingPlanConditions(entry, aliases, fieldKeys)];
    })
  );
}
