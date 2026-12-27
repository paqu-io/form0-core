import { findingsInScope, indexPathOf, isFindingFixed, planIssueView } from './plan-findings.js';
import { planProblemView } from './plan-problem-items.js';

const NONE = Object.freeze({ items: Object.freeze([]), markers: Object.freeze([]) });

/**
 * What a plan lists as its issues and marks on its elements, from what it shows down: the plan's
 * problems to fix before its floor is saved (bands 4a), first, then the form's findings (1e, M2),
 * minus those an entry's draft has fixed since the form last looked.
 * @param {{
 *   problems?: object[],
 *   findings?: import('./plan-findings.js').PlanFinding[],
 *   scopePath: Array<{ key: string, id: string }> | null,
 *   readRepeatable: () => object,
 *   draft?: boolean,
 * }} input `problems`: the view's report; `findings`: `planFindings`; `scopePath`: the id
 *   path of the floor or the room shown; `readRepeatable`: the `repeatable` of the record the plan
 *   shows, from the floors down, asked for only when there is something to list; `draft`: an
 *   entry's, whose edits the form hasn't looked at yet
 * @returns {{
 *   items: Array<{ key: string, title: string, detail: string, fieldName: string | null,
 *     indexPath: Array<{ key: string, index: number }> }>,
 *   markers: Array<Array<{ key: string, index: number }>>,
 * }} `indexPath`: the row to select (`selectRow`) or open; `markers`: for `setFindingMarkers`
 */
export function planIssues({
  problems = [],
  findings = [],
  scopePath,
  readRepeatable,
  draft = false,
}) {
  if (!scopePath) return NONE;
  const inScope = findingsInScope(findings, scopePath);
  if (!problems.length && !inScope.length) return NONE;
  const repeatable = readRepeatable();
  const plan = planProblemView(problems, indexPathOf(repeatable, scopePath));
  const left = inScope.filter((finding) => !(draft && isFindingFixed(finding, repeatable)));
  const found = planIssueView(left, { scopeDepth: scopePath.length, repeatable });
  const markers = new Map(
    [...plan.markers, ...found.markers].map((path) => [JSON.stringify(path), path])
  );
  return { items: [...plan.items, ...found.items], markers: [...markers.values()] };
}
