import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanWindowSwing,
  createBuildingPlanPresentation,
  createBuildingPlanRecordSession,
  createFormEngine,
  expandBuildingPlanSchema,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  applied,
  choice,
  picked,
  withSharedWindow,
} from './helpers/building-plan-window-swing-fixture.js';

// Windows (aligned 2026-12-17): as door swing, "Hinge side" (Left, Right) and "Opens" (Into this
// room, Away from this room) seen standing in the row's room, facing the wall, stored once in
// side +1's terms and swapped for the room on side -1; plus "Type" (Single casement, Double
// casement), the same from either side. A double casement hinges at both jambs: its Hinge side
// is hidden and not required, its value kept. A new window: Single casement, Right, Into the room
// it was made from. The fixture's window sits on W3.1 (the Bedroom on side +1, Room 2 on -1).

const FIELDS = ['window_type', 'window_hinge_side', 'window_swing'];

function setup() {
  const f = createBuildingPlanExample();
  const { record } = withSharedWindow(f);
  const session = createBuildingPlanRecordSession({ meta: f.meta, record });
  const nodes = f.meta.repeatablesByNodeKey;
  const key = (node) => nodes[node].preferredKey;
  const name = (node, field) => nodes[node].fieldsByOriginalDataName[field].dataName;
  const floorOf = (current) => current.repeatable[key('floors')][0];
  /** Each room's copy of the shared window: what its row reads, and the path its entry opens. */
  const copies = (current = session.getRecord()) => {
    const floor = floorOf(current);
    return floor.repeatable[key('rooms')].map((room) => {
      const face = room.repeatable[key('walls')].find(
        (row) => (row.repeatable?.[key('face_windows')] || []).length
      );
      const window = face.repeatable[key('face_windows')][0];
      return {
        window,
        reads: FIELDS.map((field) => picked(window.values[name('face_windows', field)])),
        path: [
          { key: key('floors'), id: floor.id },
          { key: key('rooms'), id: room.id },
          { key: key('walls'), id: face.id },
          { key: key('face_windows'), id: window.id },
        ],
      };
    });
  };
  const stored = (current = session.getRecord()) => {
    const row = floorOf(current)
      .repeatable[key('physical_walls')].flatMap((wall) => wall.repeatable[key('windows')] || [])
      .at(0);
    return FIELDS.map((field) => picked(row.values[name('windows', field)]));
  };
  /** Types `values` (original data names) into a room's copy, as its entry's Save does. */
  const type = (roomIndex, values) => {
    const { window, path } = copies()[roomIndex];
    const edited = structuredClone(window);
    for (const [field, value] of Object.entries(values))
      edited.values[name('face_windows', field)] = value;
    const scopeId = session.beginScope({ id: `window-${roomIndex}-${Math.random()}` }).scopeId;
    return session.applyRow({ path, editedRow: edited, initialRow: window, scopeId });
  };
  return { f, copies, stored, type, nodes };
}

test('a window has Type, Hinge side and Opens after its sill height, its rooms’ copies too', () => {
  const { nodes } = setup();
  for (const node of ['windows', 'face_windows']) {
    const names = nodes[node].fields.map((entry) => entry.originalDataName);
    const sill = names.indexOf('window_sill_height');
    assert.deepEqual(names.slice(sill + 1, sill + 4), FIELDS, node);
    const fields = nodes[node].fieldsByOriginalDataName;
    const options = (field) =>
      fields[field].field.choices.map((entry) => [entry.value, entry.label]);
    assert.equal(fields.window_type.field.type, 'SingleChoiceField');
    assert.equal(fields.window_type.field.label, 'Type');
    assert.deepEqual(options('window_type'), [
      ['single_casement', 'Single casement'],
      ['double_casement', 'Double casement'],
    ]);
    assert.equal(fields.window_hinge_side.field.label, 'Hinge side');
    assert.deepEqual(options('window_hinge_side'), [
      ['left', 'Left'],
      ['right', 'Right'],
    ]);
    assert.equal(fields.window_swing.field.label, 'Opens');
    assert.deepEqual(options('window_swing'), [
      ['inward', 'Into this room'],
      ['outward', 'Away from this room'],
    ]);
    for (const field of ['window_hinge_side', 'window_swing'])
      assert.equal(fields[field].field.description, 'Seen from this room, facing the wall.');
  }
});

test('the window fields speak the plan’s language', () => {
  const { f, nodes } = setup();
  const fields = nodes.face_windows.fieldsByOriginalDataName;
  const texts = (locale) => {
    const presentation = createBuildingPlanPresentation({ metadata: [f.meta], locale });
    return FIELDS.map((name) => {
      const field = presentation.field(fields[name].field);
      return [field.label, ...field.choices.map((entry) => entry.label)];
    });
  };
  assert.deepEqual(texts('fr'), [
    ['Type', 'Un vantail', 'Deux vantaux'],
    ['Côté des charnières', 'Gauche', 'Droite'],
    ['S’ouvre', 'Vers cette pièce', 'Hors de cette pièce'],
  ]);
  assert.deepEqual(texts('it')[0], ['Tipo', 'Un’anta', 'Due ante']);
  assert.deepEqual(texts('es')[0], ['Tipo', 'Una hoja', 'Dos hojas']);
});

test('Hinge side shows and is required for a single casement only, its value kept', () => {
  const f = createBuildingPlanExample();
  const expanded = expandBuildingPlanSchema(f.schema);
  const meta = expanded.buildingPlanMeta[0];
  const find = (elements, key) => {
    for (const element of elements || []) {
      if (element.key === key) return element;
      const nested = find(element.elements, key);
      if (nested) return nested;
    }
    return null;
  };
  for (const node of ['windows', 'face_windows']) {
    const row = find(expanded.schema.form.elements, meta.repeatablesByNodeKey[node].key);
    assert.ok(row, node);
    const fields = meta.repeatablesByNodeKey[node].fieldsByOriginalDataName;
    const engine = createFormEngine({
      schema: { form: { name: 'Window', elements: row.elements } },
    });
    const hinge = fields.window_hinge_side.dataName;
    const set = (field, value) => {
      engine.setValue(fields[field].dataName, value);
      engine.eval();
      return engine.getState();
    };
    set('window_hinge_side', choice('left'));
    let state = set('window_type', choice('single_casement'));
    assert.equal(state.visible[hinge], true, node);
    assert.equal(state.required[hinge], true, node);
    state = set('window_type', choice('double_casement'));
    assert.equal(state.visible[hinge], false, node);
    assert.equal(state.required[hinge], false, node);
    assert.equal(state.required[fields.window_swing.dataName], true, node);
    state = set('window_type', choice('single_casement'));
    assert.equal(picked(state.values[hinge]), 'left', `${node}: kept while hidden`);
  }
});

test('a new window is a single casement opening into the room it was made from, hinged on its right; the other room sees it swapped', () => {
  const t = setup();
  // Made without a room: as seen from side +1, the Bedroom.
  assert.deepEqual(t.stored(), ['single_casement', 'right', 'inward']);
  assert.deepEqual(
    t.copies().map((copy) => copy.reads),
    [
      ['single_casement', 'right', 'inward'],
      ['single_casement', 'left', 'outward'],
    ]
  );
});

test("a value typed in Room 2's copy is Room 2's view, stored in the wall's terms; the type as typed", () => {
  const t = setup();
  applied(
    t.type(1, {
      window_type: choice('double_casement'),
      window_hinge_side: choice('right'),
      window_swing: choice('inward'),
    })
  );
  assert.deepEqual(t.stored(), ['double_casement', 'left', 'outward']);
  assert.deepEqual(
    t.copies().map((copy) => copy.reads),
    [
      ['double_casement', 'left', 'outward'],
      ['double_casement', 'right', 'inward'],
    ]
  );
  applied(t.type(0, { window_swing: choice('inward') }));
  assert.deepEqual(t.stored(), ['double_casement', 'left', 'inward']);
});

test('create_opening fills a window as seen from the side it was made from, keeps given values', () => {
  const f = createBuildingPlanExample();
  const { session, wall, window: first } = withSharedWindow(f);
  session.apply({ type: 'remove_opening', floorId: f.floorId, wallId: wall.id, openingId: first });
  const make = (extra) =>
    session.apply({
      type: 'create_opening',
      floorId: f.floorId,
      wallId: wall.id,
      kind: 'window',
      offset: 0.4,
      width: 1.2,
      height: 1.2,
      sillHeight: 0.9,
      ...extra,
    });
  const read = (result) => {
    const element = session
      .getSnapshot()
      .floors[0].walls.find((entry) => entry.id === wall.id)
      .windows.find((entry) => entry.id === result.created.id);
    return FIELDS.map((field) => picked(element.values[field]));
  };
  const fromSide = make({ side: -1 });
  applied(fromSide);
  assert.deepEqual(read(fromSide), ['single_casement', 'left', 'outward']);
  session.apply({
    type: 'remove_opening',
    floorId: f.floorId,
    wallId: wall.id,
    openingId: fromSide.created.id,
  });
  const given = make({ side: -1, values: { window_type: choice('double_casement') } });
  applied(given);
  assert.deepEqual(read(given), ['double_casement', 'left', 'outward']);
});

test("the canvas's Window tool: the new window opens into the room it was drawn in", async () => {
  const f = createBuildingPlanExample();
  const fixture = withSharedWindow(f);
  fixture.session.apply({
    type: 'remove_opening',
    floorId: f.floorId,
    wallId: fixture.wall.id,
    openingId: fixture.window,
  });
  let record = fixture.write();
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  });
  const drawn = async (side) => {
    const face = controller
      .getSnapshot()
      .walls.find(
        (entry) => entry.physicalWallId === fixture.wall.id && entry.bindings[0].side === side
      );
    const created = await controller.createWindow(face.id, {
      segmentIndex: 0,
      startRatio: 0.6,
      width: 0.7,
    });
    assert.ok(created, `window from side ${side}`);
    const window = controller.session
      .getSnapshot()
      .floors[0].walls.find((wall) => wall.id === fixture.wall.id)
      .windows.find((entry) => entry.id === created.subjectId);
    return FIELDS.map((field) => picked(window.values[field]));
  };
  assert.deepEqual(await drawn(1), ['single_casement', 'right', 'inward']);
  assert.deepEqual(await drawn(-1), ['single_casement', 'left', 'outward']);
});

test("the window's swing in wall terms: the type, the hinge at the segment's start or end (none on a double), the side", () => {
  const window = (values) => ({
    type: 'window',
    values: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, choice(value)])),
  });
  assert.deepEqual(
    buildingPlanWindowSwing(window({ window_hinge_side: 'right', window_swing: 'inward' })),
    { type: 'single_casement', hinge: 'end', side: 1 }
  );
  assert.deepEqual(
    buildingPlanWindowSwing(
      window({ window_type: 'single_casement', window_hinge_side: 'left', window_swing: 'outward' })
    ),
    { type: 'single_casement', hinge: 'start', side: -1 }
  );
  assert.deepEqual(
    buildingPlanWindowSwing(
      window({ window_type: 'double_casement', window_hinge_side: 'left', window_swing: 'inward' })
    ),
    { type: 'double_casement', hinge: null, side: 1 }
  );
  // Without values: a single casement hinged on the right, opening into side +1's room.
  assert.deepEqual(buildingPlanWindowSwing(window({})), {
    type: 'single_casement',
    hinge: 'end',
    side: 1,
  });
});
