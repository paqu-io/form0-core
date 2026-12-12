import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanFittedLabel,
  buildingPlanLabelPlacement,
  buildingPlanShortLabel,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { buildingPlanFrontView } from '../src/building-plan/front-view.js';
import { applied, example } from './helpers/building-plan-bands.js';

// 3b (decided 2026-12-11): the canvases show short names, the same in every language: English
// initials and the number of an element's automatic name (Door 3 and Porta 3 are D3; windows WN,
// columns C, beams B; walls as they are, W1 and W4.1); a label the person typed as typed; nothing
// for an emptied one. Floors and rooms show their full name, a room's cut with "…" when it
// doesn't fit inside the room even at the smallest size. Bands keep their words.

test('short names: automatic names in every language, codes, typed and emptied labels', () => {
  for (const [kind, label, short] of [
    ['door', 'Door 3', 'D3'],
    ['door', 'Porta 3', 'D3'],
    ['door', 'Porte 12', 'D12'],
    ['door', 'Puerta 1', 'D1'],
    ['window', 'Window 2', 'WN2'],
    ['window', 'Finestra 2', 'WN2'],
    ['window', 'Fenêtre 2', 'WN2'],
    ['window', 'Ventana 2', 'WN2'],
    ['column', 'C#4', 'C4'],
    ['beam', 'B#2', 'B2'],
    ['wall', 'W4.1', 'W4.1'],
    ['door', 'Shared door', 'Shared door'],
    ['door', 'Window 2', 'Window 2'],
    ['column', 'Pillar A', 'Pillar A'],
    ['door', '  ', ''],
    ['beam', null, ''],
  ])
    assert.equal(buildingPlanShortLabel(kind, label), short, `${kind} ${label}`);
});

function snapshot(t) {
  const record = writeBuildingPlanRecord({ meta: t.f.meta, plan: t.session.getSnapshot() });
  return new BuildingPlanCanvasController({
    meta: t.f.meta,
    readRecord: () => record,
    writeRecord: () => true,
  }).getSnapshot();
}

/** The example with a door and a window on W1, a column and a beam in the Bedroom, W1's bands. */
function furnished() {
  const t = example();
  applied(t.window('W1', 1.9, 0.9, 1.2, 'Finestra 2'));
  const wallId = t.wall('W1').id;
  applied(
    t.apply({ type: 'create_opening', kind: 'door', wallId, offset: 0.2, width: 0.8, height: 2 })
  );
  const roomId = t.floor().rooms[0].id;
  applied(
    t.apply({
      type: 'create_element',
      roomId,
      collection: 'columns',
      element: { position: { x: 1, y: 2 }, width: 0.3, height: 0.3 },
    })
  );
  applied(
    t.apply({
      type: 'create_element',
      roomId,
      collection: 'beams',
      element: { start: { x: 1, y: 1 }, end: { x: 4, y: 1 }, width: 0.25, height: 0.4 },
    })
  );
  applied(
    t.apply({
      type: 'create_opening',
      kind: 'beam',
      wallId,
      offset: 3,
      length: 1,
      depth: 0.25,
      underside: 2,
    })
  );
  applied(t.answer('ring'));
  // The second room by its automatic name, an Other answer (the example names both Bedroom).
  applied(
    t.apply({
      type: 'set_values',
      nodeKey: 'rooms',
      elementId: t.floor().rooms[1].id,
      values: { room_name: { choice: [], other: [{ label: 'Room 2' }] } },
    })
  );
  return t;
}

test('the canvas snapshot gives each element its short name, each room its full name', () => {
  const t = furnished();
  const view = snapshot(t);
  // A door or wall shared by two rooms is in each room's face: its name once.
  const names = (list) => [...new Set(list.map((entry) => entry.displayLabel))].sort();
  assert.deepEqual(names(view.doors), ['D1', 'Shared door']);
  assert.deepEqual(names(view.windows), ['WN2']);
  assert.deepEqual(names(view.columns), ['C1']);
  assert.deepEqual(names(view.beams), ['B1']);
  assert.deepEqual(names(view.rooms), ['Bedroom', 'Room 2']);
  assert.ok(names(view.wallBeams).includes('B2'));
  assert.ok(names(view.wallBeams).includes('Ring beam'));
  assert.ok(names(view.walls).includes('W1'));
});

test('an emptied room name shows nothing on the canvas', () => {
  const t = example();
  const room = t.floor().rooms[1];
  applied(
    t.apply({
      type: 'set_values',
      nodeKey: 'rooms',
      elementId: room.id,
      values: { room_name: { choice: [], other: [] } },
    })
  );
  assert.deepEqual(
    snapshot(t).rooms.map((entry) => entry.displayLabel),
    ['Bedroom', '']
  );
});

test('the front view names openings and beams by the same short names', () => {
  const t = furnished();
  const faceId = t.floor().rooms[0].faces.find((face) => face.wallId === t.wall('W1').id).id;
  const v = buildingPlanFrontView(t.floor(), faceId);
  assert.deepEqual(v.openings.map((opening) => opening.name).sort(), ['D1', 'WN2']);
  assert.deepEqual(v.beams.map((beam) => beam.name).sort(), ['B2', 'Ring beam']);
});

test("a room's full name; cut with … rather than shrunk below 0.7", () => {
  const square = (size) => [
    { x: 0, y: 0 },
    { x: size, y: 0 },
    { x: size, y: size },
    { x: 0, y: size },
  ];
  const badgeOf = (text) => ({ width: [...text].length * 10, height: 12 });
  const name = 'Living and dining room';
  const roomy = buildingPlanFittedLabel(square(400), name, badgeOf);
  assert.equal(roomy.text, name);
  assert.equal(roomy.scale, 1);
  // In full it would fit only smaller than 0.7 (the 3b hand test: it shrank and never cut).
  const whole = buildingPlanLabelPlacement(square(120), badgeOf(name));
  assert.ok(whole.fits && whole.scale < 0.7);
  const cut = buildingPlanFittedLabel(square(120), name, badgeOf);
  assert.ok(cut.text.endsWith('…') && name.startsWith(cut.text.slice(0, -1)), cut.text);
  assert.ok(cut.fits && cut.scale >= 0.7);
  // The longest start that does: one more letter doesn't fit at 0.7.
  const longer = buildingPlanLabelPlacement(
    square(120),
    badgeOf(`${name.slice(0, cut.text.length)}…`)
  );
  assert.ok(!(longer.fits && longer.scale >= 0.7));
});
