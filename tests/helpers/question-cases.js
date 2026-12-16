import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../../examples/building-plan/create-example.js';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  readBuildingPlanRecord,
} from '../../src/index.js';
import { groupSharedValueChoices } from '../../src/building-plan/shared-value-choices.js';
import { sharedValueQuestion } from '../../src/building-plan/shared-value-question.js';
import { reviewQuestion } from '../../src/building-plan/review-question.js';
import { openingCutQuestion } from '../../src/building-plan/opening-cut-question.js';
import { derivedSession, room } from './derived-session.js';
import { applied, example } from './building-plan-bands.js';

// One case of each plan question (G33), asked in a language and units: `options` is
// `{ locale, measurementSystem }`, given to the session that asks or to the builder.

export const meta = expandBuildingPlanSchema({
  form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
}).buildingPlanMeta[0];

/** A question's buttons as [id, label]. */
export const buttons = (question) => question.buttons.map(({ id, label }) => [id, label]);

const pending = (result) => {
  assert.equal(result.status, 'pending', JSON.stringify(result.issues));
  return result.uiOperations[0].params;
};

/**
 * Walls removed (queue item 1): room A narrowed 2 m from the right leaves its exterior W3, which
 * has a plaster thickness of 15 mm on A's side.
 */
export function removedWallCase(options) {
  const f = derivedSession(options);
  f.apply({ type: 'create_room', rectangle: { x: 0, y: 3.2, width: 3, height: 3 } });
  const w3 = f.floor().walls.find((entry) => entry.autoLabel === 'W3');
  const faces = () => room(f.floor(), f.roomA).faces;
  f.apply({
    type: 'set_property',
    faceId: faces().find((face) => face.wallId === w3.id).id,
    property: 'wall_plaster_thickness',
    value: 0.015,
  });
  const right = faces().find((face) => {
    const { start, end } = f.floor().walls.find((entry) => entry.id === face.wallId).segments[0];
    return Math.abs(start.x - end.x) < 1e-9 && start.x > 4;
  });
  return pending(
    f.session.apply({ floorId: f.floorId, type: 'resize_face', faceId: right.id, distance: -2 })
  );
}

/** Choose one value (2026-11-16): two Bedrooms share W3 and give `values` for `property`. */
export function sharedValueCase(options, property, values) {
  const bedroom = { choice: [{ value: 'bedroom', label: 'Bedroom' }], other: [] };
  const snapshot = {
    floors: [
      {
        id: 'floor',
        values: {},
        rooms: [
          { id: 'a', values: { room_name: bedroom } },
          { id: 'b', values: { room_name: bedroom } },
        ],
        walls: [{ id: 'wall', values: {}, autoLabel: 'W3', sides: [] }],
      },
    ],
  };
  const conflict = {
    subject: { type: 'walls', id: 'wall' },
    property,
    candidates: values.map((value, index) => ({ id: 'ab'[index], value })),
  };
  const [choice] = groupSharedValueChoices([conflict], snapshot);
  return sharedValueQuestion(choice, snapshot, meta.properties, options);
}

const plan = (walls) => ({ floors: [{ id: 'floor', walls }] });

/**
 * Review wall changes (G32): North's height from 3 m to the new default 2.7 m (`height`), or
 * W8.1 (part of W8) made interior, 500 mm to the interior default 200 mm (`exposure`).
 */
export function reviewCase(options, which) {
  const north = {
    id: 'w5',
    autoLabel: 'W5',
    exposure: 'exterior',
    values: { wall_label: 'North' },
  };
  const change =
    which === 'height'
      ? { wallId: 'w5', fromWallId: 'w5', property: 'wall_height', before: 3, after: 2.7 }
      : {
          wallId: 'w8-1',
          fromWallId: 'w8',
          property: 'wall_thickness',
          before: 0.5,
          after: 0.2,
          exposureChanged: true,
        };
  return reviewQuestion({
    inherited: [{ floorId: 'floor', exposureChanged: false, ...change }],
    transfers: [],
    current: plan([{ id: 'w8', autoLabel: 'W8', exposure: 'exterior' }, north]),
    candidate: plan([{ id: 'w8-1', autoLabel: 'W8.1', exposure: 'interior' }, north]),
    specifications: meta.properties,
    reseats: true,
    ...options,
  });
}

/** Bands with values of their own (4c): W1's lintel band sets its underside, then W1 says No. */
export function bandRemovalCase(options) {
  const t = example(undefined, options);
  applied(t.answer('lintel'));
  applied(t.edit('W1', 'lintel', { underside: 2.6 }));
  const [bedroom] = t.floor().rooms;
  const face = bedroom.faces.find((entry) => entry.wallId === t.wall('W1').id);
  return pending(
    t.apply({
      type: 'set_property',
      property: 'wall_lintel_band',
      value: { choice: [{ value: 'no', label: 'No' }], other: [] },
      nodeKey: 'walls',
      scope: 'physical_wall',
      wallId: t.wall('W1').id,
      faceId: face.id,
      activeRoomId: bedroom.id,
    })
  );
}

/** Openings in the way (4b): the floor's lintel band lowered from 2.1 m into the Shared door. */
export function bandClashCase(options) {
  const t = example(undefined, options);
  applied(t.answer('lintel'));
  applied(t.floorValues({ floor_lintel_band_underside: 2.1, floor_lintel_band_depth: 0.25 }));
  return pending(t.floorValues({ floor_lintel_band_underside: 1.9 }));
}

/** The door cut (G34): a door on W7, past W7's new end once the Bedroom is narrowed 3.5 m. */
export function openingCutCase(options) {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: readBuildingPlanRecord({ meta: f.meta, record: f.record }),
    properties: f.meta.properties,
    ...options,
  });
  const floor = () => session.getSnapshot().floors[0];
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  applied(
    session.apply({
      type: 'create_opening',
      floorId: f.floorId,
      wallId: wall('W7').id,
      kind: 'door',
      offset: 1.5,
      width: 0.9,
      height: 2,
    })
  );
  const operation = {
    type: 'resize_face',
    floorId: f.floorId,
    faceId: floor().rooms[1].faces.find((face) => face.wallId === wall('W6').id).id,
    distance: -3.5,
  };
  const current = session.getSnapshot();
  const cut = session
    .preview(operation)
    .issues.find((issue) => issue.code === 'opening_cut_requires_confirmation');
  const removing = session.preview({ ...operation, removeOpeningIds: cut.openingIds });
  return openingCutQuestion({ cut, current, candidate: removing.snapshot, ...options });
}
