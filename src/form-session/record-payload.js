import { copyEventData as clone } from './event-session.js';

function savedRows(repeatable) {
  return Object.fromEntries(
    Object.entries(repeatable || {}).map(([key, rows]) => [
      key,
      rows.map((row) => {
        const copy = clone(row);
        for (const property of ['errors', 'visible', 'required', 'read_only'])
          delete copy[property];
        copy.repeatable = savedRows(copy.repeatable);
        return copy;
      }),
    ])
  );
}

/**
 * What a save gives: the record as its host's `serializeRecord` writes it, a row as its list keeps
 * it, or an unfinished record's raw values.
 */
export function createPayloads({ schema, recordOptions, serializeRecord, draftsAsRecords }) {
  return {
    /** What the host says of the record besides its answers, such as who fills it in. */
    addOptions(options) {
      recordOptions = { ...recordOptions, ...clone(options) };
    },
    async serialize(entry, snapshot, intent, validationSummary) {
      const { path } = entry;
      const stamp = new Date().toISOString();
      if (!path.length && !recordOptions.created_at_client)
        recordOptions = {
          ...recordOptions,
          created_at_client: snapshot.values.created_at_client || stamp,
        };
      const timestamps = {
        created_at_client:
          recordOptions.created_at_client || snapshot.values.created_at_client || stamp,
        updated_at_client: stamp,
        created_at_server: null,
        updated_at_server: null,
      };
      const rowSnapshot = {
        ...clone(entry.row),
        values: clone(snapshot.values),
        repeatable: savedRows(snapshot.repeatable),
      };
      for (const property of ['errors', 'visible', 'required', 'read_only'])
        delete rowSnapshot[property];
      const payload = path.length
        ? { ...rowSnapshot, values: clone(snapshot.values), updated_at_client: stamp }
        : intent === 'draft' && !draftsAsRecords
          ? {
              raw_values: clone(snapshot.values),
              repeatable: savedRows(snapshot.repeatable),
              timestamps,
            }
          : serializeRecord(
              { values: snapshot.values, repeatable: snapshot.repeatable },
              {
                ...recordOptions,
                ...timestamps,
                '@status': schema.form?.status_field
                  ? snapshot.values[schema.form.status_field.data_name]
                  : recordOptions['@status'],
              }
            );
      return {
        payload,
        meta: {
          rawValues: clone(snapshot.values),
          repeatable: savedRows(snapshot.repeatable),
          timestamps,
          validationSummary,
        },
      };
    },
  };
}
