// import crypto from 'crypto';

// export function generateKey(dataName) {
//   const hash = crypto.createHash('sha1').update(dataName).digest('hex');
//   return hash.slice(0, 5);
// }

export function generateKey(dataName) {
  let hash = 2166136261;
  for (let i = 0; i < dataName.length; i++) {
    hash ^= dataName.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return Math.abs(hash >>> 0)
    .toString(16)
    .slice(0, 8);
}

/**
 * The key for a new field. It is made from the data name, and from `name_2` and on when another field
 * has that key: one that was renamed keeps the key of its first name.
 * @param {string} dataName
 * @param {{ has: (key: string) => boolean }} taken the keys the form has, a Set or a Map by key
 * @returns {string}
 */
export function generateFreeKey(dataName, taken) {
  let key = generateKey(dataName);
  for (let count = 2; taken.has(key); count += 1) key = generateKey(`${dataName}_${count}`);
  return key;
}
