/**
 * The plan's measures (step 6, 2, unit 6; decided 2026-12-10, 2026-12-12): a room's area and
 * perimeter, a room's wall row its length along the room's side, shown read-only; a wall its axis
 * length, hidden. Core writes them from the model each time it writes the record and never reads
 * them back (role `reference`; `building-plan/record-measures.js` works them out). Values in
 * metres and square metres; the presentation shows them in m² or ft², m or ft.
 */

const FIELDS = Object.freeze({
  room_area: {
    label: 'Area (m²)',
    description: 'Inside the walls; columns not subtracted.',
    visible: true,
  },
  room_perimeter: {
    label: 'Perimeter (m)',
    description: 'Along the inside of the walls.',
    visible: true,
  },
  wall_face_length: {
    label: 'Length (m)',
    description: "Along this room's side.",
    visible: true,
  },
  wall_length: { label: 'Length (m)', description: 'Along its axis.', visible: false },
});

/** Where each node's measures go: after the field named (its other fields keep their order). */
const PLACES = Object.freeze({
  rooms: { after: 'room_structural_clear_height', fields: ['room_area', 'room_perimeter'] },
  walls: { after: 'wall_label', fields: ['wall_face_length'] },
  physical_walls: { after: 'wall_end_y', fields: ['wall_length'] },
});

/** @param {string} dataName */
function measureField(dataName) {
  const { label, description, visible } = FIELDS[dataName];
  return {
    type: 'NumericField',
    key: `bp_${dataName}`,
    data_name: dataName,
    label,
    display: 'default',
    description,
    description_mode: 'subtext',
    required: false,
    required_conditions: null,
    visible,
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
 * Add the measures to a compiled blueprint's rooms, rooms' wall rows and physical walls.
 * @param {{ nodes: Record<string, { mandatory_elements: object[], fieldRoles: object }> }} blueprint
 */
export function addBuildingPlanMeasureFields(blueprint) {
  for (const [name, { after, fields }] of Object.entries(PLACES)) {
    const node = blueprint.nodes[name];
    const index = node.mandatory_elements.findIndex((field) => field.data_name === after);
    if (index < 0) throw new TypeError(`The plan's ${name} have no ${after} to follow.`);
    node.mandatory_elements.splice(index + 1, 0, ...fields.map(measureField));
    for (const dataName of fields) node.fieldRoles[dataName] = { role: 'reference', system: true };
  }
}
