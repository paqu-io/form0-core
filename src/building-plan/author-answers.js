import { forEachConditionReference } from '../engine/condition-context.js';
import {
  BUILDING_PLAN_PROPERTIES,
  copyBuildingPlanData as copy,
  equalValue,
  own,
} from './model.js';
import { WALL_CHILDREN } from './wall-children.js';

/**
 * The answers that Undo leaves alone (2026-12-27, agreed): those to the questions a form's author adds
 * to the plan, and the rows of the author's own lists. They have no undo elsewhere in the form, so
 * they have none here. What the canvas shows and what moves it stays in: all of the plan's own fields,
 * and an author's field that gives one of them its value, or decides whether it does.
 */

/** Where an element keeps answers, by the name of their field or of the property it sets. */
const ANSWERS = [
  'values',
  'overrides',
  'properties',
  'provenance',
  'defaults',
  'providerOverrides',
];

/** The metadata's nodes, by the element of the plan their fields are on. */
const ELEMENTS = {
  floors: 'floor',
  rooms: 'room',
  walls: 'wall',
  physical_walls: 'wall',
  wall_sides: 'wall',
  doors: 'door',
  windows: 'window',
  wall_beams: 'wall_beam',
  columns: 'column',
  beams: 'beam',
  objects: 'object',
};

/** What an author's field can be to the plan, if it is anything. */
const AUTHORS_ROLES = ['property', 'provider', 'calculation'];

/** Whether the plan has a property of its own by this name: its own fields give it a value. */
const isPlans = (properties) => (name) =>
  own(BUILDING_PLAN_PROPERTIES, name) ||
  Object.values(properties).some(
    ({ property, providers = [] }) => property === name && providers.some(({ system }) => system)
  );

/** The fields that decide whether another gives one of the plan's own properties its value. */
function decidingFields(properties, isPlansOwn) {
  const names = new Set();
  for (const { property, providers = [] } of Object.values(properties))
    for (const { applies_to: filter, conditionFields = {} } of isPlansOwn(property)
      ? providers
      : [])
      if (filter?.conditions)
        forEachConditionReference(filter.conditions, ({ field_id: id }) =>
          names.add(conditionFields[id]?.data_name ?? id)
        );
  return names;
}

/**
 * The names of the answers Undo leaves alone, by the element they are on.
 * @param {object} meta the plan's metadata
 * @returns {Record<string, Set<string>>}
 */
export function authorAnswerNames({ repeatables, properties = {} }) {
  const isPlansOwn = isPlans(properties);
  const deciding = decidingFields(properties, isPlansOwn);
  const names = {};
  for (const { nodeKey, fields = [] } of repeatables) {
    const element = ELEMENTS[nodeKey];
    if (!element) continue;
    names[element] ??= new Set();
    for (const { originalDataName: name, binding } of fields) {
      // The plan's own fields all have a binding.
      const isAuthors = !binding || (!binding.system && AUTHORS_ROLES.includes(binding.role));
      if (!isAuthors || deciding.has(name) || isPlansOwn(binding?.property)) continue;
      names[element].add(name);
      if (binding?.role === 'property') names[element].add(binding.property);
    }
  }
  return names;
}

const measuresOf = (type) =>
  Object.fromEntries(
    WALL_CHILDREN.find((child) => child.type === type).fields.map(([name, key]) => [name, [key]])
  );

/**
 * The values that repeat an element's own measures, by where those are. An edit in its row writes
 * them down with the answers, and nothing drawn changes.
 */
const MEASURES = {
  door: measuresOf('door'),
  window: measuresOf('window'),
  wall_beam: measuresOf('beam'),
  column: {
    column_center_x: ['position', 'x'],
    column_center_y: ['position', 'y'],
    column_width: ['width'],
    column_depth: ['height'],
    column_rotation_deg: ['rotation'],
  },
  beam: {
    beam_start_x: ['start', 'x'],
    beam_start_y: ['start', 'y'],
    beam_end_x: ['end', 'x'],
    beam_end_y: ['end', 'y'],
    beam_width: ['width'],
    beam_depth: ['height'],
  },
  object: { object_x: ['position', 'x'], object_y: ['position', 'y'] },
};
const measureOf = (element, kind, name) =>
  MEASURES[kind][name].reduce((value, key) => value?.[key], element);

/** The lists of elements in one, and what is in each. */
const INSIDE = {
  plan: { floors: 'floor' },
  floor: { rooms: 'room', walls: 'wall' },
  // A room's faces show its walls' sides.
  room: { faces: 'wall', columns: 'column', beams: 'beam', objects: 'object' },
  wall: { sides: 'wall', doors: 'door', windows: 'window', beams: 'wall_beam' },
};

function eachElement(container, kind, visit) {
  for (const [list, element] of Object.entries(INSIDE[kind] ?? {}))
    for (const entry of container[list] ?? []) {
      visit(entry, element, `${list}:${entry.id}`);
      eachElement(entry, element, visit);
    }
}

/** An object's entries in two: those `isOut` names, and the rest. */
function split(object, isOut) {
  const parts = [{}, {}];
  for (const [name, value] of Object.entries(object)) parts[isOut(name) ? 0 : 1][name] = value;
  return parts;
}

/**
 * A plan in two: what is drawn, and the authors' answers by element. `putTogether` undoes it.
 * @param {object} plan
 * @param {Record<string, Set<string>>} names `authorAnswerNames`'
 * @returns {{ drawing: object, answers: Record<string, object> }}
 */
export function takeApart(plan, names = {}) {
  const drawing = copy(plan);
  const answers = {};
  eachElement(drawing, 'plan', (element, kind, key) => {
    const isOut = (name) => names[kind]?.has(name) === true;
    const kept = {};
    if (MEASURES[kind]) {
      kept.measures = {};
      for (const [name, value] of Object.entries(element.values ?? {}))
        if (own(MEASURES[kind], name) && equalValue(value, measureOf(element, kind, name))) {
          kept.measures[name] = {};
          delete element.values[name];
        }
    }
    for (const place of ANSWERS) {
      if (!element[place]) continue;
      // Kept also when empty: that an element has none yet isn't drawn either.
      const [out, drawn] = split(element[place], isOut);
      kept[place] = out;
      if (Object.keys(drawn).length) element[place] = drawn;
      else delete element[place];
    }
    if (element.repeatable) {
      kept.repeatable = element.repeatable;
      delete element.repeatable;
    }
    if (element.sharedChoices?.some(isOut)) {
      kept.sharedChoices = element.sharedChoices.filter(isOut);
      element.sharedChoices = element.sharedChoices.filter((name) => !isOut(name));
      if (!element.sharedChoices.length) delete element.sharedChoices;
    }
    answers[key] = kept;
  });
  return { drawing, answers };
}

/** The plan again, from its two parts; the answers of what isn't drawn any more are left out. */
export function putTogether(drawing, answers) {
  const plan = copy(drawing);
  eachElement(plan, 'plan', (element, kind, key) => {
    const { sharedChoices, repeatable, measures = {}, ...kept } = copy(answers[key] ?? {});
    for (const [place, out] of Object.entries(kept)) element[place] = { ...element[place], ...out };
    for (const name of Object.keys(measures))
      element.values = { ...element.values, [name]: copy(measureOf(element, kind, name)) };
    if (repeatable) element.repeatable = repeatable;
    if (sharedChoices) element.sharedChoices = [...(element.sharedChoices ?? []), ...sharedChoices];
  });
  return plan;
}
