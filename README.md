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

In a mobile app, import from `form0-core/runtime` to
[keep the app small](https://docs.form0.dev/bindings/react-native/mobile-integration#keep-the-app-small).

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

`eval()` calculates and validates, and `getState()` gives you the values, the errors, and which
fields are visible, required or read-only.

## 🧩 What it does

- **Set values from your code.** `engine.setValue('name', 'Grace')` and `engine.setValues({ … })`
  change values and evaluate the form again. They don't run its events.
  [Value updates](https://docs.form0.dev/core/engine/value-updates)
- **Run the form's events.** `engine.triggerDetailed('change', 'name')` runs the code in the form
  and returns what it asked for, and your application applies it.
  [Events and operations](https://docs.form0.dev/core/engine/events-operations), and the exact rules
  in the [event contract](https://github.com/paqu-io/form0-core/blob/main/EVENT_CONTRACT.md)
- **Hear about calculations that go wrong.** `engine.getDiagnostics()` has the problems of the last
  evaluation, and `onDiagnostics` gets them each time.
  [Errors and warnings](https://docs.form0.dev/core/engine/calculations-dependencies#seeing-errors-and-warnings)
- **Work with a whole record, rows included.** `createRecordEvaluator()` calculates and checks all
  of it, also on your server before you save.
  [Evaluate a whole record](https://docs.form0.dev/core/engine/evaluation-cycle#evaluate-a-whole-record)
- **Save records and open them again.** `createStructuredRecord()` builds the record to save, and
  `buildFormRecordSnapshot()` turns it back into values.
  [Output and records](https://docs.form0.dev/core/output-records)
- **Fill in a form, or change one, from a script or an AI agent.** Commands check every step and say
  what they did. [Commands for applications](https://docs.form0.dev/core/form-commands)
- **Draw building plans** with commands: floors, rooms, walls, doors and windows, saved with the
  record. [Building plans](https://docs.form0.dev/core/building-plans/overview)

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
