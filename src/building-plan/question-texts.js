import { QUESTION_TEXTS_ES } from './question-texts-es.js';
import { QUESTION_TEXTS_FR } from './question-texts-fr.js';
import { QUESTION_TEXTS_IT } from './question-texts-it.js';

/**
 * The plan questions' sentences in French, Italian and Spanish (G33, aligned 2026-12-16), merged
 * into the plan's translations by `presentation.js` as the tag and band texts are. Keys are whole
 * English sentences with `{placeholders}`: the builders say one per case (one wall or several,
 * gone or inside) rather than gluing fragments, so each language keeps its own grammar. Two cases
 * worded alike in English differ by a placeholder's name ('{name} removed' for one opening,
 * '{names} removed' for several), since another language may word them apart. Every opening
 * (door, window, beam) is feminine in all three; a wall is masculine in French and Spanish and
 * feminine in Italian, so sentences about walls and about openings stay apart. One file per
 * language, each kept under 300 lines.
 */
export const QUESTION_TEXTS = Object.freeze({
  fr: QUESTION_TEXTS_FR,
  it: QUESTION_TEXTS_IT,
  es: QUESTION_TEXTS_ES,
});
