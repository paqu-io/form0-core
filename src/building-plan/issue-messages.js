/**
 * A refusal's sentences, each once (aligned 2026-12-17). Core reports one issue per element an
 * edit touches, so one refusal can carry the same sentence many times (the floor's clear height
 * at 0: one per wall). Hosts show each distinct sentence once, in the order they came, and keep
 * every issue for what the canvas outlines. Moved from form0-react's `groupPlanMessages` (1e, M1)
 * so web, mobile and the CLI share one rule.
 *
 * Issues are `{ code, message, subject, ...details }`; an issue without a message is named by
 * its code, one with neither is skipped.
 */

/**
 * The issues grouped by their sentence, in the order the sentences first came.
 * @param {Array<{ code?: string, message?: string } | null | undefined>} issues
 * @returns {Array<{ message: string, issues: object[] }>}
 */
export function groupBuildingPlanIssues(issues) {
  const groups = new Map();
  for (const issue of Array.isArray(issues) ? issues : []) {
    const message = String(issue?.message || issue?.code || '').trim();
    if (!message) continue;
    if (!groups.has(message)) groups.set(message, { message, issues: [] });
    groups.get(message).issues.push(issue);
  }
  return [...groups.values()];
}

/**
 * Each distinct sentence of the issues once, in order: what a host writes under a field or in
 * a banner.
 * @param {Array<{ code?: string, message?: string } | null | undefined>} issues
 * @returns {string[]}
 */
export function buildingPlanIssueMessages(issues) {
  return groupBuildingPlanIssues(issues).map((group) => group.message);
}
