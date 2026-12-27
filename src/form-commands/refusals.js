import { normalizeBuildingPlanLocale } from '../building-plan/presentation.js';
import { ISSUE_TEXTS, LISTED_WORDS } from './issue-texts.js';

/**
 * One thing that is wrong: `code` for a program, `params` what its sentence names. The sentence, its
 * `message`, is made where an answer goes out (`createIssueWords`), in the host's language.
 */
export const formIssue = (code, params = {}, more = {}) => ({ code, params, ...more });

/**
 * @param {string} [locale]
 * @returns {(issue: object) => object} the issue with its sentence; one that has it already, the
 *   plan's or the host's, as it is
 */
export function createIssueWords(locale) {
  const language = normalizeBuildingPlanLocale(locale);
  const said = (name, value) =>
    name === 'kinds' ? (LISTED_WORDS[language][value] ?? value) : String(value);
  return (issue) => {
    if (issue.message !== undefined) return issue;
    const { code, params, ...more } = issue;
    const message = ISSUE_TEXTS[language][code].replace(/\{(\w+)\}/g, (match, name) =>
      Object.hasOwn(params, name) ? said(name, params[name]) : match
    );
    return { code, message, ...more };
  };
}
const inEnglish = createIssueWords('en');

/** A command that can't be carried out: it becomes an answer (`refused`), never a crash. */
export const refusal = (...issues) =>
  Object.assign(new Error(inEnglish(issues[0]).message), { issues });
