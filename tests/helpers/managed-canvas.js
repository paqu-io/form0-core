import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../../src/index.js';
import { createBuildingPlanExample } from '../../examples/building-plan/create-example.js';

/**
 * The web host: the editor holds the entry's scope and commits; the canvas previews. `snapshot`:
 * another plan than the example's.
 */
export function managedCanvas({ snapshot } = {}) {
  const f = createBuildingPlanExample();
  const meta = f.meta;
  const editor = createBuildingPlanEditor({
    meta,
    record: writeBuildingPlanRecord({ meta, plan: snapshot || f.snapshot }),
  });
  const floors = meta.repeatablesByNodeKey.floors.preferredKey;
  const rooms = meta.repeatablesByNodeKey.rooms.preferredKey;
  const floorRow = editor.getRecord().repeatable[floors][0];
  const scopeId = 'room-entry';
  const open = (room = 0) =>
    editor.openRow({
      path: [
        { key: floors, id: floorRow.id },
        { key: rooms, id: floorRow.repeatable[rooms][room].id },
      ],
      scopeId,
    });
  const plan = () => readBuildingPlanRecord({ meta, record: editor.getRecord() });
  const operation = ({ faceId, edgeId }, distance) => ({
    type: 'resize_face',
    floorId: f.floorId,
    faceId,
    edgeId,
    distance,
  });
  const controller = (options = {}) =>
    new BuildingPlanCanvasController({
      meta,
      managedTransactions: true,
      readRecord: () => ({ values: {}, repeatable: editor.getRecord().repeatable }),
      writeRecord: (_record, { operation: edit }) => editor.apply(edit, { scopeId }),
      ...options,
    });
  return { f, editor, open, plan, operation, controller };
}
