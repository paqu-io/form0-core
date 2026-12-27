import { buildRepeatableMetadata } from '../utilities/repeatable-helpers.js';
import { buildFormRecordSnapshot } from '../utilities/structured-record.js';

/** Restore live choice/media values with core's transformer, retaining record metadata and ID zero. */
export function restoreRecord(schema, record) {
  if (record?.raw_values && !record.form_values) return { ...record, values: record.raw_values };
  if (record?.values && !record.form_values) return record;
  const snapshot = buildFormRecordSnapshot(schema, record);
  const metadata = buildRepeatableMetadata(schema.form?.elements || []);
  function restore(source, selected, children) {
    const repeatable = { ...selected.repeatable };
    for (const info of children.values()) {
      const key = info.preferredKey;
      const stored = source.form_values?.[key] ?? source.form_values?.[info.field.data_name] ?? [];
      const rows = repeatable[key] || [];
      if (!Array.isArray(stored) || stored.length !== rows.length)
        throw new Error('Stored repeatable rows do not match the normalized snapshot.');
      repeatable[key] = rows.map((row, index) => restore(stored[index], row, info.children));
    }
    const result = { ...source, ...selected, repeatable };
    const id = source.id ?? source.record_id;
    if (id != null) result.id = id;
    return result;
  }
  const roots = new Map(
    [...metadata.repeatableSectionTree].filter(([, info]) => !info.parentPath.length)
  );
  return restore(record, { values: snapshot.raw_values, repeatable: snapshot.repeatable }, roots);
}
