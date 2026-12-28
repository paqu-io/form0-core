import { copyEventData as clone } from './event-session.js';

/**
 * What is wrong in a record or a row as its engine sees it, for the events and the checks of a save.
 * @param {object} entry the scope (`record-scopes.js`)
 * @param {object} snapshot its state
 */
export function scopeSummary(entry, snapshot) {
  const requiredFieldErrors = [],
    generalErrors = [];
  for (const name of entry.names) {
    if (snapshot.visible?.[name] === false || !snapshot.errors?.[name]) continue;
    const issue = {
      fieldName: name,
      errorMessage: snapshot.errors[name],
      instancePath: clone(entry.path),
    };
    (snapshot.required?.[name] &&
    (snapshot.values[name] == null ||
      snapshot.values[name] === '' ||
      (Array.isArray(snapshot.values[name]) && !snapshot.values[name].length))
      ? requiredFieldErrors
      : generalErrors
    ).push(issue);
  }
  // Preview already validates committed inline records. Open drafts are not serialized by root save.
  const visit = (repeatable, path = entry.path) =>
    Object.entries(repeatable || {}).forEach(([key, rows]) => {
      for (const [index, row] of (Array.isArray(rows) ? rows : []).entries()) {
        const id = row.id ?? row.record_id ?? null;
        const rowPath = [
          ...path,
          { repeatableKey: key, instanceId: id, index, identity: id == null ? 'position' : 'id' },
        ];
        for (const [name, message] of Object.entries(row.errors || {})) {
          if (!message || row.visible?.[name] === false) continue;
          const issue = { fieldName: name, errorMessage: message, instancePath: clone(rowPath) };
          (row.required?.[name] && (row.values?.[name] == null || row.values[name] === '')
            ? requiredFieldErrors
            : generalErrors
          ).push(issue);
        }
        visit(row.repeatable, rowPath);
      }
    });
  visit(snapshot.repeatable);
  return {
    hasErrors: Boolean(requiredFieldErrors.length || generalErrors.length),
    requiredFieldErrors,
    generalErrors,
    orderedIssues: [...requiredFieldErrors, ...generalErrors],
  };
}
