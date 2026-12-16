import { buildingPlanFootprints } from './footprints.js';
import { beamStretch, buildingPlanQuestionFocus } from './question-focus.js';
import { nameOf } from './wall-children.js';

/**
 * The door cut as a core question (G34, decided 2026-12-15): an edit that would cut a door or
 * window (`opening_cut_requires_confirmation`) asks whether the opening goes. Web and the CLI
 * asked with the browser's confirm box, mobile with an alert in its own words. Worded from what
 * the canvas shows while asking, the edit done with the openings gone: each one's wall ends
 * before it ('beyond'), no longer holds all of it ('across': a new end, corner or cut through
 * it), or is gone itself ('gone'). The buttons name each result.
 */

const EPSILON = 1e-6;

/** "a and b", "a, b and c". */
const andList = (items) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];

const labelOf = (wall) => wall.values?.wall_label || wall.autoLabel || 'A wall';

function findWall(plan, id) {
  for (const floor of plan?.floors || []) {
    const wall = floor.walls.find((entry) => entry.id === id);
    if (wall) return { floor, wall };
  }
  return null;
}

/** Whether any part of the span a–b lies along one of `wall`'s segments. */
function overlaps(wall, a, b) {
  return wall.segments.some(({ start, end }) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (!length) return false;
    const off = (p) => Math.abs(((p.x - start.x) * dy - (p.y - start.y) * dx) / length);
    if (off(a) > EPSILON || off(b) > EPSILON) return false;
    const along = (p) => ((p.x - start.x) * dx + (p.y - start.y) * dy) / length;
    const [from, to] = [along(a), along(b)].sort((x, y) => x - y);
    return to > EPSILON && from < length - EPSILON;
  });
}

/** Each cut opening with its wall's label and what happens to it, in name order. */
function cutOpenings(cut, current, candidate) {
  const listed = [];
  for (const { id, type, label } of cut.openings || []) {
    const children = (wall) => [...wall.doors, ...wall.windows, ...(wall.beams || [])];
    const holder = current.floors
      .flatMap((floor) => floor.walls.map((wall) => ({ floor, wall })))
      .find(({ wall }) => children(wall).some((entry) => entry.id === id));
    if (!holder) continue;
    // A beam added by hand asks as a door (G36): "Beam B#1", over its stretch of the wall.
    const beam = type === 'beam' && children(holder.wall).find((entry) => entry.id === id);
    const ends = beam
      ? beamStretch(holder.wall, beam)?.ends
      : buildingPlanFootprints(holder.floor, 1).physicalOpenings.find((entry) => entry.id === id)
          ?.points;
    const after = findWall(candidate, holder.wall.id);
    const fate = !after
      ? 'gone'
      : ends && !overlaps(after.wall, ends[0], ends[1])
        ? 'beyond'
        : 'across';
    listed.push({
      id,
      kind: beam ? 'beam' : type === 'window' ? 'window' : 'door',
      name: beam ? nameOf(beam) : label,
      wallId: holder.wall.id,
      wall: labelOf(after?.wall || holder.wall),
      fate,
    });
  }
  return listed.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** One clause for the openings of one wall: "W7 ends before Door 1". */
function clause({ fate, wall }, names, several) {
  if (fate === 'beyond') return `${wall} ends before ${andList(names)}`;
  if (fate === 'gone') return `${wall} is no longer part of the plan`;
  return `${andList(names)} no longer ${several ? 'fit' : 'fits'} on ${wall}`;
}

/**
 * The question for a cut (`cut`: the issue, with `openings`), worded from the plans before
 * (`current`) and after the edit with the openings removed (`candidate`); `focus` names the
 * openings (removed) and their walls (kept, or removed with them) for the canvas.
 * @returns {{ title: string, message: string, buttons: Array<{ id: string, label: string }>,
 *   focus: ReturnType<typeof buildingPlanQuestionFocus>, openingIds: string[] }}
 */
export function openingCutQuestion({ cut, current, candidate }) {
  const openings = cutOpenings(cut, current, candidate);
  const names = openings.map((opening) => opening.name);
  const byWall = new Map();
  for (const opening of openings) {
    const key = `${opening.wallId}:${opening.fate}`;
    if (!byWall.has(key)) byWall.set(key, { ...opening, names: [] });
    byWall.get(key).names.push(opening.name);
  }
  const groups = [...byWall.values()];
  let message;
  if (openings.length === 1) {
    const [{ fate, wall, name }] = openings;
    message =
      fate === 'gone'
        ? `After this edit, ${wall} is no longer part of the plan, and ${name} with it.`
        : `After this edit, ${clause(openings[0], [name], false)}, so ${name} is no longer part of the plan.`;
  } else {
    const clauses = groups.map((group) => clause(group, group.names, group.names.length > 1));
    message = `After this edit, ${andList(clauses)}, so ${andList(names)} are no longer part of the plan.`;
  }
  const named = [
    ...openings.map(({ kind, id, name }) => ({ kind, id, label: name, state: 'removed' })),
    ...groups.map(({ wallId, wall, fate }) => ({
      kind: 'wall',
      id: wallId,
      label: wall,
      state: fate === 'gone' ? 'removed' : 'kept',
    })),
  ];
  return {
    title:
      openings.length === 1
        ? `${names[0]} no longer in the plan`
        : 'Openings no longer in the plan',
    message,
    buttons: [
      { id: 'remove-openings', label: `${andList(names)} removed` },
      { id: 'cancel', label: 'Keep the previous layout' },
    ],
    focus: buildingPlanQuestionFocus({ current, candidate, named }),
    openingIds: [...(cut.openingIds || [])],
  };
}
