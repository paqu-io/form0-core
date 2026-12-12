import { automaticNameNumber } from './default-names.js';

/** The canvases' codes: English initials; two letters for windows, whose W is the walls'. */
const CODES = { door: 'D', window: 'WN', column: 'C', beam: 'B' };
/** Columns' and beams' automatic labels (C#1, B#1: `default-names.js`). */
const STORED_CODES = { column: /^C#(\d+)$/, beam: /^B#(\d+)$/ };

/**
 * The short name the canvases show for an element (3b, decided 2026-12-11), the same in every
 * language: its code and the number of its automatic name ("Door 3" and "Porta 3" are D3, C#4 is
 * C4); a wall's label as it is (W1, W4.1); a label the person typed as typed; '' for an empty one.
 * Floors and rooms show their full name instead; bands their kind's words.
 *
 * @param {'wall' | 'door' | 'window' | 'column' | 'beam'} kind
 * @param {unknown} label the element's label
 * @returns {string}
 */
export function buildingPlanShortLabel(kind, label) {
  const text = typeof label === 'string' ? label.trim() : '';
  const code = CODES[kind];
  if (!text || !code) return text;
  const number = STORED_CODES[kind]
    ? STORED_CODES[kind].exec(text)?.[1]
    : automaticNameNumber(kind, text);
  return number != null ? `${code}${number}` : text;
}
