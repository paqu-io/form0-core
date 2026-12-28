import {
  buildDatasetDescriptors,
  resolveDatasetRowTitle,
} from '../utilities/dataset-descriptors.js';
import { flattenFields } from '../utilities/field-helpers.js';

const schemaLabels = new WeakMap();
function labelsForSchema(schema) {
  if (!schema || typeof schema !== 'object') return { fields: new Map(), descriptors: [] };
  if (!schemaLabels.has(schema))
    schemaLabels.set(schema, {
      fields: new Map(
        flattenFields(schema?.form?.elements || []).flatMap((field) => [
          [field.key, field],
          [field.data_name, field],
        ])
      ),
      descriptors: buildDatasetDescriptors(schema),
    });
  return schemaLabels.get(schema);
}

function createInstancePathLabeler(schema, snapshot) {
  const { fields, descriptors } = labelsForSchema(schema);
  const indexes = new WeakMap();
  const paths = new Map();
  return (path = []) => {
    const signature = JSON.stringify(path);
    if (paths.has(signature)) return paths.get(signature);
    let record = snapshot;
    const titles = path.map((part) => {
      const rows = record?.repeatable?.[part.repeatableKey] || [];
      if (part.identity === 'id') {
        if (!indexes.has(rows))
          indexes.set(rows, new Map(rows.map((row) => [row.id ?? row.record_id, row])));
        record = indexes.get(rows).get(part.instanceId);
      } else record = rows[part.index];
      const descriptor = descriptors.find(
        (entry) =>
          entry.repeatable_output_key === part.repeatableKey ||
          entry.repeatable_field_id === part.repeatableKey
      );
      return (
        resolveDatasetRowTitle(descriptor, record?.values || {}) ||
        `${fields.get(part.repeatableKey)?.label || part.repeatableKey} ${part.index + 1}`
      );
    });
    const label = titles.length ? titles.join(' / ') : schema?.form?.name || 'Form';
    paths.set(signature, label);
    return label;
  };
}

/** What a changed value is called in the review before a save: its row, then its field. */
export function createChangeLabels(schema, snapshot) {
  const { fields } = labelsForSchema(schema);
  const pathLabel = createInstancePathLabeler(schema, snapshot);
  return (change) =>
    `${pathLabel(change.instancePath)} · ${fields.get(change.fieldKey)?.label || change.fieldName || 'Record'}`;
}
