/**
 * Gives `target` a property worked out the first time it is read, for what most readers never ask
 * for; setting it settles it. It is listed and copied as any other (and worked out then).
 * @template T
 * @param {object} target
 * @param {string} name
 * @param {() => T} make
 */
export function lazily(target, name, make) {
  const settle = (value) =>
    Object.defineProperty(target, name, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  Object.defineProperty(target, name, {
    get: () => settle(make())[name],
    set: settle,
    enumerable: true,
    configurable: true,
  });
}
