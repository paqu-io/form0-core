const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const variable = (name) => new RegExp(`\\$${escaped(name)}(?![A-Za-z0-9_])`, 'g');
/** `'name'` in `ON('change', 'name')` and `SETVALUE('name', …)`. */
const targets = (name) => [
  new RegExp(`((?:ON|OFF)\\(\\s*['"][^'"]+['"]\\s*,\\s*)(['"])${escaped(name)}\\2`, 'g'),
  new RegExp(`(SETVALUE\\(\\s*)(['"])${escaped(name)}\\2`, 'g'),
];
/** `'beds'` in `REPEATABLESUM($rooms, 'beds')`, with the name of the list. */
const summed = (name) =>
  new RegExp(`(REPEATABLE(?:SUM|VALUES)\\(\\s*\\$(\\w+)\\s*,\\s*)(['"])${escaped(name)}\\3`, 'g');

/** Where a field is, `drawing.rooms.note`; one that isn't in a plan goes by its name alone. */
export const placed = (field, place) => (place ? `${place}.${field.data_name}` : field.data_name);
const placeOf = (question) => question.slice(0, question.lastIndexOf('.'));

/**
 * How a form names one of its fields, in conditions and in code, where a name can mean another field
 * (`planScopes`). A form's own field goes by its name wherever a plan has no field of that name.
 * @param {{ key: string, data_name: string }} field
 * @param {string | null} place where in a plan it is, `drawing.rooms`; null for a field of the form
 */
export function createFieldNames({ key, data_name: name }, place) {
  const question = placed({ data_name: name }, place);

  /** What follows its data name in code: a wall's question has a second one, for the outside. */
  function endings(scope) {
    if (!place) return !name || scope?.names.has(name) ? [] : [''];
    return [...(scope?.names ?? [])]
      .filter(([, meant]) => meant === question)
      .map(([alias]) => alias.slice(name.length));
  }
  /** An event can name a field of the form by its key. */
  const isKeyInCode = (scope) => !place && Boolean(key) && !scope?.names.has(key);
  /** Whether a list of this name is the one the field is in, for what is summed. */
  function isItsList(list, scope) {
    const meant = scope?.names.get(list);
    return place ? meant === place : meant === undefined;
  }

  return {
    isKey(named, scope) {
      if (typeof named !== 'string' || !named) return false;
      const meant = scope?.keys.get(named);
      return place ? meant === question : meant === undefined && [key, name].includes(named);
    },
    isInCode(code, scope) {
      if (typeof code !== 'string') return false;
      const aliases = endings(scope).map((ending) => name + ending);
      if (isKeyInCode(scope)) aliases.push(key);
      if (
        aliases.some(
          (alias) =>
            variable(alias).test(code) ||
            new RegExp(`(?:ON|OFF|SETVALUE)\\([^)]*['"]${escaped(alias)}['"]`).test(code)
        )
      )
        return true;
      return Boolean(name) && [...code.matchAll(summed(name))].some((m) => isItsList(m[2], scope));
    },

    /** The same code with the field's new name. */
    renameInCode(code, after, scope) {
      let renamed = !name
        ? code
        : code.replace(summed(name), (all, start, list, quote) =>
            isItsList(list, scope) ? start + quote + after.data_name + quote : all
          );
      const renameTargets = (alias, to) => {
        for (const pattern of targets(alias))
          renamed = renamed.replace(pattern, (_all, start, quote) => start + quote + to + quote);
      };
      for (const ending of endings(scope)) {
        renamed = renamed.replace(variable(name + ending), () => `$${after.data_name}${ending}`);
        renameTargets(name + ending, after.data_name + ending);
      }
      if (isKeyInCode(scope)) renameTargets(key, after.key);
      return renamed;
    },

    /** Whether another field, nearer than this one, has the name there already. */
    isTaken(other, scope) {
      const meant = scope?.names.get(other);
      if (meant === undefined || endings(scope).length === 0) return false;
      return scope.places.indexOf(placeOf(meant)) > scope.places.indexOf(place);
    },
  };
}
