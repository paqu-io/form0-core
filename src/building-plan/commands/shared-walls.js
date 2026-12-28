/**
 * Shared physical walls in a drawing, not pairs guessed from labels or nearby lines. The face ids
 * are the ones each room names in commands; the physical wall itself is listed once.
 */
export function sharedWallsIn(floor, view, { room, face } = {}) {
  const names = new Map(view.rooms.map(({ id, name }) => [id, name]));
  const sidesByWall = new Map();
  for (const room of floor.rooms)
    for (const face of room.faces) {
      if (!sidesByWall.has(face.wallId)) sidesByWall.set(face.wallId, []);
      sidesByWall.get(face.wallId).push({ id: face.id, room: room.id });
    }
  return floor.walls.flatMap((wall) => {
    const sides = sidesByWall.get(wall.id) ?? [];
    const rooms = [...new Set(sides.map(({ room }) => room))];
    if (rooms.length < 2) return [];
    if (face && !sides.some(({ id }) => id === face.id)) return [];
    if (room && !rooms.includes(room.id)) return [];
    return [
      {
        name: view.walls.find(({ id }) => id === sides[0].id)?.name ?? '',
        thickness: wall.properties?.wall_thickness ?? null,
        rooms: rooms.map((id) => ({ id, name: names.get(id) ?? '' })),
        sides,
      },
    ];
  });
}
