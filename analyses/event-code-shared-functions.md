# Event code that shares functions: the implementation

Status: surveyed and designed 2027-01-01, not built. The user, the same day, after reading the proposal: "Ok let's write this
implementation in a dedicated MD file and I'll address it in another chat in the near future." Roadmap: chunk 16 in form0-react
`analyses/building-plan-roadmap.md`.

**In one sentence:** a function, constant or variable written at the top of a form's event code can be used in every handler, as in
Fulcrum; today calling one fails.

```js
const ADULT = 18;
let warned = false;

function note(text) {
  SETVALUE('note', `${text}: ${$age}`);
}

ON('change', 'age', () => {
  if ($age >= ADULT && !warned) {
    note('Adult'); // today: "note() can't be called here", "ADULT is not defined"
    warned = true;
  }
});
```

## To start, in a new chat

"Read `/home/aragornii/_dev/_paqu-io/form0-core/analyses/event-code-shared-functions.md` and follow it."

1. Look for commits made since `b8bde4f` in `src/engine/` and `src/security/`, and for the branch in use (on 2027-01-01
   `feat/building-plan-to-test` in form0-core, form0-react, form0-react-native and form0-cli; `development` in form0-docs-zudoku).
2. Read `EVENT_CONTRACT.md`, `src/engine/event-source.js`, `events.js`, `managed-events.js`, `evaluator.js`, and the commit `6170bbc`.
3. Build in the order of "Steps". Two points are still to ask the user: "To settle with the user".

How the user works: short messages; heavy commands one at a time; one commit per unit, local, not pushed; what needs a hand goes on the
list in form0-react `analyses/building-plan-hand-tests.md`; docs in English first, the other three languages once they agree. No wall
moves here, so the geometry suite isn't needed.

## Today

- The event code runs once, when the form opens. `event-source.js` (`prepare`) rewrites it with acorn to keep each function's source,
  which Hermes doesn't give.
- On an event, `executeHandlerWithContext` (`events.js`) compiles that source alone, as `(source)(event)`, with the fields as they are
  then. So a handler sees nothing of what is around it. The same in the trusted, safe and custom modes, which check the whole code when
  the form opens.
- Since `6170bbc` the functions at the top have stand-ins (`standInFor`, `nameDeclared`, `resolve`): they can be given to `ON`, `OFF` and
  `MESSAGEBOX`, and calling one throws "can't be called here".

**Fulcrum** (`runtime.coffee` and `ts/runtime/index.ts` in github.com/fulcrumapp/fulcrum-expressions) runs the script once per open record
and calls the real functions; `$field` stays current through `with` and `eval`. Hermes refuses `with`, and its `eval` can't see the code
around it, so form0 needs another way to the same result.

## The design

**The code runs once, and a handler is its real function.** When the code is read, the names that change from event to event are rewritten
to look up the event being run; everything else stays as JavaScript has it.

```js
// written
function note(text) { SETVALUE('note', text + $age); }
// run (capture names shortened)
function note(text) { C.live.SETVALUE('note', text + C.live.$age); }
```

- **Rewritten:** free references only (`collectFreeReferences`, `src/utilities/free-references.js`) to `$anything`, `event`, and the event
  builtins marked `operation` in `builtin-definitions.js`. A parameter or local of the same name is left alone. A shorthand property
  (`{ $age }`) becomes `{ $age: C.live.$age }`. Calculation builtins (`ROUND`…) and `helpers` don't change between events: as they are.
- **An event** sets `live` to its own context, calls the handler (`__form0Handler(event)` through `runExpression`, so the security mode,
  the reporting and `EVAL` stay as they are), then puts the previous one back, also after an error. A question's answer does the same with
  its own context.
- **`live` belongs to one registry**, never to the prepared code, which the record evaluator shares between a record and its rows.
- **Callbacks from `helpers`**, and the others whose source is read with `toString()`, keep today's path.
- **Then the stand-ins go:** `standInFor`, `nameDeclared`, `resolve`. `ON`, `OFF` and `MESSAGEBOX` are given the real function.

`trial.patch` (below) is this in about 60 lines. It is a trial: names, formatting and the cache were not cared for.

### What the author gets

| | |
|---|---|
| A function, constant, class or object at the top | Used in any handler; it reads the fields as they are at that event |
| A variable at the top | Keeps its value while the form is open |
| A handler made by a function (`ON('change', 'city', warnAbout('city'))`) | Sees what it was made with |
| The function of a `MESSAGEBOX` | Sees the handler around it; `context` goes on working |
| `const first = $age` at the top | The value at opening, as it is read once |
| A row open for editing | Its own copy of the code and of the variables; it fills in its own row only. Unchanged |

**A variable at the top** is not saved with the record, and an event that fails doesn't take its change back.

**The trap to tell authors about: Save.** The record and each row are checked by a fresh copy of the code (`record-evaluator.js:806`), so a
validation that reads a variable changed by another handler sees its first value, and can block Save for good. It is so today for an `OFF`
done in a handler (`save-starts-again.mjs`). It goes in the docs, with the way out: keep such a fact in a field.

### Mistakes

| Where | What happens |
|---|---|
| At the top | Managed events: no handler runs and each event says why. `trigger()`: the handlers registered before it run. Both as today |
| In a shared function | Only the events that call it fail |
| A `const` changed | "Assignment to constant variable." |
| A row's field read by a shared function from the main form | Refused when it is read. The trial says `$amount is not defined`; it must say what a handler gets: "Field 'amount' is not readable from the executing scope." |

The check before a handler runs (`managed-events.js`, `getEventFieldReferences`) goes on reading the handler's own source only, so an
unreadable field there is refused as today, even in a branch that isn't taken.

### What changes for an existing form

- A function at the top wins over one of the same name in `helpers`; today the helper wins inside a handler. For the upgrade notes.
- Nothing else found: every event of the starter forms, archived ones included, in the trusted and safe modes and through both
  dispatchers, answers the same (3,408 events, of which 688 do something).

## Two faults to fix with it

1. **A function named in capitals stops all the form's events** ("Unknown builtin function: VAT"), in the trusted and safe modes.
   `validateBuiltinNames` (`src/security/validation.js`) takes any `CAPITALS(` for a builtin. For event code, let the names that the code
   itself declares pass; a misspelt builtin (`SETVALEU(`) must still be refused, with its suggestion.
2. **Several statements on one line don't run** ("Unexpected token 'const'"): `evaluator.js` takes one line for an expression
   (`isMultilineCalculationExpression`). Event code is always statements: an option from `executeEventCode` to compile it as a body.
   Calculations stay as they are.

Each is a commit of its own, before or after the design; neither depends on it.

## To settle with the user

1. **The warning for a validation that reads a variable changed elsewhere.** It was part of the proposal; where it shows wasn't.
   Suggested: in `validateFormAuthoringSchema`, which an editor and an AI read before the form is used, and in the console while developing.
   Not an error: the code is valid. `form0 validate` doesn't check event code today (form0-react, docs review findings).
2. **The docs pages' words**, in English, before the translations.

## Steps

1. The two faults, with tests.
2. The design in `event-source.js` (211 lines: the rewriting in a file of its own, such as `event-live-references.js`) and `events.js`
   (673 lines, already over the 300 we aim for: don't add to it more than the call). Both dispatchers.
3. The message for an unreadable field, in both dispatchers.
4. The stand-ins out.
5. Tests that state today's limits, to change:
   - `tests/event-off.test.js:167` ("says so when called"), and its helper of the same name as a top function, which now loses;
   - `tests/event-compatibility.characterization.test.js`, `closure` (a captured `const`) and `singleLine`.
   New tests from `trial.mjs` and `more.mjs`, in the three modes, with `Function.prototype.toString` blocked too, as on Hermes; for a
   record and its rows; two engines open at once on the same form; a handler that runs another event inside it. Add the file to
   `package.json`'s test list.
6. The warning (above).
7. `EVENT_CONTRACT.md`: lines 38-39 ("do not retain the outer handler's local variables"), 42-47 ("It can't be called from another
   handler") and 90-91 ("cannot capture outer handler variables").
8. Checks, one after the other: core's suite and `format:check`; then form0-react, form0-react-native and form0-cli on the local core.
   `forms.mjs` again, the old core against the new: 0 different.
9. Docs, in English (form0-docs-zudoku `pages/core/`): `engine/events-operations.mdx` ("How handler code runs", and line 46 on nested
   callbacks), `builtins/events/messagebox.mdx:69`, `builtins/events/off.mdx:34`, `builtins/events-overview.mdx:129`; an upgrade note. Then
   es, fr and it once the user agrees.
10. The hand-test list: one form on the web and on the phone, with a shared function, a variable kept and a question. **The phone matters
    most**: nothing of this has run on one.

## What was checked, and what wasn't

On a copy of core with the trial, 2027-01-01:

- The event, session and record-evaluator tests pass, but for the two files of step 5.
- The cases of `trial.mjs` answer the same in the three modes, and with `toString` blocked.
- `more.mjs`: a `typeof` of a field the form lacks, a write to `$age` inside a handler (it lasts for that event only), a parameter named
  like a builtin, `'use strict'`, `ON` inside a handler: as today, or better. An `EVAL` in a shared function was tried only with an argument
  that fails today too: try one that works.
- Hermes' compiler (`hermesc`) takes the rewritten code.
- One event takes 9.9 µs, against 12.4 today.

Not checked: a phone; the rest of core's suite; the web, mobile and CLI suites.

## The probes

In `_paqu-io/.local-test-harnesses/form0-building-plan-20261102/shared-functions/` (in no repository), run with plain `node`:

| File | What it does |
|---|---|
| `today.mjs` | What a handler gets from the top today, in the three modes, through both dispatchers |
| `save-starts-again.mjs` | Save checks the record with a fresh copy of the code |
| `trial.patch` | The trial: `git archive b8bde4f src tests package.json` in an empty folder, a link to core's `node_modules`, then `patch -p1` there (tried) |
| `trial.mjs <core>`, `opaque.mjs <core>` | The awkward cases; the same where a function's source can't be read |
| `more.mjs <core A> <core B>` | More cases, both answers side by side |
| `forms.mjs <core A> <core B>` | Every event of every starter form, compared |
| `rewritten.mjs <core>` | The rewritten code, to give to `hermesc` |
