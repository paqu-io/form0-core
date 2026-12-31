import {
  buildingPlanShownMeasure,
  buildingPlanShownUnit,
} from '../building-plan/commands/shown-units.js';
import { measureText, readMeasure, readsInFeet } from '../building-plan/field-text.js';
import { ownLists } from '../building-plan/commands/own-rows.js';
import { getBuildingPlanMetadata } from '../building-plan/metadata.js';

/** What core writes itself, so no command answers it. */
const WRITTEN = new Set(['storage', 'geometry', 'derived', 'reference']);
const NOT_ANSWERED = new Set(['CalculatedField', 'LabelField', 'TitleField', 'RepeatableSection']);

/** The rows an element's fields are in. */
const NODES = {
  floor: 'floors',
  room: 'rooms',
  wall: 'walls',
  free_wall: 'walls',
  door: 'face_doors',
  window: 'face_windows',
  wall_beam: 'face_beams',
  column: 'columns',
  beam: 'beams',
};
/** A label's unit is the metric one its schema was written with. */
const UNIT = /\s*[[(](?:m|mm|m²)[\])]$/;
/** Fields an answer gives under another name (`building-plan/commands/plan-view.js`). */
const SHOWN_AS = { clearHeight: 'floor_structural_clear_height', sill: 'window_sill_height' };

const takesAnswers = ({ field, binding }) =>
  !NOT_ANSWERED.has(field.type) &&
  !field.read_only &&
  !WRITTEN.has(binding?.role) &&
  !WRITTEN.has(binding?.storageRole);

/** An opening or a wall's side as a room sees it shows the answers kept with it. */
const isCopy = ({ binding }) => binding?.role === 'projection';
/** Where a person's answers to an entry are kept, or the rows of an author's list. */
function storedAnswer(entry) {
  if (entry.field.type === 'RepeatableSection') return entry.preferredKey;
  return takesAnswers(entry) ? entry.dataName : null;
}

/**
 * The form's building plan, as far as its commands need to know it: the names of its fields, their
 * types and the units the form shows them in.
 * @param {object} schema with its building plan expanded
 * @param {{ name: string } | null} section `readFormFields`' `plan`
 * @returns {object | null}
 */
export function readFormPlan(schema, section) {
  const meta =
    section && getBuildingPlanMetadata(schema).find(({ dataName }) => dataName === section.name);
  if (!meta) return null;
  const measurementSystem = schema.form.measurement_system === 'imperial' ? 'imperial' : 'si';
  const { floors, rooms } = meta.repeatablesByNodeKey;
  const fields = new Map();
  const names = new Map();
  const answers = new Map();
  const lists = new Map();
  const register = (entries, kinds, isInCopy = false) => {
    for (const entry of entries) {
      names.set(entry.dataName, entry.originalDataName);
      const stored = isInCopy || isCopy(entry) ? null : storedAnswer(entry);
      if (stored) answers.set(stored, entry.originalDataName);
      if (!fields.has(entry.originalDataName)) fields.set(entry.originalDataName, entry);
    }
    for (const { originalDataName: name, field, children = [] } of ownLists(entries)) {
      const on = [...new Set([...(lists.get(name)?.on ?? []), ...kinds])];
      lists.set(name, { label: field.label, on, fields: children.filter(takesAnswers) });
    }
    for (const entry of entries)
      register(entry.children ?? [], [entry.originalDataName], isInCopy || isCopy(entry));
  };
  for (const { nodeKey, fields: entries } of meta.repeatables)
    register(
      entries,
      Object.keys(NODES).filter((kind) => NODES[kind] === nodeKey)
    );
  const unit = (name, kind) => buildingPlanShownUnit(name, { kind, measurementSystem });
  const shown = (value, name, kind) =>
    measureText(value, buildingPlanShownMeasure(name, kind), measurementSystem);
  return {
    section,
    key: floors.preferredKey,
    /**
     * The lists its author added to what is in the plan, by name, each with its `label` and what it
     * is `on`: kinds of elements, or the list whose rows have it.
     */
    lists,
    /** A field by the name commands know it by. */
    field: (name) => fields.get(name)?.field,
    labelOf: (name) => fields.get(name)?.field.label?.replace(UNIT, ''),
    /** That name, from the one it is stored by. */
    nameOf: (stored) => names.get(stored) ?? stored,
    /**
     * The name of a person's answer, or of a list its author added, from what it is stored by; null for
     * what core writes. Two with one name, on a floor and on a room, are stored apart.
     */
    answerNameOf: (stored) => answers.get(stored) ?? null,
    /** `wall_thickness`, which `set` takes, for the `thickness` an answer gives of a wall. */
    fieldShown(name, kind) {
      const own = kind === 'free_wall' ? 'wall' : kind;
      const known = [
        SHOWN_AS[name],
        `${own}_${name}`,
        ...(name === 'name' ? [`${own}_label`] : []),
      ];
      return known.find((one) => fields.has(one)) ?? name;
    },
    /** What `set` takes on a kind of element, or in one of those lists. */
    fieldsOf: (kind) =>
      (lists.get(kind)?.fields ?? meta.repeatablesByNodeKey[NODES[kind]]?.fields ?? [])
        .filter(takesAnswers)
        .map(({ originalDataName }) => originalDataName),
    unit,
    /** A measure as the form's fields write it: `8' 10"` in feet and inches, `2.7` in metres. */
    shown,
    /** What is typed for a field, as the field reads it: metres; undefined when it can't. */
    read: (text, name) => readMeasure(text, buildingPlanShownMeasure(name), measurementSystem),
    /** Measures of one kind with their unit: `8' 10"`, `0.9 × 2 m`. */
    inWords(values, name, kind) {
      const text = values.map((value) => shown(value, name, kind)).join(' × ');
      const isMarked = readsInFeet(buildingPlanShownMeasure(name, kind), measurementSystem);
      return isMarked ? text : `${text} ${unit(name, kind).unit}`;
    },
    /** A field its author added is no measure, whatever its name. */
    fieldUnit: (name) => (fields.get(name)?.binding ? unit(name) : null),
    /** @param {object} state the form's */
    counts(state) {
      const all = state.repeatable?.[floors.preferredKey] ?? [];
      const inFloor = (floor) => floor.repeatable?.[rooms.preferredKey]?.length ?? 0;
      return { floors: all.length, rooms: all.reduce((sum, floor) => sum + inFloor(floor), 0) };
    },
  };
}
