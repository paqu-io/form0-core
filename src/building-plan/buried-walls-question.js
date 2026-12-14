import { formatValue, plainLabel, sourceName, specificationFor } from './shared-value-question.js';

/**
 * Point 2 (2026-12-14): an edit buried a stretch of wall inside other walls (the survey's W7.1
 * inside W2's widened end, the Living room narrowed back outside its entry). The canvas shows it
 * gone while asking; its own answers go with it, or the plan stays as it was.
 */

function wallLabel(snapshot, floorId, wallId) {
  const wall = snapshot.floors
    .find((floor) => floor.id === floorId)
    ?.walls.find((entry) => entry.id === wallId);
  return wall ? wall.values?.wall_label || wall.autoLabel || null : null;
}

/** "Surface finish on Bathroom's side: Wallpaper", "2 records in Observations". */
function lostText(entry, snapshot, specifications) {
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

/**
 * The question for the walls an edit buried (`buried`: the write-back's, with `floorId`), worded
 * from what the canvas shows: the edit done, the walls gone. Buttons name each result.
 */
export function buriedWallsQuestion(buried, { candidate, specifications }) {
  const walls = buried.map((entry) => ({
    name: entry.label || 'A wall',
    covering: (entry.coveringId && wallLabel(candidate, entry.floorId, entry.coveringId)) || null,
    lost: entry.lost,
    text: entry.lost.map((lost) => lostText(lost, candidate, specifications)),
  }));
  const keep = { id: 'cancel', label: 'Keep the previous layout' };
  if (walls.length === 1) {
    const [{ name, covering, lost, text }] = walls;
    const inside = covering || 'other walls';
    return {
      title: `${name} inside ${inside}`,
      message: `After this edit, ${name} lies inside ${inside} and is no longer a wall of its own. Its own answers go with it: ${text.join('; ')}.`,
      buttons: [{ id: 'remove-buried', label: `${name} removed, with ${lostShort(lost)}` }, keep],
    };
  }
  const names = walls.map((wall) => wall.name);
  return {
    title: 'Walls inside other walls',
    message: `After this edit, these walls lie inside other walls and are no longer walls of their own. Their own answers go with them: ${walls
      .map(({ name, text }) => `${name}, ${text.join(', ')}`)
      .join('; ')}.`,
    buttons: [
      {
        id: 'remove-buried',
        label: `${names.slice(0, -1).join(', ')} and ${names.at(-1)} removed, with their answers`,
      },
      keep,
    ],
  };
}
