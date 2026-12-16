import { formatValue, plainLabel, specificationFor } from './shared-value-question.js';

/** A wall as the canvas labels it; `undefined` when it is not on the plan. */
function wallLabel(snapshot, floorId, wallId) {
  const wall = snapshot.floors
    .find((floor) => floor.id === floorId)
    ?.walls.find((entry) => entry.id === wallId);
  return wall && (wall.values?.wall_label || wall.autoLabel || null);
}

/**
 * What each wall changes, as a person reads it (G32, 2026-12-10): the wall the canvas shows while
 * asking (the edit with the new defaults), the wall it came from when the edit divided it, whether
 * it changes exposure, and each value from before to after.
 */
function describe(inherited, { candidate, current, specifications }) {
  const walls = new Map();
  for (const change of inherited) {
    const wall = candidate.floors
      .find((floor) => floor.id === change.floorId)
      ?.walls.find((entry) => entry.id === change.wallId);
    if (!walls.has(change.wallId)) {
      const label = wallLabel(candidate, change.floorId, change.wallId) || 'This wall';
      const from =
        change.fromWallId && change.fromWallId !== change.wallId
          ? wallLabel(current, change.floorId, change.fromWallId)
          : null;
      walls.set(change.wallId, {
        id: change.wallId,
        label,
        name: from && from !== label ? `${label} (part of ${from})` : label,
        plain: !from || from === label,
        becomes: change.exposureChanged ? wall?.exposure : null,
        values: [],
      });
    }
    walls.get(change.wallId).values.push({
      field:
        plainLabel(specificationFor(specifications, change.property)?.field) || change.property,
      before: formatValue(change.before, change.property),
      after: formatValue(change.after, change.property),
    });
  }
  return [...walls.values()];
}

/**
 * The message for one change, from what the canvas shows while asking (the edit with the new
 * defaults, G27): the wall, its value now, and what it was.
 */
function oneChange({ name, plain, becomes, values: [value] }) {
  const was = `It was ${value.before}.`;
  if (becomes)
    return `${name} is now an ${becomes} wall: its ${value.field} is shown at the ${becomes} default, ${value.after}. ${was}`;
  return plain
    ? `${name}'s ${value.field} is shown at the new default, ${value.after}. ${was}`
    : `The ${value.field} of ${name} is shown at the new default, ${value.after}. ${was}`;
}

/** The message for several: each wall, what it becomes, its values now and before. */
function severalChanges(walls) {
  const parts = walls.map(
    ({ name, becomes, values }) =>
      `${name}${becomes ? `, now ${becomes}` : ''}: ${values
        .map(({ field, before, after }) => `${field} ${after} (was ${before})`)
        .join(', ')}`
  );
  return `These values are shown at their new defaults: ${parts.join('; ')}.`;
}

/**
 * "Review wall changes" (`session.js`): the inherited physical values an edit would change
 * (`inherited`, asked under 'ask') and the custom answers a split would copy (`transfers`, asked
 * when copying is off). Its title, message and buttons; the session adds its context.
 * `candidate`: the plan with the edit and the new defaults; `current`: the plan before it.
 * `reseats`: the previous values ('preserve') prepare the edit again at the current widths, so a
 * width a contact formed or broke is kept; otherwise only answers are restored.
 * The buttons name each result, not a verb: the canvas shows one of them while asking (G32).
 */
export function reviewQuestion({
  inherited,
  transfers,
  candidate,
  current,
  specifications,
  reseats = false,
}) {
  const walls = describe(inherited, { candidate, current, specifications });
  const [change] = inherited;
  // The values on the buttons when one changes and the previous value is kept by 'preserve'.
  const named =
    inherited.length === 1 &&
    (reseats || !(change.property === 'wall_thickness' && change.exposureChanged));
  const copying = (label) =>
    transfers.length ? `${label}${label.includes(',') ? ',' : ''} and copy answers` : label;
  const value = walls[0]?.values[0];
  return {
    // The walls whose values change, as the message labels them, for the canvas (G34).
    named: walls.map(({ id, label }) => ({ kind: 'wall', id, label, state: 'kept' })),
    title: 'Review wall changes',
    message: [
      inherited.length === 1 ? oneChange(walls[0]) : '',
      inherited.length > 1 ? severalChanges(walls) : '',
      transfers.length
        ? 'This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.'
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    buttons: inherited.length
      ? [
          {
            id: 'apply',
            label: copying(
              named
                ? `${value.after}, ${walls[0].becomes ? `${walls[0].becomes} default` : 'new default'}`
                : 'New defaults, as shown'
            ),
          },
          {
            id: 'preserve',
            label: copying(named ? `${value.before}, as before` : 'Previous values'),
          },
          { id: 'cancel', label: 'Cancel operation' },
        ]
      : [
          { id: 'apply', label: 'Copy answers' },
          { id: 'cancel', label: 'Cancel operation' },
        ],
  };
}
