/**
 * What the plan says when an edit made in one room changed others (the small web items, 2026-12-29):
 * "Kitchen changes too", from the controller's `changedRooms`, while a length is typed and once a
 * drag is let go of, until the next press. In the status line, and on a phone in its panel.
 */

/**
 * @param {object} view the plan's view
 * @returns {{ key: string, params: Record<string, string | number> } | null} for `planText`
 */
export function alsoChanges(view) {
  const { changedRooms, scope } = view.controller || {};
  if (!changedRooms?.length) return null;
  const nameOf = (id) => view.rooms.find((room) => room.id === id)?.displayLabel || null;
  const names = changedRooms.map(nameOf);
  const said = (kind, params) => ({ key: `plan.status.alsoChanges.${kind}`, params });
  const [first, second] = names;
  if (names.length === 1 && first)
    return said(first === nameOf(scope?.roomId) ? 'another' : 'one', { room: first });
  if (names.length === 2 && first && second && first !== second)
    return said('two', { first, second });
  return said('other', { count: names.length });
}
