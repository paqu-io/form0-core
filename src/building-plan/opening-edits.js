import { copyBuildingPlanData as copy, planIssue, equalValue } from './model.js';
import { GEOMETRY_EPSILON as EPS } from './geometry.js';
import { labelOf, nameOf, spanOf, wallChildren } from './wall-children.js';

/** Return partial opening/facing intersections, combining portions of the same room before testing. */
export function partialOpeningCuts(snapshot) {
  const cuts = [];
  for (const floor of snapshot.floors)
    for (const wall of floor.walls)
      for (const opening of wallChildren(wall))
        for (const room of floor.rooms) {
          const span = spanOf(opening);
          const intervals = room.faces
            .filter((face) => face.wallId === wall.id)
            .flatMap((face) =>
              face.bindings.filter((b) => b.segmentId === opening.segmentId).map((b) => b.interval)
            )
            .sort((a, b) => a[0] - b[0]);
          const merged = [];
          for (const [from, to] of intervals) {
            const previous = merged.at(-1);
            if (previous && from <= previous[1] + EPS) previous[1] = Math.max(previous[1], to);
            else merged.push([from, to]);
          }
          const overlap = merged.reduce(
            (size, [from, to]) =>
              size +
              Math.max(0, Math.min(to, opening.offset + span) - Math.max(from, opening.offset)),
            0
          );
          if (overlap > EPS && overlap < span - EPS)
            cuts.push({
              floorId: floor.id,
              wallId: wall.id,
              roomId: room.id,
              id: opening.id,
              type: opening.type,
              label: labelOf(opening),
              extent: merged,
              offset: opening.offset,
              width: span,
              segmentId: opening.segmentId,
            });
        }
  return cuts;
}

/** Discover an exact, reviewable removal set before retrying an edit. All attempts are private
 * candidates; the callback settles and validates the complete candidate, including captured extents.
 */
export function prepareBuildingPlanEdit(current, operation, apply, validate) {
  const openings = new Map(
    current.floors.flatMap((floor) =>
      floor.walls.flatMap((wall) =>
        wallChildren(wall).map((opening) => [
          opening.id,
          { ...opening, floorId: floor.id, wallId: wall.id },
        ])
      )
    )
  );
  const previousCuts = partialOpeningCuts(current);
  const requested = operation.removeOpeningIds;
  const base = { ...operation };
  delete base.removeOpeningIds;
  const affected = new Set();
  const targets = (edit) =>
    edit.type === 'batch'
      ? edit.operations.flatMap(targets)
      : edit.type === 'update_opening'
        ? [edit.openingId]
        : [];
  const editedOpenings = new Set(targets(base));
  const run = (ids) => {
    const candidate = copy(current);
    for (const id of ids) {
      const opening = openings.get(id);
      apply(candidate, {
        type: 'remove_opening',
        floorId: opening.floorId,
        wallId: opening.wallId,
        openingId: id,
      });
    }
    const result = apply(candidate, base);
    const issues = validate(candidate);
    const other = issues.filter((issue) => issue.code !== 'opening_outside_wall');
    if (other.length) throw Object.assign(new Error(other[0].message), { issues: other });
    const cuts = partialOpeningCuts(candidate).filter(
      (cut) =>
        !previousCuts.some(
          (previous) =>
            previous.id === cut.id &&
            previous.roomId === cut.roomId &&
            previous.wallId === cut.wallId &&
            previous.segmentId === cut.segmentId &&
            previous.offset === cut.offset &&
            previous.width === cut.width &&
            equalValue(previous.extent, cut.extent)
        )
    );
    const idsToRemove = [
      ...new Set([...cuts.map((cut) => cut.id), ...issues.map((issue) => issue.subject?.id)]),
    ];
    return { candidate, result, idsToRemove };
  };
  let prepared;
  for (let attempt = 0; attempt <= openings.size; attempt++) {
    let discovered = [];
    try {
      prepared = run(affected);
      discovered = prepared.idsToRemove;
    } catch (error) {
      if (
        error.issues?.some((issue) =>
          ['opening_crosses_edit_boundary', 'opening_crosses_split'].includes(issue.code)
        )
      )
        discovered = error.issues.flatMap((issue) => issue.openingIds || [issue.subject?.id]);
      else throw error;
    }
    if (!discovered.length) break;
    const previous = affected.size;
    const edited = discovered.find((id) => editedOpenings.has(id));
    if (edited) {
      const item = openings.get(edited);
      const message = `${nameOf(item)} does not fit. Move it or ${item?.type === 'beam' ? 'shorten it' : 'reduce its width'}.`;
      throw Object.assign(new Error(message), {
        issues: [planIssue('opening_outside_wall', message)],
      });
    }
    for (const id of discovered) {
      if (!openings.has(id))
        throw Object.assign(
          new Error('The opening does not fit. Move it or change the wall edit.'),
          {
            issues: [
              planIssue(
                'opening_outside_wall',
                'The opening does not fit. Move it or change the wall edit.',
                { type: 'opening', id }
              ),
            ],
          }
        );
      affected.add(id);
    }
    if (previous === affected.size)
      throw new Error('Move the opening before changing this boundary.');
  }
  const ids = [...affected];
  if (
    requested !== undefined &&
    (!Array.isArray(requested) ||
      requested.length !== ids.length ||
      new Set(requested).size !== ids.length ||
      requested.some((id) => !affected.has(id)))
  )
    throw Object.assign(new Error('The affected openings changed. Review this edit again.'), {
      issues: [
        planIssue(
          'stale_opening_resolution',
          'The affected openings changed. Review this edit again.'
        ),
      ],
    });
  if (!ids.length) return prepared;
  if (requested === undefined) {
    const items = ids.map((id) => {
      const item = openings.get(id);
      return { id, type: item.type, label: labelOf(item) };
    });
    const message = `This edit cuts through ${items.map((item) => item.label).join(', ')}. Keep the previous layout, or confirm this position and remove ${ids.length === 1 ? 'the opening' : 'these openings'}.`;
    throw Object.assign(new Error(message), {
      issues: [
        planIssue('opening_cut_requires_confirmation', message, null, {
          openingIds: ids,
          openings: items,
        }),
      ],
    });
  }
  return run(affected);
}
