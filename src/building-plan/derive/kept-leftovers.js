/**
 * What a drag's steps would work out again about the floor's leftovers (`caps.js`): the material of
 * the walls beside them, and whether it covers them. A drag moves one or two rooms, so most of it is
 * the same at every step. An answer is used again only when all it is made of is the same: for a
 * wall's material its polygon and the shapes of the rooms that clip it, for a leftover its band and
 * the material beside it. Only what a step used is kept for the next one.
 */
const samePoints = (a, b) =>
  a.length === b.length && a.every((point, i) => point.x === b[i].x && point.y === b[i].y);
const sameEntries = (a, b) => a.length === b.length && a.every((entry, i) => entry === b[i]);

/** Where to look for a polygon: the same for the same points, and seldom for others. */
const placeOf = (points) =>
  points.reduce((place, { x, y }) => place * 1.37 + x * 3.1 + y * 7.7, points.length);

/** Entries by place, those of the step before included until the next one. */
function keptEntries() {
  let now = new Map();
  let before = now;
  return {
    nextStep() {
      before = now;
      now = new Map();
    },
    /** The entry at `place` that `matches`, or the one `make` gives. */
    find(place, matches, make) {
      const here = now.get(place) ?? [];
      const found = here.find(matches);
      if (found) return found;
      const entry = before.get(place)?.find(matches) ?? make();
      now.set(place, [...here, entry]);
      return entry;
    },
  };
}

function keptLeftovers() {
  const shapes = keptEntries();
  const materials = keptEntries();
  const verdicts = keptEntries();
  return {
    nextStep() {
      for (const entries of [shapes, materials, verdicts]) entries.nextStep();
    },
    /** A room's shape: one object for as long as its corners stay, to compare and to add to. */
    shapeOf: ({ id, vertices }) =>
      shapes.find(
        id,
        (shape) => samePoints(shape.points, vertices),
        () => ({ points: vertices.map(({ x, y }) => ({ x, y })) })
      ),
    /** What is left of a wall's polygon once the rooms of these shapes clip it. */
    material: (polygon, shapes, workOut) =>
      materials.find(
        placeOf(polygon),
        (entry) => samePoints(entry.polygon, polygon) && sameEntries(entry.shapes, shapes),
        () => ({ polygon, shapes, result: workOut() })
      ).result,
    /** Whether this material covers a leftover's band. */
    isCovered: (band, material, workOut) =>
      verdicts.find(
        placeOf(band),
        (entry) => samePoints(entry.band, band) && sameEntries(entry.material, material),
        () => ({ band, material, result: workOut() })
      ).result,
  };
}

const ofStarts = new WeakMap();

/** The one of a drag, by the start its steps share (`keptStart`), ready for its next step. */
export function nextStepLeftovers(start) {
  if (!ofStarts.has(start)) ofStarts.set(start, keptLeftovers());
  const leftovers = ofStarts.get(start);
  leftovers.nextStep();
  return leftovers;
}
