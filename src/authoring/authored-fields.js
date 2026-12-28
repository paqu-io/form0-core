import { flattenFields } from '../utilities/field-helpers.js';

/** A plan's own fields, which an expanded form has among its elements already. */
const addedToPlan = ({ elements, node_overrides: nodes }) =>
  elements?.length
    ? []
    : Object.values(nodes ?? {}).flatMap((node) => fieldsIn(node?.extra_elements));

const fieldsIn = (elements) =>
  flattenFields(elements).flatMap((field) => [
    field,
    field?.title_field,
    ...(field?.type === 'BuildingPlanSection' ? addedToPlan(field) : []),
  ]);

/**
 * Every field a form's author wrote, wherever it stands (2026-12-27): in Sections and lists, inside a
 * building plan, and the status and title fields.
 * @param {object} form
 * @returns {object[]}
 */
export const authoredFields = (form) =>
  [...fieldsIn(form.elements), form.status_field, form.title_field].filter(Boolean);
