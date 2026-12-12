/**
 * The plan's id and wall reference fields (step 6, 2, unit 4; decided 2026-12-10, role
 * 2026-12-12): every element saves its own id in a plain field, so a reader of the submitted
 * record can match rows without the model; doors, windows and wall beams save the wall they are
 * on, a room's wall row its physical wall, by id and by label (as the wall's list shows it). Core
 * writes them from the model each time it writes the record and never reads them back: role
 * `reference`, hidden, read-only, saved (`building-plan/record-references.js` writes them).
 */

/** The fields each node gets: its id, then its wall. */
export const BUILDING_PLAN_REFERENCE_FIELDS = Object.freeze({
  floors: ['floor_id'],
  rooms: ['room_id'],
  physical_walls: ['wall_id'],
  walls: ['wall_face_wall_id', 'wall_face_wall_label'],
  doors: ['door_id', 'door_wall_id', 'door_wall_label'],
  windows: ['window_id', 'window_wall_id', 'window_wall_label'],
  wall_beams: ['wall_beam_id', 'wall_beam_wall_id', 'wall_beam_wall_label'],
  columns: ['column_id'],
  beams: ['beam_id'],
  objects: ['object_id'],
});

const LABELS = { id: 'Id', wall_id: 'Wall id', wall_label: 'Wall label' };

function referenceField(dataName) {
  const kind = /_wall_label$/.test(dataName)
    ? 'wall_label'
    : /_wall_id$/.test(dataName)
      ? 'wall_id'
      : 'id';
  return {
    type: 'TextField',
    key: `bp_${dataName}`,
    data_name: dataName,
    label: LABELS[kind],
    display: 'default',
    description: null,
    description_mode: null,
    required: false,
    required_conditions: null,
    visible: false,
    visible_conditions: null,
    read_only: true,
    read_only_conditions: null,
    default_value: null,
    pattern: null,
    pattern_description: null,
    supporting_image: false,
    supporting_image_path: null,
    supporting_image_display: null,
  };
}

/**
 * Add the reference fields to a compiled blueprint's nodes, after the element's own fields (so the
 * entry's fields and list titles are as before).
 * @param {{ nodes: Record<string, { mandatory_elements: object[], fieldRoles: object }> }} blueprint
 */
export function addBuildingPlanReferenceFields(blueprint) {
  for (const [name, fields] of Object.entries(BUILDING_PLAN_REFERENCE_FIELDS)) {
    const node = blueprint.nodes[name];
    for (const dataName of fields) {
      node.mandatory_elements.push(referenceField(dataName));
      node.fieldRoles[dataName] = { role: 'reference', system: true };
    }
  }
}
