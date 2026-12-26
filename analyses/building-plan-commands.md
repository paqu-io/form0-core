# The plan's commands

Where the commands for a form and its building plan stand, what was decided and what comes next. Kept up to date with
each unit. Merged into `experiment/building-plan-model` on 2026-12-26, from `feat/building-plan-commands`; code in
`src/building-plan/commands/`.

## Direction

A person in a terminal, an app or an AI fills a form and draws its building plan by short commands, reads each answer, and
replies to the questions the engine asks. The commands live in form0-core; form0-cli is a thin layer over them (the typed
line, printing, files). They replace the prototype (`.local-test-harnesses/form0-command-first/`), which stays as the
reference until form0-cli covers it.

Order of work:

1. Record what the prototype does, to compare with. **Done.**
2. The plan commands in form0-core:
   - a. what the prototype does. **Done** (`46ba961`).
   - b. `set` and `reset`. **Done** (`0980bc6`).
   - c. `set_length` and `set_distance`. **Done** (`dadd120`).
   - d. short answers: alike changes counted, old and new values, an outline by default. **Done**
     (`6ed3356`).
   - e. remove a room or a floor, rooms from corners, `inspect problems`. **Done** (`d93d7a7`).
   - f. lengths with their unit. **Done** (`52bac39`).
3. form0-cli: `form0 form fill <schema>`, in five units (see "The form's commands").
   - a. the form's own fields, questions, `save`, `--open`. **Done** (`47abf41`, on `feat/form-fill`).
   - b. rows, also nested ones. **Done** (`6ccf5e2`, on `feat/form-fill`).
   - c. **Next:** the plan: core's commands, short ids, units. With a small addition in core (which unit the form shows for a field).
   - d. drafts (`save --draft`), and a warning when leaving with unsaved changes.
   - e. JSON Lines for scripts, with the prototype's walkthroughs as tests.
4. The prototype retires.
5. The missing plan commands (columns, beams, free walls, moving a corner; the list below).
6. **form0-core is released last** (2026-12-26, the user): the work above may still need changes in it. form0-cli can't ship
   `form fill` before that, since the released 0.11.0 has no plan editor.

Later: columns, beams and free walls (add, move, remove), moving a corner, pins, where a wall can be rejoined, the form's
session moved to form0-core, an AI mode.

## Decided (2026-12-26, with the user)

- **One `set` for every answer** of every element, by the names the form gives its fields, several in one edit; `reset` has
  an answer follow the floor's or the room's again. No command per field.
- **The canvas's ids.** A wall is a wall as one room sees it. A door or window has an id for each room that sees it
  (`<wall>:<opening>`) and one of its own, taken where the room makes no difference; where it does, the command refuses
  and gives the ids.
- **Offsets, left and right are as seen from the room.** A wall's `start` is its left end.
- **A shared wall follows the form's setting** when it goes away from its neighbour (`widen` by default: it gets
  thicker), with `shared_wall: move_wall` to move it whole.
- **The form's session stays in form0-cli** for now.
- Lengths are metres everywhere, also where the form shows millimetres.
- **Answers are short by default, and everything stays readable on request** (below).

## Units

`measurement_system` (`si` or `imperial`) is the form's, one for the whole form, not the BuildingPlanSection's.

- **A number is metres**, in any form, as the plan stores it, and answers give metres. `inspect fields` says `unit: 'm'`,
  and leaves out the unit the form's label shows (mm for a thickness, ft or in when imperial).
- **A text says its own unit**, in any form: `"4.2 m"`, `"420 cm"`, `"300 mm"`, `"12' 6\""`, `"12 ft 6 in"`, `"-30 cm"`. Every
  length a command takes, and every answer that is a measure of the plan (`commands/lengths.js`, on the canvas's parser).
  Rounded to the millimetre, or to the sixteenth of an inch. A text without a unit is refused, since "12" would be metres
  in one form and feet in another. An author's own number field takes numbers only.
- **Sentences** (refusals, questions, problems) are in the form's units: "2 m" or "6.56 ft".
- In form0-cli, agreed: what is typed without a unit is in the unit the form shows, and answers are printed in it.

**A bare 300 for a thickness is 300 metres**, while the form's own field is in millimetres (inches when imperial). Agreed
(2026-12-26): form0-cli reads a bare number as the field shows it (mm for a thickness, m for a length). Core sets no limit
to a thickness: any number would be arbitrary, and the answer shows it ("thickness 0.2 to 300").

## What a command answers

One shape for all: `status` (`applied`, `unchanged`, `refused`, `needs_answer`), `id` of what was made, `created`,
`changed` and `removed` by element, `issues`, one `question` with its choices, and the plan's `revision`. **Only what
changed, never the whole plan**, and short however large the plan is (`commands/answer-summary.js`):

- **What changed, before and after**: `what: [{ field: 'thickness', from: 0.2, to: 0.3 }]`. Shapes, places, lists and texts
  over 100 characters are only named (`{ field: 'corners' }`). A door's place is its `offset` in each room that sees it.
- **Alike elements are counted.** More than 8 of a kind become one entry: `{ kind: 'wall', count: 120, what }`, where each
  field has its values if they are the same for all, and a `count` if it changed in only some. More than 3 that changed
  exactly alike become one too, with their `ids`. An element the command names is always listed by itself.
- **A reason many elements share is said once**, with a `count`, and the elements if they are 8 or fewer. A wall in it has
  the id a command takes, not the inner one core uses.

What `inspect` reads, from little to much:

| | |
|---|---|
| nothing given | an `outline`: a floor's rooms with place, size and area, how many of the rest, and how many problems |
| an `element` | that element, with what is in it: a room with its walls, doors, columns |
| `what: fields` | what `set` takes on an element, with its answers |
| `what: problems` | what to fix before the plan is saved: all floors, or the floor or element given |
| `what: last` | all that the last command touched, one by one, with every id and value; reading doesn't change it |
| `what: plan` | a whole floor, with every element |

On a floor of 30 rooms and 120 walls, in characters of JSON:

| Answer | Before | Now |
|---|---|---|
| Name a room | 209 | 250 |
| Set the floor's clear height | 20,149 | 419 |
| Give the floor a lintel band | 23,959 | 381 |
| `inspect` with nothing given | 34,260 | 3,626 |
| A refused clear height (71 doors) | 25,180 | 327 |
| Remove the floor | | 317 |

`inspect problems` isn't counted: 71 problems are 24,534 characters, those of one room 1,513. The outline says how many.

Still to do, in form0-cli: **short ids** in the terminal and for an AI (`#12` for a uuid; core keeps the real ones), and the
same rules for the form's commands: the fields that changed, appeared or went; `inspect` by section or row.

## Commands so far

`inspect` (`outline`, `plan`, `floors`, `element`, `fields`, `problems`, `last`), `add_floor`, `add_room`, `add_door`,
`add_window`, `move_room`, `move_wall`, `resize_room`, `set`, `reset`, `set_length`, `set_distance`, `split_wall`,
`rejoin_wall`, `remove` (a floor, a room, a door, a window, a beam on a wall), `undo`, `redo`, `answer`. Their arguments
and texts are in `commands/definitions.js`, which a host's help and an AI's tools are made from.

- `set_length`: a wall's length, corner to corner inside the room. The left end stays, or the right one with `keep`, or when
  the other can't move. A wall that is only a part of its side of the room is refused, with the whole side's length;
  `whole_side` sets that one. Core has no way to type a part's own length (its split point doesn't move).
- `set_distance`: a door or window from its wall's left or right end, or from another door or window. The one named moves.

- `add_room`: a `rectangle`, or `corners` for any other shape, in order, either way round; the first one again at the end is
  taken as closing the outline. One of the two, never both.
- `remove`: a room goes with everything in it, but a wall shared with a neighbour stays the neighbour's, with its doors.
  Nothing asks first: the answer lists what went, and `undo` brings it back. What is open in the form (its entry, or one
  inside it) is refused until it is saved or cancelled, since the entry would be left about nothing.

## Differences from the prototype, on purpose

- An edit that would cut a door asks, as the canvas does, instead of refusing.
- Undo takes back the last edit, whichever floor it was on.
- A door or window with no offset goes in the middle of its wall.

All 55 recorded steps leave the same plans (`tests/building-plan-commands-prototype.test.js`).

## Known gaps

- A question in a Section its author hides can still be set: the plan's metadata has the fields, not their Sections.
- Core takes a negative interior wall thickness on a floor that no wall follows.
- Undo brings a removed room back with every answer, but its rows have new ids and lose what the host kept beside the
  answers (a creation date): core's undo, also on the canvas.
- Core takes a room 1 mm wide.
- After a split, a door may be seen on another wall of the room, so its `<wall>:<opening>` id changes; its own id stays.
- `set_length` and `set_distance` don't take free walls, columns or beams yet; core's `set_length` does.

## For form0-cli

- One list of commands for its help and completion: `BUILDING_PLAN_COMMANDS`, each argument with its type. It turns a typed
  line into `{ command, ...arguments }`, runs it, prints the answer, and does nothing else about the plan.
- Its own work: **short ids** (`#12` for a uuid), the form's units (above), and the form's commands (next section).
- **One plan editor for the whole plan.** The preview's session makes one per opened floor, and `createBuildingPlanCommands`
  expects one for all. The session gets a small addition: a whole-plan editor whose floors are written into the record.
  Tried in a script: works for a new record and a reopened one; not yet for writing into a session already going. Floors
  are then never opened as rows, so `scopeId` isn't needed.
- **`inspect problems` is about the plan's geometry**, and doesn't list the answers a plan still needs (14 in the try, while
  it said none). form0-cli joins it with the record's own check.
- form0-cli has form0-core 0.11.0 installed, without the plan's editor. To run on the local form0-core:
  `NODE_OPTIONS="--import .../form0-building-plan-20261102/s4/local-core.mjs"` (`CORE=` for another folder than the main one).
- `try-core-commands.mjs` shows one way to do the typed line, the short ids and the printing. A hand test, not a model.

## The form's commands (form0-cli)

Aligned with the user on 2026-12-26. Code in form0-cli, `src/form-fill/` (terminal in `src/commands/form-fill.js`), over the
preview's session.

**Text becomes data first.** `typed-line.js` turns a line into a plain command, `set count 2` into
`{ command: 'set', values: { count: 2 } }`; everything after that takes and gives plain data. A script, an app or an AI skips
the line. Nothing in the commands knows about the terminal, so they can move to core with the session.

| | |
|---|---|
| `inspect` | the fields visible now, a field, a section, a list, a row, `problems`, or `last` |
| `set` | one field with the rest of the line as typed, or several: `a=1 b="x y"` |
| `clear` | a field |
| `add_row` | to a list (`add row findings finding_count=2`); it opens, and is in the form after `save_row` |
| `open_row`, `save_row`, `cancel_row` | a row there already, by its id; saving and cancelling are about the innermost open one |
| `remove_row` | a row with those inside it, unless it is open |
| `answer` | the open question, with a text when it asks for one, or `cancel` |
| `save` | to a new file, or the one opened or saved before |

The answer has the plan's shape, with `shown` and `hidden` (fields that appeared or went), `notices` (the form's alerts),
`row` (the innermost open one) and `problems` (how many things stop that row from being saved, or the form when none is
open). A row is an element of its own: `{ kind: 'row', id, list, what }`.

- **A field's name says where it is**, since no name is used twice in a form: `set` answers the open row's fields and the
  form's alike. A row's field without its row open is refused.
- `inspect` with nothing given reads the open row, or the form; `inspect outline` always the form; a list gives its rows,
  each by the fields its author titles it by, or else its first three answers.
- A row inside another needs that one open. `cancel_row` also drops what was done to the rows inside.
- A removed row is listed with the answers it had, since no command brings it back.
- **Short ids are the terminal's** (`short-ids.js`): `#3`, numbered as they are first shown. Commands take the real ones. In
  unit c the plan's elements get theirs from the same numbers; `remove #3` then goes by what `#3` is.

Decided:

- **Wrong values.** A wrong type or an unknown choice is refused, and nothing in that command is set. A number out of its
  range is kept, with an issue, and stops the save.
- **Rows stay open until `save row`**, also when filled in one line.
- **`save` never writes over another file.** After `--open`, plain `save` goes back to that file; `save --draft` (unit d)
  keeps unfinished work.
- **Undo is for the plan only**, for now, and says what it took back.
- Several values are set one after the other, as a person would. A question stops there, and what wasn't set is said. With a
  question open, only `inspect` and `answer` run.

Found on the way:

- The session writes a reopened record as if it were new: its creation date, author, project and version went. form0-cli puts
  them back (`record-details.js`), also on its rows, and gives the record its form's id.
- The session has no value for a status nobody chose, but the record is saved with the first one, so that one is shown.
- A record made before the plan's current format isn't opened: core refuses it ("requires a versioned model identity").

- `preview` (`p`), as in the prototype: the form as its author made it, every field with its type, hidden ones too. The
  terminal's only, as `help` is.
- **The words are core's**: required, read-only, hidden, visible (2026-12-26, the user).

Left out for now: photos, videos, signatures, form links, rows without an id, sending to a connector.

Where it stands (2026-12-26):

- The words above and `preview` are in the `feat/form-fill` worktree, **not committed**: the whole suite has to pass first.
- `experiment/building-plan-model` (`99feb0c`) is merged into `feat/building-plan-commands`; core's tests not run since.
- Unit c is read up on, no code yet. To build:
  - in core, its own commit: `inspect fields` (and a refusal's `expected`) says which unit the form shows for a field, beside
    `unit: 'm'`. The host then adds it to a bare number (`300` becomes `300 mm`), which core reads already.
  - in the session, a file of its own: one plan editor for the whole plan, its floors written into the root record.
    `server/preview-events/editor.js` makes one for each opened floor. Not tried yet on a session already live.
  - in `src/form-fill/`: core's commands in the typed line, help, Tab and printing. Both sides have an `inspect` and an
    `answer`, so these go by what is named or which question is open.
  - `inspect problems` joined with the record's own check, since core's doesn't list required plan answers left empty.

## An AI that fills forms (form0-cli, later)

Agreed in the earlier notes (`reform-backend-nestjs/docs/building-plan-command-first-record-editing.md` and its next-chat
prompt), kept here from 2026-12-26. It comes after unit e, once a script has proved the commands.

Today `form0 ai` only changes **schemas**: it reads the authoring context, proposes a batch of changes, and a person applies
it (`src/ai/pi-session.js`, tools `form0_authoring_context` and `form0_propose_mutations`). That stays as it is. For records:

- **New tools beside those**, over these commands and the same session, made from their definitions (`FORM_COMMANDS`,
  `BUILDING_PLAN_COMMANDS`). Reuse the AI's session and providers, not the schema tools.
- **The AI sends and reads plain data**, never typed lines, terminal text or shell commands. The answers are the same data a
  script gets; the short lines on the screen are only the terminal's.
- It waits for each answer. **A question that needs a person goes to the person**, with its choices: the AI doesn't guess.
- **Saving stays a step of its own**, asked for explicitly.
- `preview` is for people. An AI reads the fields and their order through `inspect`.
- A picture of the plan only if reading it as data proves not enough.

To settle before it is switched on: **what of a record may go to a provider** (today a form can refuse the cloud or ask
first, `ai.allowCloud` and `requiresConsent`, but that is about its schema).

What it needs from the commands:

- [x] Commands and answers as plain data, apart from the terminal (units a and b).
- [ ] The plan's commands with the same shape (unit c), with short ids an AI can use too.
- [ ] JSON Lines, and the empty lists left out of an answer (unit e): a form's answers are short on the screen, but as data
      about as long as the prototype's (5,372 characters against 5,133 for 14 commands).
- [ ] Every field of the form as data, hidden ones too, with types and choices: `preview` has them only as lines.
- [ ] The commands' descriptions, which are in the locale files, given with their definitions.

## Trying it by hand

`node .local-test-harnesses/form0-command-first/try-core-commands.mjs` (beside the repositories) types the commands on the
local form0-core; `help` lists them, `--imperial` makes the form imperial. Nothing is saved.

The form's commands, from `.worktrees/form-fill/form0-cli`:
`NODE_OPTIONS="--import .../s4/local-core.mjs" node bin/form0.js form fill <schema> [--open <record>]`.
