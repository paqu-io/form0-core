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
   - d. remove a room or a floor, rooms from corners, `inspect problems`. **Next.**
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

## What a command answers

One shape for all: `status` (`applied`, `unchanged`, `refused`, `needs_answer`), `id` of what was made, `created`,
`changed` (with `what`) and `removed` by element, `issues`, one `question` with its choices, and the plan's `revision`.
**Only what changed, never the whole plan**; `inspect` reads the rest, when asked.

### Large plans: open

Measured on a floor of 30 rooms and 120 walls, in characters of JSON:

| Answer | Now | With short ids | Grouped, with short ids |
|---|---|---|---|
| Name a room | 209 | 175 | |
| Set the floor's clear height | 20,149 | 11,217 | 301 |
| Give the floor a lintel band | 23,959 | 13,849 | 281 |
| `inspect` the whole floor | 34,260 | 22,071 | outline: 1,937 |

An edit in one place stays small however large the plan is. What grows is an answer the whole floor follows, and
`inspect` of a whole floor. Recommended, not decided yet:

1. **Group** elements that changed the same way, past a handful: "120 walls: height". The full list, with ids, when asked.
2. **From and to** for what changed ("thickness 0.2 → 0.3"), so that nobody has to `inspect` after each edit.
3. **An outline by default** for `inspect` of a floor: its rooms with their sizes, and how many of the rest; everything only
   when asked, or one room at a time.
4. **Short ids** in the terminal and for an AI (`#12` for a uuid), made by form0-cli: core keeps the real ones.
5. The same for the form commands: the fields that changed, or appeared, or went; `inspect` by section or row.

## Commands so far

`inspect` (`floors`, `plan`, `element`, `fields`), `add_floor`, `add_room`, `add_door`, `add_window`, `move_room`,
`move_wall`, `resize_room`, `set`, `reset`, `set_length`, `set_distance`, `split_wall`, `rejoin_wall`, `remove` (a door, a
window, a beam on a wall), `undo`, `redo`, `answer`. Their arguments and texts are in `commands/definitions.js`, which a
host's help and an AI's tools are made from.

- `set_length`: a wall's length, corner to corner inside the room. The left end stays, or the right one with `keep`, or when
  the other can't move. A wall that is only a part of its side of the room is refused, with the whole side's length;
  `whole_side` sets that one. Core has no way to type a part's own length (its split point doesn't move).
- `set_distance`: a door or window from its wall's left or right end, or from another door or window. The one named moves.

## Differences from the prototype, on purpose

- An edit that would cut a door asks, as the canvas does, instead of refusing.
- Undo takes back the last edit, whichever floor it was on.
- A door or window with no offset goes in the middle of its wall.

All 55 recorded steps leave the same plans (`tests/building-plan-commands-prototype.test.js`).

## Known gaps

- A question in a Section its author hides can still be set: the plan's metadata has the fields, not their Sections.
- Core takes a negative interior wall thickness on a floor that no wall follows.
- After a split, a door may be seen on another wall of the room, so its `<wall>:<opening>` id changes; its own id stays.
- `set_length` and `set_distance` don't take free walls, columns or beams yet; core's `set_length` does.
- Form commands, for the form0-cli step: photos, videos, signatures, form links and the record's status have no command;
  dates, times and yes/no are untested; rows without an id can't be reached; an unfinished draft can't be saved and resumed.

## Trying it by hand

`node .local-test-harnesses/form0-command-first/try-core-commands.mjs` (beside the repositories) types the commands on this
branch's code; `help` lists them. Nothing is saved.
