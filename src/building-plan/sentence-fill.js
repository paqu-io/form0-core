const VOWEL = /^[aeiouyàâäéèêëîïôöûùüœæ]/i;

/**
 * A translated sentence's {placeholders} filled (G33, refusals unit): `part(name, start)` gives
 * a placeholder's words, or undefined to leave it as it is; `start` when it opens the sentence.
 * In French, "de" and "que" before words that start with a vowel elide ("la sous-face d’une
 * poutre", "les murs d’Entrée"), as a name's or a value's first letter is only known here.
 * @param {string} text the sentence, in its language
 * @param {(name: string, start: boolean) => string | undefined} part
 * @param {string} language the plan's language ('en', 'fr', 'it', 'es')
 * @returns {string}
 */
export function fillSentence(text, part, language) {
  return text.replace(/(\b(?:[Dd]e|[Qq]ue) )?\{(\w+)\}/g, (match, word, name, offset) => {
    const value = part(name, offset === 0);
    if (value === undefined) return match;
    if (word && language === 'fr' && VOWEL.test(value)) return `${word.slice(0, -2)}’${value}`;
    return `${word || ''}${value}`;
  });
}
