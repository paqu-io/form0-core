/**
 * The plan's position fields (step 6, 2, unit 5; decided 2026-12-10, 2026-12-12): a saved record
 * gives each column's, room beam's and object's place in floor metres, in plain hidden fields core
 * reads the place back from (role `geometry`), and each wall's axis ends, copied from
 * `wall_geometry` each time the record is written and never read back (role `reference`).
 */

/** The elements' places, in the blueprint: role `geometry`. */
export const BUILDING_PLAN_POSITION_FIELDS = Object.freeze({
  columns: ['column_center_x', 'column_center_y'],
  beams: ['beam_start_x', 'beam_start_y', 'beam_end_x', 'beam_end_y'],
  objects: ['object_x', 'object_y'],
});

/** A physical wall's axis ends, added after its own fields: role `reference`. */
export const BUILDING_PLAN_WALL_AXIS_FIELDS = Object.freeze([
  'wall_start_x',
  'wall_start_y',
  'wall_end_x',
  'wall_end_y',
]);

const POSITION_NAMES = new Set(Object.values(BUILDING_PLAN_POSITION_FIELDS).flat());

/** Whether a blueprint field is an element's place. */
export const isBuildingPlanPositionField = (dataName) => POSITION_NAMES.has(dataName);

const LABELS = { center: 'Center', start: 'Start', end: 'End' };

/** "Center X", "Start Y", "X": the field's point and axis. */
function label(dataName) {
  const [, point, axis] = dataName.match(/_(?:(center|start|end)_)?(x|y)$/);
  return [LABELS[point], axis.toUpperCase()].filter(Boolean).join(' ');
}

/**
 * A hidden, read-only NumericField in floor metres.
 * @param {string} dataName
 */
export function buildingPlanPositionField(dataName) {
  return {
    type: 'NumericField',
    key: `bp_${dataName}`,
    data_name: dataName,
    label: label(dataName),
    display: 'default',
    description: 'In floor metres.',
    description_mode: 'subtext',
    required: false,
    required_conditions: null,
    visible: false,
    visible_conditions: null,
    read_only: true,
    read_only_conditions: null,
    default_value: null,
    min: null,
    max: null,
    format: 'float',
    supporting_image: false,
    supporting_image_path: null,
    supporting_image_display: null,
  };
}

/**
 * Add the wall's axis fields to a compiled blueprint's physical walls, after their own fields.
 * @param {{ nodes: Record<string, { mandatory_elements: object[], fieldRoles: object }> }} blueprint
 */
export function addBuildingPlanWallAxisFields(blueprint) {
  const node = blueprint.nodes.physical_walls;
  for (const dataName of BUILDING_PLAN_WALL_AXIS_FIELDS) {
    node.mandatory_elements.push(buildingPlanPositionField(dataName));
    node.fieldRoles[dataName] = { role: 'reference', system: true };
  }
}
