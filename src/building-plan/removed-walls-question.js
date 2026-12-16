import { formatValue, plainLabel, sourceName, specificationFor } from './shared-value-question.js';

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
function lostText(entry, snapshot, specifications) {
  if (entry.band) return `${entry.band} ${entry.key}: ${formatValue(entry.value, entry.property)}`;
  const where =
    entry.scope === 'wall'
      ? ''
      : entry.roomId
        ? ` on ${sourceName(snapshot, entry.roomId)}'s side`
        : ' on the outside';
  if (entry.collection) {
    const field =
      plainLabel(specificationFor(specifications, entry.collection)?.field) || entry.collection;
    return `${entry.count} ${entry.count === 1 ? 'record' : 'records'} in ${field}${where}`;
  }
  const field =
    plainLabel(specificationFor(specifications, entry.property)?.field) || entry.property;
  return `${field}${where}: ${formatValue(entry.value, entry.property)}`;
}

/** What the first button names: the one value or the records, else "its answers". */
function lostShort([entry, ...rest]) {
  if (rest.length || !entry) return 'its answers';
  if (entry.collection) return `its ${entry.count === 1 ? 'record' : `${entry.count} records`}`;
  return `its ${formatValue(entry.value, entry.property)}`;
}

/** "a and b", "a, b and c". */
const andList = (items) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];

/** What happens to a wall: "W7.1 lies inside W2", "W3 is no longer part of the plan". */
const fate = ({ reason, name, covering }) =>
  reason === 'gone'
    ? `${name} is no longer part of the plan`
    : `${name} lies inside ${covering || 'other walls'}`;

/**
 * The question for the walls an edit removes (`removedWalls`: the write-back's, with `floorId`),
 * worded from what the canvas shows: the edit done, the walls gone. Buttons name each result.
 * `named`: each wall removed, then the wall it lies inside, kept, for the canvas to show (G34).
 */
export function removedWallsQuestion(removed, { candidate, specifications }) {
  const walls = removed.map((entry) => ({
    reason: entry.reason,
    name: entry.label || 'A wall',
    covering: (entry.coveringId && wallLabel(candidate, entry.floorId, entry.coveringId)) || null,
    lost: entry.lost,
    text: entry.lost.map((lost) => lostText(lost, candidate, specifications)),
  }));
  const named = removed.flatMap((entry, index) => [
    { kind: 'wall', id: entry.wallId, label: walls[index].name, state: 'removed' },
    ...(entry.reason === 'inside' && walls[index].covering
      ? [{ kind: 'wall', id: entry.coveringId, label: walls[index].covering, state: 'kept' }]
      : []),
  ]);
  const question = removedWallsText(walls);
  return { ...question, named };
}

function removedWallsText(walls) {
  const keep = { id: 'cancel', label: 'Keep the previous layout' };
  if (walls.length === 1) {
    const [wall] = walls;
    const { name, lost, text } = wall;
    const buttons = [
      { id: 'remove-walls', label: `${name} removed, with ${lostShort(lost)}` },
      keep,
    ];
    if (wall.reason === 'gone')
      return {
        title: `${name} no longer in the plan`,
        message: `After this edit, ${fate(wall)}. Its own answers go with it: ${text.join('; ')}.`,
        buttons,
      };
    const inside = wall.covering || 'other walls';
    return {
      title: `${name} inside ${inside}`,
      message: `After this edit, ${fate(wall)} and is no longer a wall of its own. Its own answers go with it: ${text.join('; ')}.`,
      buttons,
    };
  }
  const listed = walls.map(({ name, text }) => `${name}, ${text.join(', ')}`).join('; ');
  const answers = `Their own answers go with them: ${listed}.`;
  const buttons = [
    {
      id: 'remove-walls',
      label: `${andList(walls.map((wall) => wall.name))} removed, with their answers`,
    },
    keep,
  ];
  if (walls.every((wall) => wall.reason === 'gone'))
    return {
      title: 'Walls no longer in the plan',
      message: `After this edit, these walls are no longer part of the plan. ${answers}`,
      buttons,
    };
  if (walls.every((wall) => wall.reason !== 'gone'))
    return {
      title: 'Walls inside other walls',
      message: `After this edit, these walls lie inside other walls and are no longer walls of their own. ${answers}`,
      buttons,
    };
  return {
    title: 'Walls removed by this edit',
    message: `After this edit, ${andList(walls.map(fate))}. ${answers}`,
    buttons,
  };
}
