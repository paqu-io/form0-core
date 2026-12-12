import { parse } from 'acorn';
import { collectFreeReferences } from '../utilities/free-references.js';

/** Scope free field references while preserving literal text, object keys and local bindings. */
export function scopeBuildingPlanExpression(source, aliases) {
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
