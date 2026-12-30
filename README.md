<p align="center">
  <img
    src=".github/assets/form0-icon.svg"
    alt="form0 icon"
    width="100"
  />
</p>

<h1 align="center">form0-core</h1>

<p align="center">
  A framework-agnostic, schema-driven form engine for web and mobile.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/form0-core"><img alt="npm version" src="https://img.shields.io/npm/v/form0-core"></a>
  <a href="https://www.npmjs.com/package/form0-core"><img alt="npm downloads" src="https://img.shields.io/npm/dm/form0-core"></a>
  <a href="https://github.com/paqu-io/form0-core/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/paqu-io/form0-core/actions/workflows/ci.yml/badge.svg"></a>
  <a href="./LICENSE"><img alt="MIT License" src="https://img.shields.io/npm/l/form0-core"></a>
  <a href="https://docs.form0.dev"><img alt="Documentation" src="https://img.shields.io/badge/docs-docs.form0.dev-2563eb"></a>
  <a href="https://form0.dev"><img alt="Website" src="https://img.shields.io/badge/site-form0.dev-0f172a"></a>
  <img alt="npm last update" src="https://img.shields.io/npm/last-update/form0-core">
  <a href="https://socket.dev/npm/package/form0-core"><img alt="Socket" src="https://socket.dev/api/badge/npm/package/form0-core"></a>
</p>

> [!NOTE]
> form0 is in active development and is available to use today. Its schema format and core
> concepts are stable in practice, but releases before 1.0 may include breaking changes. Pin your
> versions and review the release notes when upgrading. A formally stable release is coming.

`form0-core` is the headless engine behind the [form0 open-source ecosystem](https://form0.dev).
It evaluates calculations, conditional visibility, field requirements, read-only rules,
validation, and form events across Node.js, browsers, and React Native.
Your application retains control over rendering, backend integration, and data storage.

## 🚀 Start with the CLI

Most users should begin with [`form0-cli`](https://github.com/paqu-io/form0-cli) rather than install
the engine directly. Follow the [quickstart](https://docs.form0.dev/getting-started/quickstart) to
create a project, edit a schema, and preview a form.

Use `form0-core` directly when you are building a renderer, integration, developer tool, or other
custom form runtime.

## 📦 Installation

```bash
npm install form0-core
```

`form0-core` has everything. On a phone, where Metro ships all that an entry names, an app that only
shows and fills forms can import from `form0-core/runtime` instead: the same functions, without the
form commands, the authoring tools (the AI's included) and the editors' catalogs. The two can be
mixed in one app.

## ⚡ Quick example

```javascript
import { createFormEngine } from 'form0-core';

const schema = {
  form: {
    name: 'Contact form',
    status_field: null,
    elements: [
      {
        type: 'TextField',
        key: 'name',
        data_name: 'name',
        label: 'Name',
        display: 'default',
        description: null,
        description_mode: null,
        required: true,
        required_conditions: null,
        visible: true,
        visible_conditions: null,
        read_only: false,
        read_only_conditions: null,
        default_value: null,
        pattern: null,
        pattern_description: null,
        supporting_image: false,
        supporting_image_path: null,
        supporting_image_display: null,
      },
    ],
  },
};

const engine = createFormEngine({
  schema,
  initialValues: { name: 'Ada' },
});

engine.eval();
console.log(engine.getState());
```

The engine API exposes `eval()` for calculations, conditions, and validation; `trigger()` for form
events; `triggerDetailed()` for managed events and custom validation; and `getState()` for current
values and evaluated field state.

Schema event callbacks retain their authored source, so ordinary functions and arrows defined in
`form.events.code` also work on Hermes. Each dispatch uses current scoped field values; initialization
runs once. Local initialization variables are not captured. Callbacks supplied by host helpers still
require executable `toString()` output; unavailable source produces an event warning.

## Updating values

Use `engine.setValue(dataName, value)` or atomic `engine.setValues(updates)`. Nonempty batches
evaluate once and return the current engine state; setters never dispatch events automatically.

```js
engine.setValues({ name: 'Grace' });
```

Choice input uses string IDs: SingleChoice/Boolean accept a string or `{ choice, other }`, while
MultiChoice accepts an array of strings or `{ choices, other }`. Labels and metadata in explicit
objects are preserved; missing labels come from the schema. Null/undefined clears a choice.
Unknown IDs remain invalid selections, not Other values. Schema defaults and submitted
`choice_value`/`choices_value` and `other_value` formats do not change.

Malformed calls, unknown/unowned names, calculated/display/container targets and writes in record
readonly mode throw `TypeError` before applying any part of a batch. Ordinary inputs marked
`read_only` can still be updated by programmatic code. Initialization accepts shorthand and retains
malformed loaded drafts for validation. Existing direct state mutation remains compatible.

Adapters can use pure `normalizeFieldValue(field, value)` before their own coordinated evaluation.
See [value updates and normalization](https://docs.form0.dev/core/engine/value-updates) for scope,
loading, event operations and the deliberate removal of input aliases and choice-ID coercion.

## Managed events and custom validation

Use synchronous `engine.triggerDetailed(eventType, fieldDataName, metadata)` to receive defensive
`operations`, `validationIssues` and execution `issues`. It does not evaluate, apply operations,
persist or close an editor. Inspect issues before applying a batch; execution failures return no
applicable operations. The existing `trigger()` operation-array interface retains its legacy behavior.

```js
// In schema.form.events.code:
ON('validate-record', function (event) {
  if ($amount < 4) INVALID('Amount must be at least four.');
});

// In the host, after evaluating the intended snapshot:
const result = engine.triggerDetailed('validate-record', undefined, {
  isDraft: false,
  isValid: true,
});
console.log(result.validationIssues);
```

`INVALID()` requires a nonempty string and is valid only during managed validation. Findings remain
separate from intrinsic field errors and calculation diagnostics. Validation handlers cannot return
value or UI operations; cancel/unload handlers are read-only notifications. Promise-returning schema
handlers are rejected, and late operations cannot enter a later dispatch.

Root scope defaults to `[]`. Headless row engines must provide `eventScope.instancePath` at creation,
using complete repeatable keys and existing IDs (or explicit positional identity). Managed row
handlers can read current, ancestor and main fields supplied by the host, but `SETVALUE()` writes
only current-row fields. Dispatch metadata cannot replace engine scope or event identity.

See [the maintained event contract](https://github.com/paqu-io/form0-core/blob/main/EVENT_CONTRACT.md)
for routing, supported events, metadata,
failure behavior and the subsequent binding adoption. Core does not introduce automatic renderer
lifecycle or save preparation by itself. Applications retain persistence and closing ownership;
`save-*` events are pre-save, with no `saved-*` schema events.

## Calculation diagnostics

Diagnostics are collected automatically, including when console reporting is disabled:

```js
const engine = createFormEngine({ schema });
console.log(engine.getDiagnostics()); // [] before the first evaluation
engine.eval();
console.log(engine.getDiagnostics()); // latest evaluation, returned as a defensive copy
```

Configure reporting in application code:

```js
const engine = createFormEngine({
  schema,
  diagnostics: { console: false },
  onDiagnostics(snapshot) {
    for (const diagnostic of snapshot) {
      reportCalculationDiagnostic(diagnostic);
    }
  },
});

engine.eval();
// For a schema calculating quotient from divisor, correct the input and evaluate again:
engine.getState().values.divisor = 4;
engine.eval(); // replaces the snapshot; recovered failures disappear
```

`onDiagnostics` runs once after every completed evaluation, including identical snapshots and
`[]`. Observer exceptions cannot interrupt evaluation and are reported according to the console
policy. Each diagnostic has `code`, `severity`, `message`, `fieldName`, `phase`, `suggestion`, and
`context`. Context identifies the schema parent path, related/referenced fields, and `expression`
versus `EVAL` origin. The engine adds no expression source, field values, or stack traces.

Identical diagnostics are deduplicated within an evaluation. Distinct failures are retained,
including failures observed in intermediate stabilization passes even if a later pass succeeds.
The snapshot records that evaluation; it is not a history or just the final unresolved errors.
Legitimate `null`, `undefined`, `NaN`, and `Infinity` results do not produce errors by themselves.
Diagnostics stay separate from `state.errors` and do not change submission validity.

Omit `diagnostics.console` to preserve existing defaults and supplied `WarningSystem` settings.
`false` silences calculation-owned reporting, including `EVAL()` warnings and debug logs; `true`
prints diagnostic reporting in development and production. Event reporting retains its existing
behavior. `WarningSystem` remains compatible.

The append-only `runtimeDiagnostics` option is deprecated but remains supported for compatibility.
For new integrations, omit that option and use `engine.getDiagnostics()` for the latest evaluation,
or `onDiagnostics(snapshot)` to receive every completed evaluation, including recovery (`[]`).
This is not a drop-in replacement for the legacy array: snapshots use the structured diagnostic
contract above and replace prior results rather than accumulating them. If you need a history,
store snapshots in application code. No removal version is scheduled.

See [calculation diagnostics](https://docs.form0.dev/core/engine/calculations-dependencies#seeing-errors-and-warnings)
for stable codes and the reporting contract. CLI and renderer diagnostics adoption is separate
from this core API.

## Schema and record ownership

`form0-core` owns behavioral schema concerns such as fields, conditions, calculations, events, and
AI metadata. Applications may attach optional top-level metadata such as form identifiers,
publication state, schema version, organization scope, and media or location settings.
Operational counters should remain platform-owned and be injected at application or API
boundaries.

### Record-side contract

`form0-core` intentionally uses two choice-value shapes:

- Live engine and renderer values:
  - single choice and boolean: `{ choice, other }`
  - multiple choice: `{ choices, other }`
- Canonical structured records:
  - single choice and boolean: `{ choice_value, other_value }`
  - multiple choice: `{ choices_value, other_value }`

Record utilities follow this contract:

- `createStructuredRecord()` produces canonical stored records.
- `normalizeStructuredRecord()` consumes and returns canonical stored records.
- `buildFormRecordSnapshot()` converts canonical records into renderer snapshot values.
- `projectDatasetRowValues()` consumes canonical stored rows.

Record status remains top-level as `@status`; it is not stored inside `form_values`.

## Authoring mutation validation

`getFormAuthoringContext({ schema })` includes `mutationOperationCatalog`: the installed operation
formats, required parameters, and examples. `mutationOperations` remains the list of supported names.
Use these formats with `applySchemaCommandBatch`; for example, a rename uses
`{ op: 'updateForm', changes: { name: 'Renamed form' } }`, not a `patch` parameter.

`updateField` sets attributes with `changes` and takes optional ones out with `remove: ['building_plan']`. For the questions an
author added inside a building plan, `addField`, `updateField`, `moveField`, `removeField` and
`setCalculation` take `planNode: { planKey, node }`, the plan's key and the element the question is on
(`rooms`, `walls`, …); every other key is then looked up there. `updatePlanNode` sets entries of an
element's `canvas`, `system_bindings` and `property_overrides`, or takes them out with `null`. A batch is
valid only if the form's plans open, and a field is removed only if nothing reads it, there too.

A field's `key` is made when the field is added, and stays: records are stored by it. With a new `data_name`,
`updateField` also changes the calculations, conditions and events that read the field by name. The entry in
`semanticDiff` then has `renamed: { from, to }`, and in `references` the path of each reader that changed, for a host
to show before saving. An event that keeps the name in a variable, or compares it as a text, isn't changed: the
warning `old_name_in_events` says that the old name is still there. `generateFreeKey(dataName, taken)` makes the key
for a new field in a form that has the keys `taken`.

Malformed operations, unknown operation parameters, and empty change objects are rejected atomically
with diagnostics, rather than silently ignored. Clearing a title/status field, calculation, or event
code requires its explicit parameter (for example, `field: null`), not an omitted value. Valid
idempotent batches remain valid in core; consumers should check actual changes before offering to save.

## ✅ Requirements

- Node.js 22 or newer
- An ESM-capable runtime or bundler

## 📚 Documentation

- [Core overview](https://docs.form0.dev/core/overview)
- [Core concepts](https://docs.form0.dev/core/concepts)
- [Full documentation](https://docs.form0.dev)

## 🔒 Security

> [!CAUTION]
> Schema expressions and event scripts execute JavaScript. Only evaluate schemas from authors you
> trust. `SAFE` and `CUSTOM` modes provide validation controls; they are not security sandboxes.

Read the [security policy](./SECURITY.md) before evaluating schemas outside a fully trusted
authoring workflow.

## 🔗 Related repositories

- [form0-cli](https://github.com/paqu-io/form0-cli) — recommended project entry point
- [form0-react](https://github.com/paqu-io/form0-react) — React bindings and renderers
- [form0-react-native](https://github.com/paqu-io/form0-react-native) — React Native bindings and renderers

## 🤝 Support and contributing

See [SUPPORT.md](https://github.com/paqu-io/form0-core/blob/main/SUPPORT.md) for help and
[CONTRIBUTING.md](https://github.com/paqu-io/form0-core/blob/main/CONTRIBUTING.md) to contribute.

If you find form0 ecosystem useful, a ⭐ on GitHub or a mention
in your project would be greatly appreciated.
It helps others discover the project!

## 📄 License

[MIT](./LICENSE)

### Record-tree evaluation and submission preparation (unreleased)

`createRecordEvaluator()` coordinates root and nested accepted records without changing the caller's
snapshot. It shares the existing calculation executor and scope/security rules; `engine.eval()` keeps
its intrinsic evaluation contract.

```js
import { createRecordEvaluator, validateSubmission } from 'form0-core';

const evaluator = createRecordEvaluator({ schema });
const accepted = await evaluator.evaluate(snapshot); // retained child calculations
const refreshed = await evaluator.evaluate(snapshot, { mode: 'refresh' });
const prepared = await evaluator.prepareSubmission(snapshot);
// Persist only when prepared.eligible; persistence and save hooks belong to the host.
const summary = validateSubmission({ schema, snapshot: refreshed.snapshot });
```

The runtime snapshot is `{ values, repeatable }`, using existing row objects with `id`, `values`,
nested `repeatable` and metadata. `REPEATABLEVALUES($tasks, 'cost')` and
`REPEATABLESUM($tasks, 'cost')` require this record-tree context and are calculation-only.

`form.repeatable_recalculation` accepts `automatic` (default) or `confirm`. A changed child proposal
in confirm mode returns `status: 'requires_decision'`, `reviewId`, `proposal`, `changes` and no selected
snapshot. Resume with the current snapshot and
`{ decision: { reviewId, action: 'refresh' } }`; `retain` additionally requires `allowRetain: true` on
both preparation calls. Decisions are single-use and reject obsolete inputs/configuration.

Draft preparation uses `{ intent: 'draft' }`, retains child values without confirmation, and permits
ordinary validation failures. Persist the returned `freshness` companion separately from the record
and supply it to the host on reopening; do not clear stored pending status before persistence succeeds.
`managedEvents: true` enables root and participating closed-row custom validation only. No save or
closed-row lifecycle hooks are replayed. Renderer/worker/Native/CLI UI adoption is separate work.

For an open editor, `await evaluator.evaluateScope(snapshot, { instancePath: [] })` evaluates only
that record. Use complete ancestry to target a child. It reads current supplied ancestors and accepted
other rows, returning the selected `state`, built-in validation summary, changes and separate
execution issues/diagnostics without another complete tree. It leaves caller inputs and closed-row
calculations unchanged. See [the record evaluation contract](analyses/RECORD_EVALUATION_CONTRACT.md).

For accepted-snapshot viewing, supply `{ interactionMode: 'readonly' }` to `evaluateScope()`. It
computes field state and intrinsic/submission findings from supplied values without running
calculations or applying missing schema defaults. Editing is the default. Whole-tree evaluation and
submission preparation retain their accepted/refresh policies.

Scalar engines accept `mode: 'readonly' | 'edit'` (default `edit`) and expose `getMode()`/`setMode()`.
Call `eval()` after a host mode change. Events receive authoritative `event.mode`; view-time data
writes fail before host delegation. Load remains available for reads, alerts and scoped ON/OFF
registration. Move writable initialization to new/edit handlers when it must run after View → Edit.
See [the event contract](EVENT_CONTRACT.md) for permissions, lifecycle order and migration guidance.

### Runtime value validation and hidden values (unreleased)

Text inputs require strings; numeric inputs require finite numbers; dates require real YYYY-MM-DD
calendar dates; times require valid HH:MM or HH:MM:SS. Empty scalar values remain separate from required
validation. Invalid loaded values remain available for correction, without implicit conversion.

Input fields may specify `visible_preserve_value: false` to clear their value when effectively hidden,
including under hidden containers and in closed rows. Missing/true preserves existing behavior. View
preserves stored values; editing/submission clears opted-in inputs to null without restoring defaults.
Containers, calculated fields and generated titles/status do not support the attribute. Clearing a
reference does not delete a media asset or linked record. Evaluation returns clearedFields markers
with instancePath/fieldName/fieldKey, containing no old values.

For a server, use `prepareSubmission(snapshot, { validateHiddenValues: true })` to include intrinsic
errors from retained hidden values. The same option is supported by validateSubmission(). Hidden
requirements/custom handlers stay excluded; draft eligibility remains separate. Use the same option
when resuming a review. This is value validation, not unknown-field sanitization or authorization.

## BuildingPlan measurement presentation

The form setting `measurement_system` accepts `si` (default) or `imperial`. Canonical system
measurements and geometry remain metres. SI controls display ordinary lengths in m and wall/plaster
thickness in mm; Imperial controls show and take feet and inches (`8' 10"`, `4 7/8"`), as the plan's
drawing does. Unitless counts and ordinary custom numeric fields retain their values. Protected Floor providers supply room elevation/structural clear height
and physical-wall thickness or face-owned plaster defaults; receivers retain live override/reset.

Custom hosts can use `createBuildingPlanPresentation({ metadata, measurementSystem, locale })`,
exported from the main package and `form0-core/building-plan`. Pass compiled BuildingPlan metadata
and use `field(field)` for translated display definitions, `toDisplay(field, value)` for measurements
and `fromDisplay(field, value)` before managed updates. For a box in feet and inches
(`readsFeet(field)`), `fieldText(field, metres)` is its text and `readField(field, text)` the metres
typed in it: `null` for none, `undefined` for a text that can't be read. EN/FR/IT/ES regional locales normalize with
English fallback. These helpers do not mutate schemas, stored values or stored choice labels;
actual choice changes are normalized back to the canonical definition. React/Native expose the
same behavior through the dynamic FormRenderer `locale` prop; CLI uses its configured language.
