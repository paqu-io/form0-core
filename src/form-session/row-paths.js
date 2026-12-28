/** Where a row is: the lists and rows to go through, from the form down. */

/** Whether two paths are of the same row. */
export const samePath = (a, b) =>
  a.length === b.length &&
  a.every(
    (part, index) =>
      part.repeatableKey === b[index].repeatableKey &&
      part.identity === b[index].identity &&
      (part.identity === 'id'
        ? part.instanceId === b[index].instanceId
        : part.index === b[index].index)
  );

export const parentPath = (path) => path.slice(0, -1);

/** Whether a request's path is one at all. */
export const validPath = (path) =>
  Array.isArray(path) &&
  !path.some(
    (part) =>
      !part ||
      typeof part.repeatableKey !== 'string' ||
      !part.repeatableKey ||
      !Number.isSafeInteger(part.index) ||
      part.index < 0 ||
      !['id', 'position'].includes(part.identity) ||
      (part.identity === 'id' &&
        !(
          (typeof part.instanceId === 'string' && part.instanceId.length) ||
          (typeof part.instanceId === 'number' && Number.isFinite(part.instanceId))
        )) ||
      (part.identity === 'position' && part.instanceId != null)
  );
