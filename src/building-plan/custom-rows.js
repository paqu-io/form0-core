/** Copying a wall owner creates new independent custom row identities. */
export function renewBuildingPlanRowIdentities(subject, createId) {
  for (const rows of Object.values(subject.repeatable || {}))
    for (const row of rows) {
      row.id = createId();
      if (Object.hasOwn(row, 'record_id')) row.record_id = row.id;
      renewBuildingPlanRowIdentities(row, createId);
    }
}
