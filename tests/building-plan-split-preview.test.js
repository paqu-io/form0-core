import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4e (T8, SP1 to SP7; 2026-11-30): Split places its mark, then a distance is typed. The
// canvas controller previews a split as it previews a typed length (`previewSplit`, beside
// `previewLength`), so core's refusal (a split inside a door) shows before anything is written;
// `splitWall` applies it. The example's Bedroom: W3 runs x 5..3 along the bottom, the Shared door
// 0.5 m in from x 5, 0.9 m wide.

test('a split previewed: refused inside a door, ready beside it, nothing written', () => {
  const f = createBuildingPlanExample();
  let record = f.record;
  let writes = 0;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    derivedCommands: true,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      writes += 1;
      return true;
    },
  });
  const floor = controller.session.getSnapshot().floors[0];
  const room = floor.rooms[0];
  const w3 = floor.walls.find((wall) => wall.autoLabel === 'W3');
  const face = room.faces.find((entry) => entry.wallId === w3.id);
  const inside = controller.previewSplit(face.id, { offset: 0.9 });
  assert.equal(inside.status, 'conflict');
  assert.equal(inside.issues[0].code, 'opening_crosses_cut');
  const beside = controller.previewSplit(face.id, { offset: 0.2 });
  assert.equal(beside.status, 'ready');
  controller.clearPreview({ clearIssues: true });
  assert.equal(writes, 0);
  controller.dispose();
});
