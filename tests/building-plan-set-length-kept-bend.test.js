import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, moveCorner } from './helpers/example-rounds.js';
import { buildingPlanRoomSides } from '../src/building-plan/room-sides.js';

// A slanted wall's rise or angle typed with its bend kept (D11, G37). The bend, where the shared wall
// ends, slides a few millimetres along that wall as the slant turns, so a value aimed from its old
// place was missed by 0.6 to 11 mm and refused ("This length can't be reached by moving this end").

/** c1, the Bedroom's bottom-left corner moved by `first`: W3 slants from the bend to that corner. */
function slantedW3(first) {
  const p = plan('c1');
  assert.equal(moveCorner(p, 0, { x: 0, y: 3 }, [0, first]).status, 'applied');
  const room = () => p.floor().rooms[0];
  const labels = (side) =>
    side.pieces.map(({ faceId }) => {
      const face = room().faces.find(({ id }) => id === faceId);
      return p.floor().walls.find(({ id }) => id === face?.wallId)?.autoLabel;
    });
  const side = () =>
    buildingPlanRoomSides(p.floor(), room(), 1).find((entry) => labels(entry).includes('W3'));
  const outlines = () => p.floor().rooms.map(({ vertices }) => vertices.map(({ x, y }) => [x, y]));
  const type = (value) => {
    const { stations } = side();
    const [from, to] = [stations[0], stations.at(-1)].map(({ refs }) =>
      refs.find(({ kind }) => kind === 'corner')
    );
    const command = { type: 'set_length', floorId: p.floorId, roomId: room().id, from, to };
    return p.session.apply({ ...command, keep: 'from', ...value });
  };
  return { ...p, side, outlines, type };
}

const missOf = ({ start, end }, { rise, angle }) => {
  const [dx, dy] = [Math.abs(end.x - start.x), Math.abs(end.y - start.y)];
  if (rise !== undefined) return dy - rise;
  const turn = (angle * Math.PI) / 180;
  return dx * Math.sin(turn) - dy * Math.cos(turn);
};

test('a rise or an angle is reached from where the kept bend goes, in one edit', () => {
  for (const first of [0.3, -0.3])
    for (const value of [{ rise: 0 }, { rise: 0.15 }, { rise: 0.6 }, { angle: 2 }, { angle: 20 }]) {
      const told = `${first} ${JSON.stringify(value)}`;
      const p = slantedW3(first);
      const before = p.outlines();
      const result = p.type(value);
      assert.equal(result.status, 'applied', `${told} ${JSON.stringify(result.issues)}`);
      assert.deepEqual(p.session.validate(), [], told);
      const miss = missOf(p.side(), value);
      assert.ok(Math.abs(miss) <= 0.0005, `${told}: ${(miss * 1000).toFixed(3)} mm off`);
      assert.equal(p.session.undo().status, 'undone', told);
      assert.deepEqual(p.outlines(), before, told);
    }
});

/** Room 2's top side, from its left corner to its right one, typed with the right one kept. */
function typedTop(p, value) {
  const room = p.floor().rooms[1];
  const [side] = buildingPlanRoomSides(p.floor(), room, 1);
  const [from, to] = [side.stations[0], side.stations.at(-1)].map(({ refs }) =>
    refs.find(({ kind }) => kind === 'corner')
  );
  const command = { type: 'set_length', floorId: p.floorId, roomId: room.id, from, to };
  return p.session.apply({ ...command, keep: 'to', ...value });
}

test('a side whose corner passes the bend is as long as typed, straight all along', () => {
  // Room 2's left corner goes further out past the Bedroom's bend. Its short side there, nearly square
  // to the Bedroom's step, was taken as facing it: 5.5 to 6 were refused, 5.1 to 5.3 left other steps.
  for (const run of [5.1, 5.3, 5.5, 5.8, 6, 7]) {
    const p = plan('square');
    assert.equal(moveCorner(p, 1, { x: 8, y: 3.2 }, [0, 0.3]).status, 'applied');
    assert.equal(moveCorner(p, 0, { x: 0, y: 3 }, [0, -0.3]).status, 'applied');
    assert.equal(typedTop(p, { run }).status, 'applied', `${run}`);
    const top = p.floor().rooms[1].vertices.filter(({ y }) => y < 4);
    for (const { x, y } of top)
      assert.ok(Math.abs(y - (3.5 - ((8 - x) * 0.3) / run)) < 2e-4, `${run}: ${x}, ${y}`);
    // The Bedroom's corner on the shared wall stays in line with Room 2's old left side.
    assert.ok(p.floor().rooms[0].vertices.filter(({ x }) => Math.abs(x - 3) < 1e-4).length === 2);
  }
});

test('a value that still cannot be reached is refused as before, and changes nothing', () => {
  const p = plan('c2');
  const before = structuredClone(p.floor().rooms.map(({ vertices }) => vertices));
  const result = typedTop(p, { length: 5.6 });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'length_not_reached');
  assert.deepEqual(
    p.floor().rooms.map(({ vertices }) => vertices),
    before
  );
});
