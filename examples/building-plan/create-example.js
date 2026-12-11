import {
  FIELD_SPECS,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
  createStructuredRecord,
} from '../../src/index.js';

function field(type, name, label, extra = {}) {
  const required = {};
  for (const [key, attr] of Object.entries(FIELD_SPECS[type].attributes)) {
    if (!attr.required) continue;
    required[key] =
      attr.value ??
      (attr.nullable
        ? null
        : (attr.allowedValues?.[0] ??
          { string: '', boolean: false, array: [], object: {}, number: 0 }[attr.type]));
  }
  return {
    ...required,
    type,
    key: name,
    data_name: name,
    label,
    visible: true,
    ...(type === 'NumericField' ? { format: 'float' } : {}),
    ...extra,
  };
}
export function createBuildingPlanExample() {
  const schema = {
    form: {
      name: 'BuildingPlan shared-wall acceptance',
      elements: [
        {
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
          node_overrides: {
            floors: { extra_elements: [field('TextField', 'floor_note', 'Notes')] },
            rooms: { extra_elements: [field('TextField', 'room_note', 'Room note')] },
            walls: {
              extra_elements: [
                field('TextField', 'finish', 'Finish', {
                  building_plan: { scope: 'wall_face', on_split: 'copy' },
                }),
                field('TextField', 'material', 'Construction material', {
                  default_value: 'Masonry',
                  building_plan: { scope: 'physical_wall', on_split: 'copy' },
                }),
                field('NumericField', 'measured_thickness', 'Observed thickness (m)'),
              ],
            },
          },
        },
      ],
    },
  };
  const expanded = expandBuildingPlanSchema(schema);
  const meta = expanded.buildingPlanMeta[0];
  let serial = 0;
  const domain = createBuildingPlanSession({
    createId: () => `acceptance-subject-${++serial}`,
    properties: meta.properties,
  });
  const apply = (operation) => {
    const result = domain.apply(operation);
    if (result.status !== 'applied') throw new Error(JSON.stringify(result.issues));
    return result;
  };
  const choice = (value, label) => ({ choice: [{ value, label }], other: [] });
  const floorId = apply({
    type: 'create_floor',
    values: {
      floor_name: choice('ground_floor', 'Ground floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
      floor_note: 'Keep this earlier floor answer',
    },
    defaults: { wall_height_m: 3, material: 'Masonry' },
  }).created.id;
  for (const rectangle of [
    { x: 0, y: 0, width: 5, height: 3 },
    { x: 3, y: 3.2, width: 5, height: 3 },
  ])
    apply({
      type: 'create_room',
      floorId,
      rectangle,
      values: { room_name: choice('bedroom', 'Bedroom') },
    });
  // The two rooms are one wall width apart, so they share a wall (W3.1) where they face each
  // other; each keeps its own wall on the rest of that side (W3, W5).
  const floor = domain.getSnapshot().floors[0];
  const [bedroom, room2] = floor.rooms;
  const shared = bedroom.faces.find((face) =>
    room2.faces.some((other) => other.wallId === face.wallId)
  );
  const faceA = shared.id,
    faceB = room2.faces.find((face) => face.wallId === shared.wallId).id,
    wallId = shared.wallId;
  apply({
    type: 'create_opening',
    floorId,
    wallId,
    kind: 'door',
    offset: 0.5,
    width: 0.9,
    height: 2,
    values: { door_label: 'Shared door' },
  });
  const record = writeBuildingPlanRecord({
    meta,
    plan: domain.getSnapshot(),
    createRowId: () => `acceptance-row-${++serial}`,
  });
  const stored = createStructuredRecord(record, expanded.schema.form.elements, {
    originalElements: expanded.schema.form.elements,
    fieldKeyMode: 'prefer-key',
  });
  return {
    schema,
    meta,
    record,
    stored,
    snapshot: domain.getSnapshot(),
    floorId,
    faceA,
    faceB,
    wallId,
  };
}
