import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 6, 2, unit 7 (2026-12-12): a plan saved by a newer plan version than this core reads. The
// version is the one in every plan JSON (`*_model`, `room_vertices`, `wall_geometry`). Core says
// so with its own code and both numbers, wherever it reads the plan (the reader, the record
// evaluator, the canvas controller), and hosts ask before showing the plan. Versions below 2 were
// never released and stay refused as before.

const NEWER = {
  code: 'newer_plan_version',
  context: { version: 3, supportedVersion: 2 },
};
const MESSAGE =
  'This building plan was saved with a newer version of the app. Update the app to see or ' +
  'change it. Plan version 3; this app reads version 2.';

/** A copy of a record with every plan JSON's version set to `version`. */
function withPlanVersion(record, version) {
  const copy = structuredClone(record);
  (function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string' && value.startsWith('{"version":2')) {
        node[key] = JSON.stringify({ ...JSON.parse(value), version });
      } else visit(value);
    }
  })(copy);
  return copy;
}

const f = createBuildingPlanExample();
const newer = withPlanVersion(f.record, 3);

test('the example writes plan version 2, the version this core reads', () => {
  assert.equal(core.BUILDING_PLAN_VERSION, 2);
  assert.notDeepEqual(newer, f.record, 'the copy has plan JSONs to change');
});

test('the reader refuses a newer plan with its own code and both versions', () => {
  assert.throws(
    () => core.readBuildingPlanRecord({ meta: f.meta, record: newer }),
    (error) => {
      assert.equal(error.code, NEWER.code);
      assert.deepEqual(error.context, NEWER.context);
      assert.equal(error.message, MESSAGE);
      return true;
    }
  );
});

test('a newer plan found before it is shown; none in a current record or an empty one', () => {
  assert.deepEqual(
    core.findNewerBuildingPlanVersion({ meta: f.meta, record: newer }),
    NEWER.context
  );
  assert.equal(core.findNewerBuildingPlanVersion({ meta: f.meta, record: f.record }), null);
  assert.equal(core.findNewerBuildingPlanVersion({ meta: f.meta, record: { values: {} } }), null);
  assert.equal(
    core.findNewerBuildingPlanVersion({ meta: f.meta, record: withPlanVersion(f.record, 1) }),
    null,
    'an older, unreleased version is not newer'
  );
});

test('the record evaluator fails with the same code, so nothing is saved over the plan', async () => {
  const evaluator = core.createRecordEvaluator({
    schema: f.schema,
    diagnostics: { console: false },
  });
  const evaluated = await evaluator.evaluate(newer);
  assert.equal(evaluated.status, 'failed');
  assert.equal(evaluated.issues[0].code, NEWER.code);
  assert.deepEqual(evaluated.issues[0].context, NEWER.context);
  const prepared = await evaluator.prepareSubmission(newer);
  assert.equal(prepared.eligible, false);
  assert.equal(prepared.issues[0].code, NEWER.code);
});

test('the canvas controller reports it with its code', () => {
  const reported = [];
  const controller = new core.BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => newer,
    writeRecord: () => true,
    reportIssues: (issues) => reported.push(...issues),
  });
  assert.equal(reported[0]?.code, NEWER.code);
  assert.equal(reported[0]?.message, MESSAGE);
  controller.dispose();
});

test('version 1 development payloads stay refused as before', () => {
  assert.throws(
    () => core.readBuildingPlanRecord({ meta: f.meta, record: withPlanVersion(f.record, 1) }),
    /requires a versioned model identity/
  );
});
