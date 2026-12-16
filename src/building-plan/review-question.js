import { buildingPlanQuestionWords } from './question-words.js';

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
function describe(inherited, { candidate, current, specifications }, words) {
  const walls = new Map();
  for (const change of inherited) {
    const wall = candidate.floors
      .find((floor) => floor.id === change.floorId)
      ?.walls.find((entry) => entry.id === change.wallId);
    if (!walls.has(change.wallId)) {
      const label = wallLabel(candidate, change.floorId, change.wallId) || words.say('This wall');
      const from =
        change.fromWallId && change.fromWallId !== change.wallId
          ? wallLabel(current, change.floorId, change.fromWallId)
          : null;
      walls.set(change.wallId, {
        id: change.wallId,
        label,
        name:
          from && from !== label ? words.say('{label} (part of {from})', { label, from }) : label,
        plain: !from || from === label,
        becomes: change.exposureChanged ? wall?.exposure : null,
        values: [],
      });
    }
    walls.get(change.wallId).values.push({
      field: words.field(specifications, change.property),
      before: words.value(change.before, change.property),
      after: words.value(change.after, change.property),
    });
  }
  return [...walls.values()];
}

/**
 * The message for one change, from what the canvas shows while asking (the edit with the new
 * defaults, G27): the wall, its value now, and what it was.
 */
function oneChange({ name, plain, becomes, values: [value] }, { say }) {
  const { field, after, before } = value;
  const params = { name, field, after, before };
  if (becomes === 'interior')
    return say(
      '{name} is now an interior wall: its {field} is shown at the interior default, {after}. It was {before}.',
      params
    );
  if (becomes)
    return say(
      '{name} is now an exterior wall: its {field} is shown at the exterior default, {after}. It was {before}.',
      params
    );
  return plain
    ? say("{name}'s {field} is shown at the new default, {after}. It was {before}.", params)
    : say('The {field} of {name} is shown at the new default, {after}. It was {before}.', params);
}

/** The message for several: each wall, what it becomes, its values now and before. */
function severalChanges(walls, words) {
  const { say } = words;
  const parts = walls.map(({ name, becomes, values }) => {
    const listed = values.map((value) => say('{field} {after} (was {before})', value)).join(', ');
    if (becomes === 'interior')
      return say('{name}, now interior: {values}', { name, values: listed });
    if (becomes) return say('{name}, now exterior: {values}', { name, values: listed });
    return words.labelled(name, listed);
  });
  return say('These values are shown at their new defaults: {walls}.', {
    walls: words.series(parts),
  });
}

/** The first button when one value changes: the value with the default it takes. */
function defaultLabel({ after }, becomes, { say }) {
  if (becomes === 'interior') return say('{value}, interior default', { value: after });
  if (becomes) return say('{value}, exterior default', { value: after });
  return say('{value}, new default', { value: after });
}

/**
 * "Review wall changes" (`session.js`): the inherited physical values an edit would change
 * (`inherited`, asked under 'ask') and the custom answers a split would copy (`transfers`, asked
 * when copying is off). Its title, message and buttons; the session adds its context.
 * `candidate`: the plan with the edit and the new defaults; `current`: the plan before it.
 * `reseats`: the previous values ('preserve') prepare the edit again at the current widths, so a
 * width a contact formed or broke is kept; otherwise only answers are restored.
 * The buttons name each result, not a verb: the canvas shows one of them while asking (G32).
 * In the plan's language and units (G33): `locale`, `measurementSystem`.
 */
export function reviewQuestion({
  inherited,
  transfers,
  candidate,
  current,
  specifications,
  reseats = false,
  locale,
  measurementSystem,
}) {
  const words = buildingPlanQuestionWords({ locale, measurementSystem });
  const { say } = words;
  const walls = describe(inherited, { candidate, current, specifications }, words);
  const [change] = inherited;
  // The values on the buttons when one changes and the previous value is kept by 'preserve'.
  const named =
    inherited.length === 1 &&
    (reseats || !(change.property === 'wall_thickness' && change.exposureChanged));
  // After a label with a comma of its own ("New defaults, as shown"), English puts one before
  // "and copy answers"; decided on the English, as a translation's decimal comma doesn't count.
  const copying = (label, comma = true) => {
    if (!transfers.length) return label;
    return comma
      ? say('{choice}, and copy answers', { choice: label })
      : say('{choice} and copy answers', { choice: label });
  };
  const value = walls[0]?.values[0];
  return {
    // The walls whose values change, as the message labels them, for the canvas (G34).
    named: walls.map(({ id, label }) => ({ kind: 'wall', id, label, state: 'kept' })),
    title: say('Review wall changes'),
    message: [
      inherited.length === 1 ? oneChange(walls[0], words) : '',
      inherited.length > 1 ? severalChanges(walls, words) : '',
      transfers.length
        ? say(
            'This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.'
          )
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    buttons: inherited.length
      ? [
          {
            id: 'apply',
            label: copying(
              named ? defaultLabel(value, walls[0].becomes, words) : say('New defaults, as shown')
            ),
          },
          {
            id: 'preserve',
            label: copying(
              named ? say('{value}, as before', { value: value.before }) : say('Previous values'),
              named
            ),
          },
          { id: 'cancel', label: say('Cancel operation') },
        ]
      : [
          { id: 'apply', label: say('Copy answers') },
          { id: 'cancel', label: say('Cancel operation') },
        ],
  };
}
