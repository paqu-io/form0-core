import { flattenFields } from '../utilities/field-helpers.js';
import { createStructuredRecord } from '../utilities/record-transformer.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import { formVersion, recordVersion } from '../utilities/version-utils.js';
import { preserveStructuredMediaMetadata, withMediaDetails } from './media-details.js';

/**
 * Regenerate unique IDs for repeatable section instances within a structured record.
 * Ensures every child record receives a fresh UUID for each submission.
 * @param {Object} record - Structured record object (mutated in place)
 */
function regenerateRepeatableRecordIds(record) {
  if (!record || !record.form_values) {
    return;
  }

  const assignIds = (formValues) => {
    if (!formValues || typeof formValues !== 'object') {
      return;
    }

    Object.values(formValues).forEach((value) => {
      if (!Array.isArray(value) || value.length === 0) {
        return;
      }

      const appearsRepeatable = value.every(
        (entry) =>
          entry &&
          typeof entry === 'object' &&
          Object.prototype.hasOwnProperty.call(entry, 'form_values')
      );

      if (!appearsRepeatable) {
        return;
      }

      value.forEach((entry) => {
        if (!entry || typeof entry !== 'object') {
          return;
        }

        const newId = generateUuidV7();
        entry.id = newId;
        if (!entry.record_id) {
          entry.record_id = newId;
        }

        assignIds(entry.form_values);
      });
    });
  };

  assignIds(record.form_values);
}

/**
 * The ids a saved record needs: its own, and one for this save that all its rows share.
 * @param {object} given options that may have them already
 */
function withRecordIds(given) {
  const options = { ...given };
  if (!options.mainRecordId && options.mainRecordId !== 0) options.mainRecordId = generateUuidV7();
  if (!options.changeset_id) options.changeset_id = generateUuidV7();
  if (options.childRecordIds) options.childRecordIds = { ...options.childRecordIds };
  return options;
}

/**
 * A form's answers as a saved record (`createStructuredRecord`), with its ids and its media's details.
 * @param {object} schema
 * @param {{ values: object, repeatable?: object }} state
 * @param {object} [options] `createStructuredRecord`'s: ids, timestamps, status
 * @param {boolean} [preserveRowIds] whether rows keep the ids they have, not new ones
 */
export function serializeRecord(schema, state, options = {}, preserveRowIds = false) {
  if (options.version !== undefined && !recordVersion.isValid(options.version)) {
    throw new Error('Invalid record version. Must be a positive integer (e.g., 1, 2, 3)');
  }
  if (schema.form?.version !== undefined && !formVersion.isValid(schema.form.version)) {
    throw new Error(
      'Invalid form version format. Use simple format (e.g., "1", "2-dev1704123456") or semantic (e.g., "1.1.1", "1.2.0-dev1704123456")'
    );
  }
  // Flatten form elements to get field mappings
  const flattenedFields = flattenFields(schema.form?.elements || []);

  // Generate UUIDs for records and media fields
  const enhancedState = withMediaDetails(state, flattenedFields);
  const recordOptions = withRecordIds(options);

  // Pass both flattened fields (for key mapping) and original elements (for nesting)
  const structuredRecord = createStructuredRecord(enhancedState, flattenedFields, {
    ...recordOptions,
    originalElements: schema.form?.elements || [],
    // Pass top-level fields for record transformer title/status computation
    title_field: schema.form?.title_field || null,
    status_field: schema.form?.status_field || null,
    // If client provided @status in options, merge it here so transformer picks it up
    '@status': options['@status'] || undefined,
  });
  preserveStructuredMediaMetadata(
    structuredRecord,
    enhancedState,
    schema.form?.elements || [],
    options.fieldKeyMode
  );

  // Ensure each repeatable instance receives a fresh UUID so connector inserts remain unique
  if (!preserveRowIds) regenerateRepeatableRecordIds(structuredRecord);

  return structuredRecord;
}
