import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  BuildingPlanCanvasController,
  createBuildingPlanSession,
  readBuildingPlanRecord,
} from '../src/index.js';
import { openingCutQuestion } from '../src/building-plan/opening-cut-question.js';
import { buildingPlanFootprints } from '../src/building-plan/footprints.js';
import { originalFaces } from './helpers/building-plan-v2.js';

// G34 (decided 2026-12-15): the door cut becomes a core question like the others. Web and the
// CLI asked with the browser's confirm box ("Keep this position and remove the opening(s)?"),
// mobile with an alert in its own words. Core words it from what the canvas shows while asking,
// the edit done: the door is gone because its wall ends before it, no longer holds all of it, or
// is gone itself. The buttons name each result.

function setup() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: readBuildingPlanRecord({ meta: f.meta, record: f.record }),
    properties: f.meta.properties,
  });
  const floor = () => session.getSnapshot().floors[0];
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  const door = (label, offset) => {
    const result = session.apply({
      type: 'create_opening',
      floorId: f.floorId,
      wallId: wall(label).id,
      kind: 'door',
      offset,
      width: 0.9,
      height: 2,
    });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return wall(label).doors.at(-1);
  };
  // The Bedroom narrowed 3.5 m from its right (the hand test's drag): W7 ends at x 4.5, W5 goes.
  const narrow = () => ({
    type: 'resize_face',
    floorId: f.floorId,
    faceId: floor().rooms[1].faces.find((face) => face.wallId === wall('W6').id).id,
    distance: -3.5,
  });
  // The Bedroom's left wall W8 dragged onto the Shared door, on W3.1 from x 3.6 to 4.5.
  const ontoSharedDoor = () => ({
    type: 'resize_face',
    floorId: f.floorId,
    faceId: originalFaces(floor().rooms[1])[3].id,
    distance: -1.1,
  });
  /** The question for `operation`, with the plans before and after it. */
  const ask = (operation) => {
    const current = session.getSnapshot();
    const cut = session
      .preview(operation)
      .issues.find((issue) => issue.code === 'opening_cut_requires_confirmation');
    assert.ok(cut, 'the edit cuts an opening');
    const removing = session.preview({ ...operation, removeOpeningIds: cut.openingIds });
    assert.equal(removing.status, 'ready', JSON.stringify(removing.issues));
    return {
      question: openingCutQuestion({ cut, current, candidate: removing.snapshot }),
      current,
      candidate: removing.snapshot,
    };
  };
  return { ...f, session, floor, wall, door, narrow, ontoSharedDoor, ask };
}

const buttons = (question) => question.buttons.map(({ id, label }) => [id, label]);
const keep = ['cancel', 'Keep the previous layout'];
const named = (question) =>
  question.focus.marks.map(({ kind, id, label, state }) => [kind, id, label, state]);

test('a door past its wall’s new end: the wall ends before it (the mockup’s wording)', () => {
  const s = setup();
  const door = s.door('W7', 1.5);
  const w7 = s.wall('W7');
  const { question, current } = s.ask(s.narrow());
  assert.equal(question.title, 'Door 1 no longer in the plan');
  assert.equal(
    question.message,
    'After this edit, W7 ends before Door 1, so Door 1 is no longer part of the plan.'
  );
  assert.deepEqual(buttons(question), [['remove-openings', 'Door 1 removed'], keep]);
  assert.deepEqual(named(question), [
    ['door', door.id, 'Door 1', 'removed'],
    ['wall', w7.id, 'W7', 'kept'],
  ]);
  assert.deepEqual(question.focus.marks[0].polygons, [
    buildingPlanFootprints(current.floors[0], 1).physicalOpenings.find((o) => o.id === door.id)
      .polygon,
  ]);
});

test('a door across its wall’s new end: it no longer fits on its wall', () => {
  const s = setup();
  const shared = s.wall('W3.1');
  const door = shared.doors[0];
  const { question } = s.ask(s.ontoSharedDoor());
  assert.equal(question.title, 'Shared door no longer in the plan');
  assert.equal(
    question.message,
    'After this edit, Shared door no longer fits on W3.1, so Shared door is no longer part of the plan.'
  );
  assert.deepEqual(buttons(question), [['remove-openings', 'Shared door removed'], keep]);
  assert.deepEqual(named(question), [
    ['door', door.id, 'Shared door', 'removed'],
    ['wall', shared.id, 'W3.1', 'kept'],
  ]);
});

test('a door on a wall the edit removes: it goes with the wall', () => {
  const s = setup();
  const door = s.door('W5', 1.5);
  const w5 = s.wall('W5');
  const { question } = s.ask(s.narrow());
  assert.equal(question.title, 'Door 1 no longer in the plan');
  assert.equal(
    question.message,
    'After this edit, W5 is no longer part of the plan, and Door 1 with it.'
  );
  assert.deepEqual(buttons(question), [['remove-openings', 'Door 1 removed'], keep]);
  assert.deepEqual(named(question), [
    ['door', door.id, 'Door 1', 'removed'],
    ['wall', w5.id, 'W5', 'removed'],
  ]);
});

test('several openings: one question, a clause per wall, the buttons naming them all', () => {
  const s = setup();
  const first = s.door('W7', 1.5);
  const second = s.door('W5', 1.5);
  const { question } = s.ask(s.narrow());
  assert.equal(question.title, 'Openings no longer in the plan');
  assert.equal(
    question.message,
    'After this edit, W7 ends before Door 1 and W5 is no longer part of the plan, so Door 1 and Door 2 are no longer part of the plan.'
  );
  assert.deepEqual(buttons(question), [['remove-openings', 'Door 1 and Door 2 removed'], keep]);
  assert.deepEqual(
    named(question).map(([kind, id, label, state]) => [kind, label, state, id]),
    [
      ['door', 'Door 1', 'removed', first.id],
      ['door', 'Door 2', 'removed', second.id],
      ['wall', 'W7', 'kept', s.wall('W7').id],
      ['wall', 'W5', 'removed', s.wall('W5').id],
    ]
  );
});

/** A controller on the example's record, the door question answered by `reply`. */
function canvas(reply) {
  const f = createBuildingPlanExample();
  let record = structuredClone(f.record);
  const seen = { writes: 0, questions: [], views: [], issues: [] };
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      seen.writes++;
      record = next;
    },
    reportIssues: (issues) => seen.issues.push(issues),
    confirmOpeningRemoval: (question) => {
      seen.questions.push(question);
      seen.views.push(controller.getSnapshot());
      seen.issuesWhenAsked = seen.issues.at(-1);
      return reply;
    },
  });
  const face = originalFaces(f.snapshot.floors[0].rooms[1])[3].id;
  const moved = () =>
    controller.updateWall(
      face,
      controller
        .getSnapshot()
        .walls.find((wall) => wall.id === face)
        .points.map((point) => ({ ...point, x: 80 }))
    );
  const doors = () =>
    readBuildingPlanRecord({ meta: f.meta, record }).floors[0].walls.flatMap((w) => w.doors);
  return { controller, seen, moved, doors };
}

test('the canvas asks the door question showing the edit done and the marks, in its own units', async () => {
  const c = canvas(true);
  await c.moved();
  assert.equal(c.seen.questions.length, 1);
  const [question] = c.seen.questions;
  assert.equal(question.title, 'Shared door no longer in the plan');
  const [view] = c.seen.views;
  // Asked, the cut is no refusal: what a drag's preview reported of it is cleared (hand test
  // 2026-12-16: web showed it in the status line, under the card).
  assert.deepEqual(c.seen.issuesWhenAsked, []);
  // The edit done: no door in the view; the marks as the canvas draws (20 px a metre).
  assert.deepEqual(view.doors, []);
  assert.deepEqual(
    view.question.marks.map(({ kind, label, state }) => [kind, label, state]),
    [
      ['door', 'Shared door', 'removed'],
      ['wall', 'W3.1', 'kept'],
    ]
  );
  const [doorMark] = question.focus.marks;
  assert.deepEqual(
    view.question.marks[0].polygons,
    doorMark.polygons.map((polygon) => polygon.map(({ x, y }) => ({ x: x * 20, y: y * 20 })))
  );
  assert.equal(c.seen.writes, 1);
  assert.deepEqual(c.doors(), []);
  // Answered: the marks go.
  assert.equal(c.controller.getSnapshot().question, null);
  c.controller.dispose();
});

test('Keep the previous layout: nothing written, no refusal shown, the marks gone', async () => {
  const c = canvas(false);
  await c.moved();
  assert.equal(c.seen.writes, 0);
  assert.equal(c.doors().length, 1);
  assert.deepEqual(
    c.seen.issues.filter((issues) => issues.length),
    [],
    'a kept layout is no refusal'
  );
  assert.equal(c.controller.getSnapshot().question, null);
  c.controller.dispose();
});

test("a host shows a session question's marks on the canvas showing its floor, and clears them", () => {
  const c = canvas(false);
  const wall = c.controller.getSnapshot().walls[0];
  const floorId = c.controller.floorId;
  const square = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 0.2 },
  ];
  c.controller.showQuestion({
    marks: [
      {
        kind: 'wall',
        id: wall.id,
        floorId,
        label: 'W1',
        state: 'kept',
        polygons: [square],
        tag: { at: { x: 0.5, y: 0 }, normal: { x: 0, y: -1 } },
      },
      {
        kind: 'wall',
        id: 'other',
        floorId: 'another floor',
        label: 'W9',
        state: 'kept',
        polygons: [square],
        tag: { at: { x: 0, y: 0 }, normal: { x: 0, y: 1 } },
      },
    ],
  });
  const { question } = c.controller.getSnapshot();
  assert.deepEqual(
    question.marks.map((mark) => mark.label),
    ['W1']
  );
  assert.deepEqual(question.marks[0].polygons, [
    [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 4 },
    ],
  ]);
  assert.deepEqual(question.marks[0].tag, { at: { x: 10, y: 0 }, normal: { x: 0, y: -1 } });
  c.controller.clearQuestion();
  assert.equal(c.controller.getSnapshot().question, null);
  c.controller.dispose();
});
