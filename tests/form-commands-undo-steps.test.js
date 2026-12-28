import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR, formByCommands, surveyWithPlan } from './helpers/form-by-commands.js';
import { field } from './helpers/session-fields.js';

// How many edits of the plan `undo` can take back (2026-12-27), so that a host can take back all that
// several commands drew, such as an AI's request, with the plan's own undo. An answer is no step.

const NOTED = { node_overrides: { rooms: { extra_elements: [field('TextField', 'damp')] } } };
const RECTANGLE = { x: 0, y: 0, width: 5, height: 4 };

async function opened() {
  const form = await formByCommands(surveyWithPlan(NOTED));
  await form.open();
  const done = async (command) => {
    const answer = await form.run(command);
    assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
    return answer;
  };
  const drawn = async () => (await form.run({ command: 'inspect', what: 'plan' })).plan;
  const answerOf = async (name) => (await form.run({ command: 'inspect', name })).field.value;
  return { ...form, done, drawn, answerOf };
}

test('a drawing is a step; an answer of the form, or to a question of the author, is none', async () => {
  const { done, run, undoSteps } = await opened();
  assert.equal(await undoSteps(), 0);
  await done({ command: 'add_floor', values: FLOOR });
  const { id } = await done({ command: 'add_room', rectangle: RECTANGLE });
  assert.equal(await undoSteps(), 2);
  await done({ command: 'set', values: { reference: 'A1' } });
  await done({ command: 'set', element: id, values: { damp: 'a little' } });
  await run({ command: 'inspect' });
  assert.equal(await undoSteps(), 2);
  assert.equal(
    (await run({ command: 'move', element: 'none', by: { x: 1, y: 0 } })).status,
    'refused'
  );
  assert.equal(await undoSteps(), 2);
  await done({ command: 'undo' });
  assert.equal(await undoSteps(), 1);
  await done({ command: 'redo' });
  assert.equal(await undoSteps(), 2);
});

test('all that a few commands drew is taken back by them, also with a row open', async () => {
  const { done, drawn, answerOf, undoSteps } = await opened();
  await done({ command: 'add_floor', values: FLOOR });
  await done({ command: 'add_room', rectangle: RECTANGLE });
  await done({ command: 'add_row', list: 'rooms', values: { room: 'Hall' } });
  const [before, steps] = [await drawn(), await undoSteps()];

  await done({ command: 'set', values: { reference: 'A1' } });
  const { id } = await done({ command: 'add_room', rectangle: { ...RECTANGLE, x: 6 } });
  await done({ command: 'move', element: id, by: { x: 1, y: 0 } });
  const after = await drawn();

  while ((await undoSteps()) > steps) await done({ command: 'undo' });
  assert.deepEqual(await drawn(), before);
  assert.equal(await answerOf('reference'), 'A1');
  assert.equal(await answerOf('room'), 'Hall');
  while ((await undoSteps()) < steps + 2) await done({ command: 'redo' });
  assert.equal((await drawn()).rooms.length, after.rooms.length);
});

test('a form with no plan has none', async () => {
  const { open, undoSteps } = await formByCommands();
  await open();
  assert.equal(await undoSteps(), 0);
});
