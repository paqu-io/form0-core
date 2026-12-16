import { buildingPlanQuestionWords } from './question-words.js';

/**
 * Walls an edit removes with answers or records of their own: a stretch buried inside other walls
 * (point 2, 2026-12-14: the survey's W7.1 inside W2's widened end, the Living room narrowed back
 * outside its entry; `reason: 'inside'`), or a wall left on no room's edge (queue item 1,
 * 2026-12-15: a room narrowed off it, a jog closed; `reason: 'gone'`). The canvas shows them gone
 * while asking; their own answers go with them, or the plan stays as it was.
 */

function wallLabel(snapshot, floorId, wallId) {
  const wall = snapshot.floors
    .find((floor) => floor.id === floorId)
    ?.walls.find((entry) => entry.id === wallId);
  return wall ? wall.values?.wall_label || wall.autoLabel || null : null;
}

/**
 * "Surface finish on Bathroom's side: Wallpaper", "2 records in Observations", "Lintel band
 * underside: 2.6 m" (a band row's own value, G36).
 */
function lostText(entry, snapshot, specifications, words) {
  const { say } = words;
  if (entry.band)
    return words.labelled(
      words.t(`${entry.band} ${entry.key}`),
      words.value(entry.value, entry.property)
    );
  const where = (field) =>
    entry.scope === 'wall' ? field : words.onSide(field, snapshot, entry.roomId ?? null);
  if (entry.collection) {
    const field = where(words.field(specifications, entry.collection));
    return entry.count === 1
      ? say('1 record in {field}', { field })
      : say('{count} records in {field}', { count: entry.count, field });
  }
  return words.labelled(
    where(words.field(specifications, entry.property)),
    words.value(entry.value, entry.property)
  );
}

/** The first button, naming what goes: the one value or the records, else "its answers". */
function removedOne({ name, lost: [entry, ...rest] }, words) {
  const { say } = words;
  if (rest.length || !entry) return say('{name} removed, with its answers', { name });
  if (!entry.collection)
    return say('{name} removed, with its {value}', {
      name,
      value: words.value(entry.value, entry.property),
    });
  return entry.count === 1
    ? say('{name} removed, with its record', { name })
    : say('{name} removed, with its {count} records', { name, count: entry.count });
}

/** What happens to a wall: "W7.1 lies inside W2", "W3 is no longer part of the plan". */
const fate = ({ reason, name, covering }, { say }) =>
  reason === 'gone'
    ? say('{name} is no longer part of the plan', { name })
    : say('{name} lies inside {covering}', { name, covering });

/**
 * The question for the walls an edit removes (`removedWalls`: the write-back's, with `floorId`),
 * worded from what the canvas shows: the edit done, the walls gone. Buttons name each result.
 * `named`: each wall removed, then the wall it lies inside, kept, for the canvas to show (G34).
 * In the plan's language and units (G33): `locale`, `measurementSystem`.
 */
export function removedWallsQuestion(
  removed,
  { candidate, specifications, locale, measurementSystem }
) {
  const words = buildingPlanQuestionWords({ locale, measurementSystem });
  const walls = removed.map((entry) => {
    const covering = entry.coveringId && wallLabel(candidate, entry.floorId, entry.coveringId);
    return {
      reason: entry.reason,
      name: entry.label || words.say('A wall'),
      label: covering || null,
      covering: covering || words.say('other walls'),
      lost: entry.lost,
      text: entry.lost.map((lost) => lostText(lost, candidate, specifications, words)),
    };
  });
  const named = removed.flatMap((entry, index) => [
    { kind: 'wall', id: entry.wallId, label: walls[index].name, state: 'removed' },
    ...(entry.reason === 'inside' && walls[index].label
      ? [{ kind: 'wall', id: entry.coveringId, label: walls[index].label, state: 'kept' }]
      : []),
  ]);
  return { ...removedWallsText(walls, words), named };
}

function removedWallsText(walls, words) {
  const { say } = words;
  const keep = { id: 'cancel', label: say('Keep the previous layout') };
  if (walls.length === 1) {
    const [wall] = walls;
    const { name, covering } = wall;
    const answers = words.series(wall.text);
    const buttons = [{ id: 'remove-walls', label: removedOne(wall, words) }, keep];
    if (wall.reason === 'gone')
      return {
        title: say('{name} no longer in the plan', { name }),
        message: say(
          'After this edit, {name} is no longer part of the plan. Its own answers go with it: {answers}.',
          { name, answers }
        ),
        buttons,
      };
    return {
      title: say('{name} inside {covering}', { name, covering }),
      message: say(
        'After this edit, {name} lies inside {covering} and is no longer a wall of its own. Its own answers go with it: {answers}.',
        { name, covering, answers }
      ),
      buttons,
    };
  }
  const list = words.series(walls.map(({ name, text }) => `${name}, ${text.join(', ')}`));
  const buttons = [
    {
      id: 'remove-walls',
      label: say('{names} removed, with their answers', {
        names: words.list(walls.map((wall) => wall.name)),
      }),
    },
    keep,
  ];
  if (walls.every((wall) => wall.reason === 'gone'))
    return {
      title: say('Walls no longer in the plan'),
      message: say(
        'After this edit, these walls are no longer part of the plan. Their own answers go with them: {list}.',
        { list }
      ),
      buttons,
    };
  if (walls.every((wall) => wall.reason !== 'gone'))
    return {
      title: say('Walls inside other walls'),
      message: say(
        'After this edit, these walls lie inside other walls and are no longer walls of their own. Their own answers go with them: {list}.',
        { list }
      ),
      buttons,
    };
  return {
    title: say('Walls removed by this edit'),
    message: say('After this edit, {fates}. Their own answers go with them: {list}.', {
      fates: words.list(walls.map((wall) => fate(wall, words))),
      list,
    }),
    buttons,
  };
}
