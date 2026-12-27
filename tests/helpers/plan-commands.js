import {
  createBuildingPlanCommands,
  createBuildingPlanEditor,
  expandBuildingPlanSchema,
} from '../../src/index.js';

// A building plan drawn by commands, from nothing, on the editor a form's host uses.

const section = {
  type: 'BuildingPlanSection',
  key: 'plan',
  data_name: 'plan',
  label: 'Building plan',
  description: null,
  description_mode: null,
  visible: true,
  visible_conditions: null,
  read_only: false,
  read_only_conditions: null,
};

export const FLOOR_ANSWERS = Object.freeze({
  floor_name: 'ground_floor',
  floor_elevation: 0,
  floor_structural_clear_height: 3,
  floor_interior_wall_thickness: 0.2,
  floor_exterior_wall_thickness: 0.2,
});

/** `overrides`: what the form's author adds to the plan's elements (`node_overrides`). */
export function planSchema(overrides = {}) {
  const elements = [{ ...section, node_overrides: overrides }];
  return expandBuildingPlanSchema({ form: { name: 'Plan', elements } });
}
export const planMeta = (overrides) => planSchema(overrides).buildingPlanMeta[0];

/** `run(command)`, with the editor under it; `inspect(what)` gives what is read. */
export function planByCommands({ record, readOnly, overrides, ...options } = {}) {
  const meta = planMeta(overrides);
  const editor = createBuildingPlanEditor({
    record: record || { values: {}, repeatable: {} },
    meta,
    readOnly,
  });
  const commands = createBuildingPlanCommands({ editor, ...options });
  const { run } = commands;
  return {
    meta,
    editor,
    commands,
    run,
    plan: async (floor) => (await run({ command: 'inspect', what: 'plan', floor })).plan,
    element: async (id) => (await run({ command: 'inspect', element: id })).element,
  };
}

/** Two rooms 0.2 m apart, A on the left (5 × 3 m) and B on the right (4 × 3 m), one wall shared. */
export async function twoRooms(options) {
  const drawn = planByCommands(options);
  const { run } = drawn;
  const floor = (await run({ command: 'add_floor', values: FLOOR_ANSWERS })).id;
  const add = async (x, width) =>
    (await run({ command: 'add_room', rectangle: { x, y: 0, width, height: 3 } })).id;
  const A = await add(0, 5);
  const B = await add(5.2, 4);
  const { walls } = await drawn.plan();
  const shared = (room, other) =>
    walls.find((wall) => wall.room === room && wall.sharedWith.includes(other)).id;
  return { ...drawn, floor, A, B, wallOfA: shared(A, B), wallOfB: shared(B, A) };
}
