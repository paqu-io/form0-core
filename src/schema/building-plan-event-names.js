import { listEventCodeNames } from '../engine/event-code-names.js';

// Authors' events in plan entries (step 6, 2, decided 2026-12-12, option A): core translates the
// names an author writes in the form's events code to the plan's internal ones, as it does for
// calculations and conditions. Physical walls and their sides, and the doors, windows and wall
// beams kept on them, never open in an entry: people edit the copies a room's wall shows, so the
// names `doors`, `windows`, `wall_beams` and their fields mean those copies.
const INTERNAL_ROLES = new Set(['physical_walls', 'wall_sides']);
// Fields core writes and never reads back from an entry (`completeRow`).
const WRITTEN_ROLES = new Set(['storage', 'geometry', 'derived', 'reference']);
// The plan's JSON besides the models (`*_model`, role `storage`): what an author never reads.
const PLAN_JSON = new Set(['room_vertices', 'wall_geometry']);

const add = (map, name, entry) => {
  if (!name) return;
  if (!map.has(name)) map.set(name, []);
  map.get(name).push(entry);
};

/**
 * The elements of a plan by the name an author knows them by (`doors`), each with the rows it stands
 * for in the plan's metadata. `isOpened`: those people open; the others are where their answers are
 * kept, of a wall or of what is on it.
 * @param {Object} meta A plan's metadata, as the expander makes it.
 * @returns {Array<{node: Object, element: string, isOpened: boolean}>}
 */
export function planElements(meta) {
  const internal = new Set(
    meta.repeatables.filter((node) => INTERNAL_ROLES.has(node.role)).map((node) => node.dataName)
  );
  return meta.repeatables.map((node) => ({
    node,
    element: node.role === 'projection' ? node.sourceNode : node.nodeKey,
    isOpened: !node.path.some((part) => internal.has(part)),
  }));
}

/**
 * The names events can use in a form's plans: each element (`rooms`, `walls`, `doors`…) and
 * every field in the elements people open, system and the author's own, by the data name the
 * author wrote; the applicability flags are left out.
 *
 * Each field also has its `parentPath`, the lists it sits in by the names events use (the plan's
 * elements, then the author's own lists inside them, as `ContextResolver` gives a field outside a
 * plan), and `isJson` for the plan's JSON (`*_model`, `room_vertices`, `wall_geometry`).
 * @param {Object[]} metas The plans' metadata, as the expander makes it.
 * @returns {{fields: Map<string, Object[]>, repeatables: Map<string, Object[]>, written: Map<string, string>}}
 *   `written`: each field the plan writes, by its internal name, with its author name.
 */
export function buildingPlanEventNames(metas) {
  const fields = new Map();
  const repeatables = new Map();
  const written = new Map();
  for (const meta of metas || []) {
    const all = planElements(meta);
    const elements = new Map(all.map(({ node, element }) => [node.dataName, element]));
    for (const { node, element, isOpened: opened } of all) {
      const depth = node.path.length;
      // The path starts at the plan's own section, which no list path names.
      const elementPath = node.path.slice(1).map((part) => elements.get(part));
      if (opened)
        add(repeatables, element, { dataName: node.dataName, element, plan: meta.dataName, depth });
      // `suffix`: the fields of a wall's list for its outside have the names of the room side's, so
      // events tell them apart as they do the outside's own fields (2026-12-27).
      const visit = (entries, parentPath, suffix = '') => {
        for (const entry of entries || []) {
          if (entry.binding?.applicabilityFor) continue;
          const name = `${entry.originalDataName}${suffix}`;
          const isWritten =
            WRITTEN_ROLES.has(entry.binding?.role) || WRITTEN_ROLES.has(entry.binding?.storageRole);
          if (isWritten) written.set(entry.dataName, name);
          if (opened) {
            const where = { element, plan: meta.dataName, depth, field: entry.field };
            const isJson =
              entry.binding?.role === 'storage' ||
              entry.binding?.storageRole === 'storage' ||
              (Boolean(entry.binding?.system) && PLAN_JSON.has(entry.originalDataName));
            add(fields, name, {
              ...where,
              dataName: entry.dataName,
              isWritten,
              isJson,
              parentPath,
            });
            if (entry.type === 'RepeatableSection')
              add(repeatables, name, { ...where, dataName: entry.dataName });
          }
          visit(
            entry.children,
            entry.type === 'RepeatableSection' ? [...parentPath, name] : parentPath,
            entry.binding?.outside ? '_outside' : suffix
          );
        }
      };
      visit(node.fields, elementPath);
    }
  }
  return { fields, repeatables, written };
}

function clashMessage(name, kind, entries, outside, planCount) {
  // From the top of the plan down (the metadata lists an element after the ones inside it).
  const found = [...entries].sort((a, b) => a.depth - b.depth);
  const plan = (entry) =>
    planCount > 1 ? `${entry.element} in the plan "${entry.plan}"` : `the plan's ${entry.element}`;
  const where =
    kind === 'fields'
      ? found.map((entry) => `of ${plan(entry)}`)
      : found.map((entry) =>
          entry.field ? `a repeatable section of ${plan(entry)}` : plan(entry)
        );
  if (outside)
    where.push(
      kind === 'fields' ? 'of the form outside the plan' : 'a repeatable section outside the plan'
    );
  const unique = [...new Set(where)];
  const places = unique.length === 1 ? `${unique[0]} twice` : unique.join(' and ');
  return kind === 'fields'
    ? `Form events use "${name}", which is a field ${places}. A name used in events must belong to one field of the form.`
    : `Form events use "${name}", which names ${places}. A name used in events must belong to one repeatable section of the form.`;
}

/**
 * Each name the events code uses that names more than one thing in the form: two plan elements'
 * fields, a plan's and the form's own, or the same element in two plans.
 * @returns {Array<{name: string, start: number, end: number, message: string}>}
 */
export function findBuildingPlanEventClashes(
  code,
  metas,
  outside,
  table = buildingPlanEventNames(metas)
) {
  const clashes = new Map();
  for (const entry of listEventCodeNames(code) || []) {
    const kind = entry.kind === 'repeatable' ? 'repeatables' : 'fields';
    const found = table[kind].get(entry.name) || [];
    const elsewhere = outside[kind].has(entry.name);
    if (!found.length || (found.length === 1 && !elsewhere)) continue;
    const id = `${kind}:${entry.name}`;
    if (!clashes.has(id))
      clashes.set(id, {
        name: entry.name,
        start: entry.start,
        end: entry.end,
        message: clashMessage(entry.name, kind, found, elsewhere, (metas || []).length),
      });
  }
  return [...clashes.values()];
}

/**
 * The events code with the author's plan names replaced by the internal ones. A name built while
 * the code runs isn't translated; an internal name stays as written.
 * @param {string} code
 * @param {Object[]} metas
 * @param {{fields: Set<string>, repeatables: Set<string>}} outside The form's names outside its plans.
 * @throws {TypeError} When a name the events use names more than one thing.
 */
export function scopeBuildingPlanEvents(code, metas, outside) {
  const listed = listEventCodeNames(code);
  if (!listed?.length) return code;
  const table = buildingPlanEventNames(metas);
  const clashes = findBuildingPlanEventClashes(code, metas, outside, table);
  if (clashes.length) throw new TypeError(clashes.map((clash) => clash.message).join('\n'));
  let result = code;
  for (const entry of [...listed].reverse()) {
    const [found] =
      table[entry.kind === 'repeatable' ? 'repeatables' : 'fields'].get(entry.name) || [];
    if (!found) continue;
    const text = entry.shorthand ? `${entry.name}: $${found.dataName}` : found.dataName;
    result = result.slice(0, entry.start) + text + result.slice(entry.end);
  }
  return result;
}
