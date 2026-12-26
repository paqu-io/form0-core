# The plan's commands

Where the commands for a form and its building plan stand, what was decided and what comes next. Kept up to date with
each unit. Branch `feat/building-plan-commands`, from `experiment/building-plan-model`; code in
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
   - f. lengths typed with their unit. **Agreed, next; see "Units".**
3. form0-cli: `form0 form fill <schema>`, with the form commands. Can't ship until form0-core is released.
4. The prototype retires.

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

`measurement_system` (`si` or `imperial`) is the form's, one for the whole form, not the BuildingPlanSection's. Now:

- A command takes and gives lengths as numbers of **metres**, in either system, as the plan stores them. `inspect fields`
  says `unit: 'm'`, and leaves out the unit the form's label shows (mm for a thickness, ft or in when imperial).
- **Sentences** (refusals, questions, problems) are in the form's units: "2 m" or "6.56 ft".

Agreed with the user (2026-12-26):

- In core, a length can also be a text **with its unit** (`"12' 6\""`, `"420 cm"`, `"300 mm"`), read by the canvas's own
  parser (`parseBuildingPlanLength`), so that nobody, an AI least of all, converts by hand. A bare number stays metres; a
  text without a unit is refused, since "12" would be metres in one form and feet in another.
- The parser reads feet and inches in an imperial form only, and rounds there to the sixteenth of an inch (420 cm becomes
  4.200525 m). To settle: whether a command reads both in any form, and rounds a metric length to the millimetre.
- In form0-cli, what is typed without a unit is in the form's (metres, or feet), and answers are printed in the form's.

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
- Form commands, for the form0-cli step: photos, videos, signatures, form links and the record's status have no command;
  dates, times and yes/no are untested; rows without an id can't be reached; an unfinished draft can't be saved and resumed.

## When this branch is merged

Only `package.json` conflicts with `experiment/building-plan-model` as of `851c95f` (both add tests to the same line).

## Trying it by hand

`node .local-test-harnesses/form0-command-first/try-core-commands.mjs` (beside the repositories) types the commands on this
branch's code; `help` lists them. Nothing is saved.
