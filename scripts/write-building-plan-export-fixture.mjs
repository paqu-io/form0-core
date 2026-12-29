// Regenerate both exporters' recent-geometry fixture from the current core:
// node scripts/write-building-plan-export-fixture.mjs ../form0-exporter-ifc/tests/fixtures/recent-geometry.json
// node scripts/write-building-plan-export-fixture.mjs ../form0-exporter-bot/tests/fixtures/recent-geometry.json
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  createStructuredRecord,
  expandBuildingPlanSchema,
  exportBuildingPlanGeometry,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { openPlan } from '../tests/geometry/plans.js';

const fixture = createBuildingPlanExample();
const session = openPlan('two', 'square', 'asDrawn');
const result = session.corner(0, [5, 3], [0.3, -0.005]);
if (result.status !== 'applied') throw new Error(JSON.stringify(result));
session.save();
const snapshot = { ...fixture.snapshot, floors: [session.floor()] };
const elements = expandBuildingPlanSchema(fixture.schema).schema.form.elements;
const record = createStructuredRecord(
  writeBuildingPlanRecord({ meta: fixture.meta, plan: snapshot }),
  elements,
  { originalElements: elements, fieldKeyMode: 'prefer-key' }
);
const plan = exportBuildingPlanGeometry({ schema: fixture.schema, record });
const floor = plan.floors[0];
const output = {
  description:
    'Two staggered rooms: the first room’s corner moved 0.3 m right and 5 mm up, saved and reopened. The shared door keeps its distance from the stationary end.',
  coreRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8',
  }).trim(),
  plan,
  expected: {
    walls: floor.walls.length,
    rooms: floor.rooms.length,
    interfaces: floor.rooms.reduce((count, room) => count + room.faces.length, 0),
    openings: floor.walls.flatMap((wall) =>
      wall.openings.map((opening) => {
        const { start, end } = wall.axis;
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        return {
          id: opening.id,
          wallId: wall.id,
          start: {
            x: start.x + ((end.x - start.x) * opening.offset) / length,
            y: start.y + ((end.y - start.y) * opening.offset) / length,
          },
        };
      })
    ),
  },
};
const path = resolve(process.argv[2]);
mkdirSync(dirname(path), { recursive: true });
writeFileSync(path, JSON.stringify(output, null, 2) + '\n');
console.log(path);
