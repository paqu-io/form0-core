// OFF stops what ON started: one function, those of a field, or all those of an event, from any
// handler. As in Fulcrum's data events, where the form's script and its handlers share their names.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormEngine, SAFE_SECURITY_CONFIG } from '../src/index.js';
import { captureConsole, formSchema, textField } from './helpers/calculation-fixtures.js';

const elements = ['city', 'note'].map((name) => textField(name));
const say = (text) => `function () { ALERT('${text}'); }`;

/** What the alerts say after each event, through both dispatchers. */
function heard(code, events, options = {}) {
  const run = (dispatch) => {
    const engine = createFormEngine({
      schema: formSchema(elements, { events: { code } }),
      ...options,
    });
    return events.map(([type, field]) => dispatch(engine, type, field));
  };
  const titles = (operations) => operations.map(({ params }) => params.title).join(' ');
  let managed;
  let legacy;
  captureConsole(() => {
    managed = run((engine, type, field) => {
      const { operations, issues } = engine.triggerDetailed(type, field);
      return issues.length ? issues.map(({ message }) => message).join(' ') : titles(operations);
    });
    legacy = run((engine, type, field) => titles(engine.trigger(type, field)));
  });
  return { managed, legacy };
}
function hears(code, events, expected, options) {
  const { managed, legacy } = heard(code, events, options);
  assert.deepEqual(managed, expected, 'triggerDetailed');
  assert.deepEqual(legacy, expected, 'trigger');
}
const CHANGE = ['change', 'city'];
const BLUR = ['blur', 'city'];

test('OFF with a function stops only that one, from another handler', () => {
  const declarations = {
    declaration: "function warn() { ALERT('warn'); }",
    const: `const warn = ${say('warn')};`,
    var: `var warn = ${say('warn')};`,
    arrow: "const warn = () => { ALERT('warn'); };",
  };
  for (const [kind, declaration] of Object.entries(declarations))
    for (const security of [undefined, SAFE_SECURITY_CONFIG])
      assert.doesNotThrow(
        () =>
          hears(
            `${declaration}
            ON('change', 'city', warn);
            ON('change', 'city', ${say('other')});
            ON('blur', 'city', function () { OFF('change', 'city', warn); });`,
            [CHANGE, BLUR, CHANGE],
            ['warn other', '', 'other'],
            { security }
          ),
        `${kind}, ${security ? 'SAFE' : 'TRUSTED'}`
      );
});

test('OFF with a function works at the top, and in the handler that has its ON', () => {
  hears(
    `function warn() { ALERT('warn'); }
    ON('change', 'city', warn);
    ON('change', 'city', ${say('other')});
    OFF('change', 'city', warn);`,
    [CHANGE],
    ['other']
  );
  hears(
    `ON('blur', 'city', function () {
      function warn() { ALERT('warn'); }
      ON('change', 'city', warn);
      ON('change', 'city', ${say('other')});
      OFF('change', 'city', warn);
    });`,
    [BLUR, CHANGE],
    ['', 'other']
  );
});

test('a handler can stop itself by its name', () => {
  hears(
    `ON('change', 'city', function once() { ALERT('once'); OFF('change', 'city', once); });
    ON('change', 'city', ${say('other')});`,
    [CHANGE, CHANGE],
    ['once other', 'other']
  );
  hears(
    `function once() { ALERT('once'); OFF('change', 'city', once); }
    ON('change', 'city', once);`,
    [CHANGE, CHANGE],
    ['once', '']
  );
});

test('ON starts a stopped function again, with the values of that moment', () => {
  const code = `function warn(event) { ALERT(String($note) + event.fieldKey); }
    ON('change', 'city', warn);
    ON('blur', 'city', function () { OFF('change', 'city', warn); });
    ON('focus', 'city', function () { ON('change', 'city', warn); });`;
  captureConsole(() => {
    const engine = createFormEngine({ schema: formSchema(elements, { events: { code } }) });
    const change = () => engine.triggerDetailed('change', 'city').operations;
    engine.setValue('note', 'one ');
    assert.equal(change()[0].params.title, 'one city');
    engine.triggerDetailed('blur', 'city');
    assert.deepEqual(change(), []);
    engine.triggerDetailed('focus', 'city');
    engine.setValue('note', 'two ');
    assert.equal(change()[0].params.title, 'two city');
  });
});

test('a function given to ON twice is stopped at once', () => {
  hears(
    `function warn() { ALERT('warn'); }
    ON('change', 'city', warn);
    ON('change', 'city', warn);
    ON('blur', 'city', function () { OFF('change', 'city', warn); });`,
    [CHANGE, BLUR, CHANGE],
    ['warn warn', '', '']
  );
});

test('OFF without a field is about the event in every field', () => {
  const code = `function warn() { ALERT('warn'); }
    ON('change', 'city', warn);
    ON('change', 'note', ${say('note')});
    ON('change', ${say('any')});`;
  const both = [CHANGE, ['change', 'note']];
  hears(
    `${code} ON('blur', 'city', function () { OFF('change'); });`,
    [...both, BLUR, ...both],
    ['warn any', 'note any', '', '', '']
  );
  hears(
    `${code} ON('blur', 'city', function () { OFF('change', warn); });`,
    [...both, BLUR, ...both],
    ['warn any', 'note any', '', 'any', 'note any']
  );
  hears(
    `${code} ON('blur', 'city', function () { OFF('change', 'city'); });`,
    [...both, BLUR, ...both],
    ['warn any', 'note any', '', 'any', 'note any']
  );
});

test('a function of the same text is another function', () => {
  hears(
    `ON('change', 'city', ${say('a')});
    ON('blur', 'city', function () { OFF('change', 'city', ${say('a')}); });`,
    [CHANGE, BLUR, CHANGE],
    ['a', '', 'a']
  );
});

test('a function at the top is there for ON and OFF, and says so when called', () => {
  const { managed, legacy } = heard(
    `function warn() { ALERT('warn'); }
    ON('change', 'city', function () { warn(); });`,
    [CHANGE]
  );
  assert.match(managed[0], /warn\(\) can't be called here/);
  assert.deepEqual(legacy, ['']);
});

test('a name of the handler, of a helper or of a builtin comes first', () => {
  hears(
    `function warn() { ALERT('top'); }
    ON('change', 'city', function () { const warn = () => 'own'; ALERT(warn()); });`,
    [CHANGE],
    ['own']
  );
  hears(
    `function warn() { ALERT('top'); }
    ON('change', 'city', function () { ALERT(warn()); });`,
    [CHANGE],
    ['helper'],
    { helpers: { warn: () => 'helper' } }
  );
});

test('MESSAGEBOX takes a function from the top', () => {
  captureConsole(() => {
    const code = `function answered(reply) { SETVALUE('note', reply.value); }
      ON('change', 'city', function () { MESSAGEBOX({ title: 'Sure?', buttons: ['Yes'] }, answered); });`;
    const engine = createFormEngine({ schema: formSchema(elements, { events: { code } }) });
    const [question] = engine.triggerDetailed('change', 'city').operations;
    const { operations } = engine.resolveUIRequest(question.params.requestId, { value: 'Yes' });
    assert.equal(operations[0].params.valueToSet, 'Yes');
  });
});
