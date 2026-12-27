/** A row's place as a text, to compare: two readings of the form give the same one. */
export const rowKey = (path) =>
  path
    .map(({ repeatableKey, instanceId, index }) => `${repeatableKey}/${instanceId ?? `[${index}]`}`)
    .join('/');
