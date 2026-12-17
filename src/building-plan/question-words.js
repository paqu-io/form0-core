import { BUILDING_PLAN_MEASURES } from '../schema/building-plan-measures.js';
import { buildingPlanDisplayUnit, convertBuildingPlanValue } from './display-units.js';
import { buildingPlanDecimalSign } from './length-text.js';
import { buildingPlanTranslator, normalizeBuildingPlanLocale } from './presentation.js';
import { buildingPlanFloorTitle } from './row-title.js';
import { fillSentence } from './sentence-fill.js';
import { wallChildForType } from './wall-children.js';

/**
 * The words a plan question is said in (G33, aligned 2026-12-16): whole sentences in the plan's
 * language (`question-texts.js`, merged with the plan's other translations), values as the fields
 * show them in the form's measurement system with the locale's decimal sign (2,6 m), and the
 * names a question gives what has none of its own in that language ("Pièce 1", "Poutre B#1").
 * A name typed, or given at creation, is an answer and stays as it is; a choice's label reads as
 * its field shows it. Refusals and the plan's problems are said with these words too
 * (`refusal-words.js`).
 */

/** A field's label without its unit: "Plaster thickness (mm)" is "Plaster thickness". */
export const plainLabel = (field) => (field?.label || '').replace(/\s*[[(](?:m|mm)[\])]$/, '');

/** The specification of a property, the wall's own before a face's. */
export function specificationFor(specifications, key) {
  const entries = Object.values(specifications).filter((entry) => entry.property === key);
  return entries.find((entry) => entry.nodeKey === 'walls') || entries[0];
}

/**
 * @param {{ locale?: string, measurementSystem?: 'si' | 'imperial' }} [options]
 */
export function buildingPlanQuestionWords({ locale = 'en', measurementSystem = 'si' } = {}) {
  const language = normalizeBuildingPlanLocale(locale);
  const t = buildingPlanTranslator(language);
  const sign = buildingPlanDecimalSign(language);
  const fill = (text, params) =>
    fillSentence(text, (name) => (name in params ? String(params[name]) : undefined), language);
  /** A sentence of `question-texts.js` in the plan's language, its placeholders filled. */
  const say = (sentence, params = {}) => fill(t(sentence), params);
  const number = (value, decimals) =>
    String(decimals == null ? value : Number(value.toFixed(decimals))).replace('.', sign);
  /** A text answer, or a choice's label as its field shows it. */
  const answerText = (value) =>
    typeof value === 'string'
      ? value
      : (value?.other?.[0]?.label ??
        (value?.choice?.[0] ? t(value.choice[0].label ?? value.choice[0].value) : undefined));

  /** "a and b", "a, b and c". */
  const list = (items) =>
    items.length < 2
      ? items.join('')
      : fill(t('{first} and {last}'), { first: items.slice(0, -1).join(', '), last: items.at(-1) });

  /** Parts of a sentence apart: "a; b" (French spaces its semicolon). */
  const series = (items) => items.join(language === 'fr' ? ' ; ' : '; ');

  /** A value as its field shows it: a measure in the form's units, labels for choices. */
  const value = (raw, property) => {
    if (raw == null || raw === '') return say('empty');
    if (typeof raw === 'number') {
      const measure = BUILDING_PLAN_MEASURES[property];
      if (!measure) return number(raw);
      const { unit, factor, decimals } = buildingPlanDisplayUnit(measurementSystem, measure);
      return `${number(convertBuildingPlanValue(raw, factor), decimals)} ${unit}`;
    }
    if (typeof raw === 'object') {
      const labels = [
        ...(raw.choice || raw.choices || []).map((entry) => t(entry.label ?? entry.value)),
        ...(raw.other || []).map((entry) => entry.label ?? entry.value),
      ];
      return labels.length ? labels.join(', ') : say('empty');
    }
    return String(raw);
  };

  /** A field's label in the plan's language, else `fallback`. */
  const field = (specifications, key, fallback = key) =>
    t(plainLabel(specificationFor(specifications, key)?.field) || fallback);

  /** A door, window or beam as a question names it: its label, "Poutre B#1", "Une porte". */
  const opening = (element) => {
    const type = wallChildForType(element?.type)?.type;
    const label = element?.values?.[type === 'beam' ? 'wall_beam_label' : `${type}_label`];
    // A band row goes by its band's name ("Lintel band", bands unit 2).
    const band = type === 'beam' && element?.values?.wall_beam_band?.choice?.[0]?.label;
    if (band) return label || t(band);
    if (type === 'beam') return label ? say('Beam {label}', { label }) : say('A beam');
    if (label) return label;
    return type === 'window' ? say('A window') : say('A door');
  };

  /** A room by its name, else its position on its floor (1-based). */
  const room = (entry, number) =>
    answerText(entry?.values?.room_name) || say('Room {number}', { number });

  /** Who gave a candidate value: a room's or floor's name, else its position. */
  const source = (snapshot, id) => {
    for (const floor of snapshot.floors) {
      if (floor.id === id)
        return (
          buildingPlanFloorTitle((name) => {
            const raw = floor.values?.[name];
            return name === 'floor_name' && raw?.choice?.[0]
              ? { ...raw, choice: [{ ...raw.choice[0], label: answerText(raw) }] }
              : raw;
          }) || say('the floor')
        );
      const index = floor.rooms.findIndex((entry) => entry.id === id);
      if (index >= 0) return room(floor.rooms[index], index + 1);
      for (const wall of floor.walls)
        for (const side of wall.sides || [])
          if (side.id === id) {
            const owner = floor.rooms.find((entry) => entry.id === side.roomId);
            if (!owner) return say('the outside');
            return answerText(owner.values?.room_name) || say('a room');
          }
    }
    return say('another source');
  };

  /** A field on one side of a wall: "Plaster thickness on Bathroom's side", "on the outside". */
  const onSide = (fieldText, snapshot, roomId) =>
    roomId
      ? say("{field} on {room}'s side", { field: fieldText, room: source(snapshot, roomId) })
      : say('{field} on the outside', { field: fieldText });

  /** "Height: 2.6 m". */
  const labelled = (label, shown) => say('{label}: {value}', { label, value: shown });

  return { t, say, list, series, value, field, opening, room, source, onSide, labelled };
}
