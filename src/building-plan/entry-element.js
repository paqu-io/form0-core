/**
 * The element of the plan a row's entry is about, as the canvas has it, to mark it there: a wall by
 * its face; a door, a window, a wall beam or a band by its face and its own id; a room, a column or
 * a room beam by its own. A floor, and what isn't drawn (an object), has none.
 * @param {string} nodeKey the row's collection in the plan's metadata
 * @param {{ model?: { id: string }, faceId?: string } | null} selected the row (`resolveRow`)
 * @returns {{ collection: string, id: string } | null}
 */
export function buildingPlanEntryElement(nodeKey, selected) {
  const id = selected?.model?.id;
  if (!id) return null;
  if (['rooms', 'walls', 'columns', 'beams'].includes(nodeKey)) return { collection: nodeKey, id };
  const collection = {
    doors: 'doors',
    face_doors: 'doors',
    windows: 'windows',
    face_windows: 'windows',
    wall_beams: 'wallBeams',
    face_beams: 'wallBeams',
  }[nodeKey];
  return collection && selected.faceId ? { collection, id: `${selected.faceId}:${id}` } : null;
}
