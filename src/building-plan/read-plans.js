/**
 * The plan read last from a record, by the form's plan (its `meta`): `{ record, plan }`, as
 * `readBuildingPlanRecord` takes them (`known`). A floor and each room of it open a canvas of their
 * own on the same record, and each read the whole building again; from what was read last, only a
 * floor that changed is. Nobody may change either: a record kept here is a copy of its reader's.
 */
const read = new WeakMap();

/** @returns {{ record: object, plan: object } | null} */
export const lastReadPlan = (meta) => read.get(meta) || null;

/** @param {object} meta @param {{ record: object, plan: object }} known */
export const keepReadPlan = (meta, { record, plan }) => void read.set(meta, { record, plan });
