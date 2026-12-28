import test from 'node:test';
import assert from 'node:assert/strict';
import { describeRecordCommands, RECORD_COMMANDS } from '../src/index.js';
import { ISSUE_TEXTS, LISTED_WORDS } from '../src/form-commands/issue-texts.js';
import { commandsFor, LISTED_KINDS } from '../src/form-commands/plan-definitions.js';
import { formByCommands } from './helpers/form-by-commands.js';

// What the commands say of themselves, and the languages they answer in.

test('every command and all it takes is described, without whose it is', () => {
  const shown = ['name', 'type', 'description', 'required', 'choices', 'words', 'min', 'above'];
  for (const definitions of [RECORD_COMMANDS, commandsFor({})]) {
    const { commands, types } = describeRecordCommands(definitions);
    for (const { name, description, arguments: takes, plan, both } of commands) {
      assert(description, name);
      assert.deepEqual([plan, both], [undefined, undefined], name);
      for (const argument of takes) {
        assert(argument.description, `${name} ${argument.name}`);
        assert(types[argument.type], argument.type);
        for (const key of Object.keys(argument)) assert(shown.includes(key), key);
      }
    }
  }
});

test('the host says where a record goes, and what save takes for that', async () => {
  const { definitions, run, session, written } = await formByCommands();
  const save = definitions.find(({ name }) => name === 'save');
  assert.deepEqual(
    save.arguments.map(({ name }) => name),
    ['to', 'draft']
  );
  await run({ command: 'set', values: { reference: 'A' } });
  const saved = await run({ command: 'save', to: 'mine' });
  assert.deepEqual([saved.status, saved.saved], ['applied', 'mine']);
  assert.equal(written.get('mine').form_values.reference, 'A');
  session.dispose();
});

test('the four languages have the same sentences, and an issue is said in the one asked for', async () => {
  const names = (texts) =>
    Object.entries(texts).map(([code, text]) => [
      code,
      [...text.matchAll(/\{\w+\}/g)].join().split(',').sort(),
    ]);
  const english = names(ISSUE_TEXTS.en);
  for (const locale of ['fr', 'it', 'es']) {
    assert.deepEqual(names(ISSUE_TEXTS[locale]), english, locale);
    assert.deepEqual(Object.keys(LISTED_WORDS[locale]), Object.keys(LISTED_KINDS));
  }
  const { run, session } = await formByCommands(undefined, { locale: 'it-IT' });
  const { issues } = await run({ command: 'set', values: { nowhere: 1 } });
  assert.deepEqual(issues, [
    {
      code: 'unknown_field',
      message: "Non c'è nessun campo nowhere in questo modulo.",
      field: 'nowhere',
    },
  ]);
  session.dispose();
});
