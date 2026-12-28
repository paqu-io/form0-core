# The plan's commands

Where the commands for a form and its building plan stand, what was decided and what comes next. Kept up to date with
each unit. Work goes on in the worktrees of `feat/building-plan-commands` (form0-core) and `feat/form-fill` (form0-cli), and is
merged into `experiment/building-plan-model` of each. Code in `src/building-plan/commands/`, `src/form-session/` and
`src/form-commands/`.

## Direction

A person in a terminal, an app or an AI fills a form and draws its building plan by short commands, reads each answer, and
replies to the questions the engine asks. The commands live in form0-core; form0-cli is a thin layer over them (the typed
line, printing, files). They replace the prototype (`.local-test-harnesses/form0-command-first/`), whose walkthroughs are
now form0-cli's tests.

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
   - c. the plan: core's commands, short ids, units. **Done** (`79fb37e`, on `feat/form-fill`), with a small addition in core,
     `buildingPlanShownUnit` (`fdeeaca`).
     Then four small changes to how it is typed and read. **Done** (`da9da27`; see "Differences from the prototype").
   - d. drafts (`save --draft`), and a warning when leaving with unsaved changes. **Done** (`ad50d3c`, on
     `feat/form-fill`).
   - e. JSON Lines for scripts (`--jsonl`), and the prototype's walkthroughs as tests. **Done** (`877646e`, `cfe8422`, on
     `feat/form-fill`).
4. The prototype retires. **Done** (2026-12-26): its README says so and points to `form fill`; nothing was deleted.
5. The missing plan commands, in four units (see "Columns, beams, free walls and corners").
   - a. columns, and one `move` for a room or a column. **Done** (core `c26de56`, form0-cli `b7b7ae4`).
   - b. beams, in a room and on a wall. **Done** (core `a8f5e5c`, form0-cli `94635cd`).
   - c. free walls, with the two faults found. **Done** (core `7b77469`, `02c2732`, form0-cli `dc98761`).
   - d. moving a corner. **Done** (core `e2f220a`, form0-cli `e499145`).
   - The user's hand test of everything up to here passed on 2026-12-27 (`HAND-TEST-FORM-FILL.md`, all 14 steps).
6. **The form's session and commands move into form0-core** (agreed 2026-12-27; see "The form's session and commands in core").
   - a. the session. **Done** (core `5ee746c`, form0-cli `6747470`).
   - b. the form's commands and their sentences. **Done** (core `e20bc59`, form0-cli `c386aed`).
   - c. the big file split, with no other change. **Done** (core `4d29368`).
7. **Three additions** (agreed 2026-12-27):
   - a. **an author's own lists inside a plan** (a list of defects in a room); see "Rows of an author's own list". **Done** (core
     `982a31f`, form0-cli `03dccdc`), with the preview's fault.
   - b. **`draw`**: a floor, a room or a wall's front in characters; see "The plan in characters". **Done** (core `13ca85b`,
     form0-cli `d640806`).
   - c. **`Added` in place of `New`** in the terminal's answers: `undo` of a removal said `New` of what came back. **Done**
     (form0-cli `4d57f97`).
   - Checked on 2026-12-27: both full suites, and in a browser, a defect added to a room in the preview and still there after the
     saves. The user's hand test of a and b is to do (`HAND-TEST-FORM-FILL.md`, part 5).
8. The two branches are merged into `experiment/building-plan-model`, at the user's word (2026-12-27), core first, without waiting
   for the other chat's work on `derive/`: its uncommitted files stay as they are in the main folder. Only `package.json` was in
   both, for the list of tests, which now has both sides' (theirs still uncommitted).
9. **Next, in this order** (2026-12-27):
   - a. a list on a wall's side stopped the form from opening. **Done** (see "Rows of an author's own list");
   - b. `undo` only for what the canvas shows: the user's rule. The shape was approved on 2026-12-27. **Done** (see "Undo");
   - c. a number field's default of 0. **Done**, with its line for the release notes (see "For the release notes");
   - d. a Section with a condition inside a plan stopped the form from opening. **Done** (the user, 2026-12-27);
   - e. form0-cli's README and the public documents (form0-docs-zudoku), **after 10** (the user, 2026-12-27). The README is **done**
     (form0-cli `9b15235`). The public ones are **written**, on a branch that waits for the release (see "The public documents").
10. **An AI for the form and the plan, as the one for schemas, before the release** (the user, 2026-12-27; it was for later). See "An
   AI that fills forms": built, units 1 to 10, and tried by the user (2026-12-28: "everything works").
   - **Typed schema edits on core's operations**, as the schema AI's (asked by the user, 2026-12-27). See "Typed schema edits": its shape
     is agreed, and all six parts are built (2026-12-27). Tried by the user (2026-12-28).
11. **The second merge is prepared, and waits for the user's word** (2026-12-28), as other chats are still at work. See "The second merge".
12. **form0-core is released last** (2026-12-26, the user): the work above may still need changes in it. form0-cli can't ship
   `form fill` before that, since the released 0.11.0 has no plan editor.

Later: commands on a form that is open on the screen (see "The form's session and commands in core"), where a wall can be
rejoined, and what is in "Left out, to pick up later".

## Left out, to pick up later

Agreed with the user on 2026-12-27: none of these is in the coming release, and each can be added without changing the commands
there are.

- **Room objects**: core itself doesn't support them in full yet, so they wait for that.
- **Turning a column.**
- **Resizing a column from a side that stays**: its size, then `move`, does the same.
- **Snapping**: places are typed exactly.
- **Pins.**
- In the form: photos, videos, signatures, form links, rows without an id, sending to a connector, undo for the form's answers.

## Decided (2026-12-26, with the user)

- **One `set` for every answer** of every element, by the names the form gives its fields, several in one edit; `reset` has
  an answer follow the floor's or the room's again. No command per field.
- **The canvas's ids.** A wall is a wall as one room sees it. A door or window goes by its own id, which `add_door` and
  `add_window` answer with; it stays when its wall changes. On a wall two rooms share, what depends on the side it is seen
  from (its offset, how it opens, `set_distance` from the left or right end) needs the `room`: `set #7 door_offset 0.5 --room #2`.
  Without it the command is refused and gives the two rooms, rather than guess one. The canvas's id for a door seen from a
  room, `<wall>:<opening>`, is still taken, but works only until the wall changes (it was the answer's until 2026-12-26).
- **Offsets, left and right are as seen from the room.** A wall's `start` is its left end.
- **A shared wall follows the form's setting** when it goes away from its neighbour (`widen` by default: it gets
  thicker), with `shared_wall: move_wall` to move it whole.
- The form's session stayed in form0-cli until the commands were done, and moved to form0-core before the release (2026-12-27).
- Lengths are metres everywhere, also where the form shows millimetres.
- **Answers are short by default, and everything stays readable on request** (below).

## Units

`measurement_system` (`si` or `imperial`) is the form's, one for the whole form, not the BuildingPlanSection's.

- **A number is metres**, in any form, as the plan stores it, and answers give metres. `inspect fields` says `unit: 'm'`,
  and leaves out the unit the form's label shows (mm for a thickness, ft or in when imperial).
- **Which unit the form shows** is asked apart: `buildingPlanShownUnit(name, { kind, measurementSystem })` gives
  `{ unit, factor, decimals }` for a field, an argument or a value in an answer, or null for what isn't a measure
  (`commands/shown-units.js`). A host prints with it, and adds the unit to a bare number.
- **A text says its own unit**, in any form: `"4.2 m"`, `"420 cm"`, `"300 mm"`, `"12' 6\""`, `"12 ft 6 in"`, `"-30 cm"`. Every
  length a command takes, and every answer that is a measure of the plan (`commands/lengths.js`, on the canvas's parser).
  Rounded to the millimetre, or to the sixteenth of an inch. A text without a unit is refused, since "12" would be metres
  in one form and feet in another. An author's own number field takes numbers only.
- **Sentences** (refusals, questions, problems) are in the form's units: "2 m" or "6.56 ft".
- In form0-cli what is typed without a unit is in the unit the form shows (`300` for a thickness goes to core as `300 mm`),
  and answers are printed in it.

**A bare 300 for a thickness is 300 metres**, while the form's own field is in millimetres (inches when imperial). Agreed
(2026-12-26): form0-cli reads a bare number as the field shows it (mm for a thickness, m for a length). Core sets no limit
to a thickness: any number would be arbitrary, and the answer shows it ("thickness 0.2 to 300").

## What a command answers

One shape for all: `status` (`applied`, `unchanged`, `refused`, `needs_answer`), `id` of what was made, `created`,
`changed` and `removed` by element, `issues`, the `question` that is open with its choices (in every answer until it is
replied to, also after a wrong reply), and the plan's `revision`. **Only what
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

**Short ids** (`#12` for a uuid) are the terminal's, in form0-cli; core keeps the real ones. An AI may use them too, later.

## Commands so far

`inspect` (`outline`, `plan`, `floors`, `element`, `fields`, `problems`, `last`), `add_floor`, `add_room`, `add_door`,
`add_window`, `add_column`, `add_beam`, `add_wall_beam`, `add_free_wall`, `add_row`, `draw`, `move`, `move_end`, `move_wall`, `move_corner`, `resize_room`, `set`,
`reset`, `set_length`, `set_distance`, `split_wall`, `rejoin_wall`, `remove` (a floor, a room, a free wall, a door, a window, a
column, a beam, a row), `undo`, `redo`, `answer`. Their arguments and texts are in `commands/definitions.js` (`add-definitions.js` for
what adds), which a host's help and an AI's tools are made from.

- `set_length`: a wall's length, corner to corner inside the room. The left end stays, or the right one with `keep`, or when
  the other can't move. A wall that is only a part of its side of the room is refused, with the whole side's length;
  `whole_side` sets that one. Core has no way to type a part's own length (its split point doesn't move).
- `set_distance`: a door or window from its wall's left or right end, or from another door or window. The one named moves.

- `add_room`: a `rectangle`, or `corners` for any other shape, in order, either way round; the first one again at the end is
  taken as closing the outline. One of the two, never both.
- `remove`: a room goes with everything in it, but a wall shared with a neighbour stays the neighbour's, with its doors.
  Nothing asks first: the answer lists what went, and `undo` brings it back. What is open in the form (its entry, or one
  inside it) is refused until it is saved or cancelled, since the entry would be left about nothing.

## Rows of an author's own list

Agreed on 2026-12-27. A RepeatableSection in the `extra_elements` of a floor, a room, a wall, a door, a window, a column or a beam
is a list on that element, and its rows can have lists of their own.

- **`add_row` with the `element`** the list is on, or the row it is in: `add row defects #2 defect_note="Crack"`. The row is there at
  once, unlike one in a list of the form, which is open until `save row`. `undo` passes over it, as over a row of the form.
- The row has an id of its own, for `set`, `clear`, `inspect`, `remove` (and `remove row`). `open row` says that it needs no opening.
- `inspect` of an element or a row gives its `lists` with their rows, empty ones too; `inspect defects` all the rows of that list, on
  every floor, each with what it is on (`within`); `inspect plan` has them in `rows`.
- What a row still needs is in `inspect problems` with the row it is about, and stops the save as a room's own answers do.
- A row starts with its fields' defaults, and its answers keep the order of the form's fields (`7cd19c0`). An answer taken back
  stays so (core put the default back at the next edit).
- Changes, counts and what is removed are told as any element's, `{ kind: 'row', id, list }`.
- **A list on a wall is one for each side**, unless its author says `scope: 'physical_wall'` (2026-12-27). The wall has it twice, as its
  fields: `cracks` for the room's side and `cracks_outside` for the outside of an exterior wall, or a free wall's other side. On a wall
  between two rooms the second is refused and not listed. The fields of its rows have the same names in both; only the keys
  they are stored by differ, which stopped the form from opening ("BuildingPlan walls has two fields with the key …"). In events,
  where a name must be one field's, the outside's are `<name>_outside`. Their conditions read the outside's answers.
- On the screen, a session opens such a row as any other, and the plan takes it with what it is of (`open-plans.js`, `saving.js`,
  `row-actions.js`); before, the preview refused it. A door's lists are kept on the door, not on its copy in a room's wall.

Code: `commands/own-rows.js`, `row-operation.js`; in the form, `row-commands.js` and `plan-commands.js`.

## Undo

The user's rule (2026-12-27): a field of the form has no undo, and one an author adds to the plan should behave the same. Undo is for
changes made on the canvas, for the plan's own fields that change its geometry, and for adding and removing the plan's elements. It is
core's undo, so the canvas's in every host changes too. **Built on 2026-12-27**, in the shape the user approved.

- **What is in**: all that is drawn; the plan's own fields, with its names and labels (`room_name`, `door_label`: the canvas shows
  them); an author's field linked to one of the plan's measures (`building_plan: { property: 'wall_thickness', … }`), which moves
  walls; and one that the condition of such a link reads. With a thickness that applies only when `wet` is yes, answering `wet`
  moves walls too.
- **What is out**: an author's other fields, on every element, and the rows of an author's own lists. A row removed isn't brought back;
  the answer to `remove` has what it said.
- The name of the field tells, not the operation: on a wall, an author's note is written by `set_property`, as the plan's own fields are.
  The set is worked out once from the metadata (`authorAnswerNames`), and a session given none has everything in undo, as before.
- **Two lists** (`edit-history.js`). A log of everything in order, undo and redo included, which only an entry's Cancel reads: it gives
  back all that was done in the entry, answers too. And the steps, which only Undo and Redo read.
- **The plan is taken apart** (`author-answers.js`): the drawing, and the authors' answers by element. A step is taken back on the
  drawing, and the answers are put back as they are now. Those of an element that goes are kept with the step, so `redo` brings it
  back with its note, and its rows.
- An answer alone makes no step and leaves what there is to redo. An edit that does both (`set #7 door_width=1 door_note=x`) gives
  back only the drawing. Answers that drawing moved (a split copies them) go back with it.
- An edit in a door's row, or a column's, also writes down its measures as values. They repeat the geometry, so they are left out
  of the comparison and written again from it.
- **The answer says which command's edit it took**: `edit: 'add_window'`, and in the terminal `Undone: add window` before what
  changed; `redo` says `Redone`. An edit made on the canvas has no command, and nothing is said.
- The hosts only call undo and redo and read `canUndo` for their buttons: nothing to change in form0-react, form0-react-native or the
  preview.
- Tests: `building-plan-undo-answers.test.js`.

## The plan in characters

`draw` (2026-12-27): with no element, the floor from above; a room, by itself and larger; a wall, from inside its room, left to
right, with the whole side it is on. Reading only: it can be used while a question or a row is open, and isn't the `last` command.

    +---------DDDDDDDDDD----#3------------------------+
    |            #7                                   |
    |                                                 =
    |#6                 Kitchen #2                  #8=#4
    |                                                 =
    +-----------------------#5------------------------+

- `-`, `|`, `/` walls as their room has them (a shared one twice), `+` corners, `D` doors, `=` windows, `%` free walls, `@` columns,
  `~` beams. On a front, doors and windows are boxes. `symbols` in the answer has those in the drawing.
- **As large as fits** in 100 characters, or as many as the host says, and 40 lines: from 0.1 m for a character; a line is twice as
  high. `scale` says it. Exact measures are `inspect`'s.
- **Marks**: a script or an AI gets numbers, and `marks` says which element each is; a host with names of its own gives them
  (`markOf`; the terminal's `#3`). A mark goes on its element or beside it, inside the room; those without room are in `unmarked`.
- A floor of 32 rooms and 128 walls: 2,199 characters of drawing and 13,758 of marks, where `inspect plan` is 37,370.

Code: `commands/draw-plan.js`, `draw-floor.js`, `draw-front.js`, `drawing-marks.js`, `text-grid.js`.

## Differences from the prototype, on purpose

- An edit that would cut a door asks, as the canvas does, instead of refusing.
- Undo takes back the last edit of what is drawn, whichever floor it was on. An answer to a field of the author's own has none, nor
  has a field of the form (see "Undo").
- A door or window with no offset goes in the middle of its wall.

All 55 recorded steps leave the same plans (`tests/building-plan-commands-prototype.test.js`).

What is typed, compared on 2026-12-26 by typing the prototype's lines into `form fill`. The same: `add floor`,
`add room --rect`, `move room`, `inspect plan`, `inspect floors`, `add/save/cancel row`, `undo`, `redo`, `save --to`, `preview`.

| Prototype | `form fill` | Why |
|---|---|---|
| `add door --face <face-id>` | `add door #5` or `--wall #5` | a wall's id is already the wall as one room sees it, the prototype's face |
| `set wall-thickness --face <id> --to 0.25`, `edit door <id> --width 0.8`, `set lintel 2.1` | `set #5 wall_thickness 250`, `set #7 door_width 0.8`, `set #1 floor_lintel_band=yes …` | one `set`, by the form's field names |
| `remove door <id>` | `remove #7` | the id says what it is |
| `select floor <id>` | `--floor #1`, only when there are several | no selected floor to forget about |
| `set row.finding_title x` | `set finding_title x` | no name is used twice in a form |
| `answer <request-id> office`, `cancel question <id>` | `answer office`, `answer cancel` | one question is open at a time |
| `inspect field x`, `inspect room <id>`, `inspect rows findings` | `inspect x`, `inspect #2`, `inspect findings` | the name or id says what it is |
| `--offset` on the wall's axis, a door 0.5 m from its start | from the left end as the room sees it, in the middle if not given | |
| metres | the unit the form shows | |

Added after this comparison (agreed 2026-12-26):

- `inspect doors`, `rooms`, `walls`, `windows`: one kind, of every floor, or of the floor, room or wall named. Typed, a list or
  field of the form with that name comes first (`inspect --what rooms` for the plan's). Columns and beams come with their
  commands.
- What an id is of can be typed before it, as the answers show it: `remove door #7`, `inspect room #2`, `open findings #3`. If
  it is something else, nothing is done.
- A flag a command doesn't take is refused with those it takes.
- The form opens in short: a line for each section, list and plan. `inspect` has the fields. `preview` stays apart: how the form
  is made, not what is answered.

## Columns, beams, free walls and corners (agreed 2026-12-26)

| Typed | What it does |
|---|---|
| `add column #2 --at 2 1.5 --width 0.4 --depth 0.3` | by its centre, 0.3 × 0.3 m if no size is given |
| `add column --wall #4 --offset 1` | flush against a wall, placed as a door |
| `add beam #2 --start 0 2 --end 5 2` | a beam across a room |
| `add wall beam #4` | along the whole wall, unless given `--offset` and `--length` |
| `add free wall #2 --start 3 0 --end 3 2` | a wall inside a room |
| `move column #9 0.5 0` | a column, a beam, a free wall or a room, along x and y; a column also takes `--to` |
| `move corner #4 right --by 0 0.5` | a room's corner, or `--to 5 4` |
| `move end #8 end --by 0.3 0` | one end of a free wall or a beam; at a split, it bends the wall |

- **One `move`** replaces `move_room` (typed the same). `move_wall` stays for a room's own walls.
- **A corner is named by a wall and its end** (`#4 right`), ids already shown: corners of their own would lengthen every room.
  Either of the two walls that meet there does. Where a wall is split, the point bends it. Where a neighbour's wall only touches
  this one there is no corner, and `move_corner` is refused (`no_corner`); the canvas offers none there either.
- **Free walls and beams have a `start` and an `end`**: left and right depend on the side they are seen from.
- `set_length` also takes free walls and beams; `set_distance` a column, a beam or a free wall, from a wall; `remove` them all.
- They go where they are told, with none of the canvas's pulls. Core says whether one fits.
- `set_distance` of a column works its move out here, straight away from the wall: core's own `set_length` takes only the nearer
  wall on each axis. A column's `depth` is along y, its `width` along x.
- **An end that rests on a wall, or on another beam, stays on it** (a beam's, a free wall's). With both ends resting,
  `set_length` is refused. `set_distance` from a wall alongside moves it whole, its ends sliding on what they rest on; from
  a wall it runs to, only its nearer end moves when the other rests on something.
- `set_length` names what it changes `element` (it was `wall`): it takes more than walls now. Typed as before.
- `inspect beams` lists those on the walls too; a wall lists its own.
- **A free wall's kind is `free_wall`** in answers, though it is listed with its room's walls (`free`). A door on one is measured
  from its `start` or `end`, also where the wall is split or bent, which core's own typed lengths don't do.
- **Bent, its two parts end where their middle lines meet**, as the canvas's handle: that is the point `move_end` was given.
  Their `length` stays the form's `wall_length`, which stops a few centimetres short of it.
- What is given to the wrong command is refused with the one that does it (`use`): `move` of a room's wall, `move_wall` of a free
  one. The terminal reads `move wall #7 0.5 0` as `move` when `#7` is free.
- In what an edit changed, a difference under a millionth is rounding and isn't told. A room's wall moved at one end says where
  that end was and is; moved whole, its other changes say enough.
- Found with them, and fixed for the canvas too: on a slanted free wall just split, the split's handle could be centimetres away
  (`7b77469`).
- What was left out is in "Left out, to pick up later".

## Known gaps

- An author's field with a default is told as changed from nothing the first time it is set (`none → 2`), though `inspect fields`
  shows its default (`0`).
- An author's number out of its range is refused on the plan without saying the range; in the form it is kept, with an issue.
- A question in a Section its author hides can still be set: the plan's metadata has the fields, not their Sections.
- Core takes a negative interior wall thickness on a floor that no wall follows.
- **A wall split, answered, then joined again by `undo`** has the answer it had before the split if the part answered was the one that
  goes, and the new one if it was the one that stays; which goes is core's own matter. `redo` brings both back.
- Undo brings a removed room back with every answer, but its rows have new ids and lose what the host kept beside the
  answers (a creation date): core's undo, also on the canvas.
- Core takes a room 1 mm wide.
- **A corner's move can crash in core** ("Cannot read properties of undefined (reading 'edges')", `invalid_operation`; the plan
  stays as it was): rare, where the walls of two rooms meet and are split, on the canvas too. The move drops an edge it had just
  made, and `anchorNewEdges` (`derive/run-edits.js`) then looks for its line. To fix with the work on corners going on in
  `derive/`: leave out the additions whose edge is gone, as `settleBareStretches` does. With only that look-up guarded, the one
  plan that crashed (in some 2,000 random corner moves) came out sound. Four stored results of `tests/geometry` are
  refused with the same code (`refused.txt`, `pairs/answers-square`), maybe for this, and would change.
- **A free wall split, with one part removed:** what is left still counts as split, on the canvas too. It moves sideways, but
  can't be lengthened, turned or given a length. Removing it and drawing it again does. To fix in core
  (`derive/partition-commands.js`), once the other work on `derive/` is in.

**Not a gap** (the user, 2026-12-27): a condition on a wall or a door can't read its room's answers. It is core's rule for every
repeatable section, plan or not: a row reads itself, the rows it is in and the form, never a list beside it or inside it
(form0-docs-zudoku, `core/engine/parent-child-scopes`). Walls, with their doors, are stored under the floor, beside the rooms, since a
wall can be of two. Columns and beams are in a room, and read it. Nothing to change.

## For the release notes

What changes for forms that exist, besides what is new:

- **A number field with a default of 0 starts with 0** (form0-core). It started empty, in any form. A condition "equal to 0" is met from
  the start, a required field no longer asks for an answer, and a calculation reads 0 in place of nothing. A record saved with the
  field empty stays empty; one saved before the field was in the form gets the 0, as it gets any other default. To have it start
  empty, set `default_value` to `null`. form0-cli's Form.io import writes such defaults. It goes in the public upgrade notes too
  (`form0-docs-zudoku/pages/getting-started/upgrade-notes.mdx`), with the release's number and date.
- **`getFormAICloudPolicy` sees every field of a form** (form0-core): `allowCloud: false` and `requiresConsent` on a question added inside a
  plan, on the status field or on a title field were passed over, so `form0 ai` could send such a form to a cloud provider.
- **A list on a wall, one for each side, no longer stops the form from opening** (form0-core).
- **A Section inside a plan can be shown by an answer in the plan** (form0-core). Such a form didn't open.
- **The plan's Undo passes over the answers to an author's own questions** (form0-core, so on the canvas in every host): it takes back
  what is drawn and the plan's own fields. Cancel in an entry still gives back everything done in it.

- **A room added or moved with `attach` can touch its neighbour** (form0-core): it was refused as too close.
- **A calculation inside a plan can sum a list added there** (form0-core): `REPEATABLESUM` and `REPEATABLEVALUES` came to nothing.
- **`applyFormMutationBatch` and `validateFormAuthoringSchema` look inside building plans** (form0-core): a form whose plan doesn't open, or
  with a broken calculation in it, is no longer called valid; renaming and removing a field see what reads it there.
- **New for hosts and for the schema AI** (form0-core): `applyFormMutationBatch` edits one question inside a building plan (`planNode`), an
  element's settings (`updatePlanNode`), and takes attributes out of a field (`remove`).
- **A renamed field keeps its `key`** (form0-core's `updateField`, so `form0 ai`; and form0-cli's `schema edit`). It got a new one, and records
  saved before lost their answer to it. Its answer lists what a rename changed, and warns of an old name left in the events.
- **`schema edit`** (form0-cli) no longer saves an edit that brings an error, nor removes a field that something reads; renaming a field changes the
  calculations and events that read it, after showing them; `inside` puts a field at the end of a section.
- **In `form0 ai`** (form0-cli): a request pasted in several lines is sent as one, after Enter; the AI no longer answers its own proposal with
  "No new changes were requested"; `/preview` shows the questions added inside a building plan.

## For form0-cli

- One list of commands for its help and completion: `BUILDING_PLAN_COMMANDS`, each argument with its type. It turns a typed
  line into `{ command, ...arguments }`, runs it, prints the answer, and does nothing else about the plan.
- Its own work: **short ids** (`#12` for a uuid), the form's units (above), and the form's commands (next section).
- **One plan editor for the whole plan** (`src/form-session/whole-plan.js`, in core since 2026-12-27). The preview's session makes one per opened
  floor, and `createBuildingPlanCommands` expects one for all. Its floors are written into the record after each edit, and
  it is opened again if something else wrote them. Floors are never opened as rows, so `scopeId` isn't needed.
- **`inspect problems` is about the plan's geometry**, and doesn't list the answers a plan still needs (14 in the try, while
  it said none). form0-cli joins it with the record's own check.
- form0-cli has form0-core 0.11.0 installed, without the plan's editor. To run on the local form0-core:
  `NODE_OPTIONS="--import .../form0-building-plan-20261102/s4/local-core.mjs"` (`CORE=` for another folder than the main one).
- `try-core-commands.mjs` shows one way to do the typed line, the short ids and the printing. A hand test, not a model.

## The form's commands (form0-cli)

Aligned with the user on 2026-12-26. Written in form0-cli, over the preview's session; since 2026-12-27 the commands are in core
(`src/form-commands/`), and what is the terminal's is in form0-cli (`src/form-fill/`, `src/commands/form-fill.js`).

**Text becomes data first.** `typed-line.js` turns a line into a plain command, `set count 2` into
`{ command: 'set', values: { count: 2 } }`; everything after that takes and gives plain data. A script, an app or an AI skips
the line. Nothing in the commands knows about the terminal, so they could move to core with the session.

| | |
|---|---|
| `inspect` | the fields visible now, a field, a section, a list, a row, `problems`, or `last` |
| `set` | one field with the rest of the line as typed, or several: `a=1 b="x y"` |
| `clear` | a field |
| `add_row` | to a list (`add row findings finding_count=2`); it opens, and is in the form after `save_row` |
| `open_row`, `save_row`, `cancel_row` | a row there already, by its id; saving and cancelling are about the innermost open one |
| `remove_row` | a row with those inside it, unless it is open |
| `answer` | the open question, with a text when it asks for one, or `cancel` |
| `save` | to a new file, or the one opened or saved before; with `draft`, unfinished work |

The answer has the plan's shape, with `shown` and `hidden` (fields that appeared or went), `notices` (the form's alerts),
`row` (the innermost open one) and `problems` (how many things stop that row from being saved, or the form when none is
open). A row is an element of its own: `{ kind: 'row', id, list, what }`.

- **A field's name says where it is**, since no name is used twice in a form: `set` answers the open row's fields and the
  form's alike. A row's field without its row open is refused.
- `inspect` with nothing given reads the open row, or the form; `inspect outline` always the form; a list gives its rows,
  each by the fields its author titles it by, or else its first three answers.
- A row inside another needs that one open. `cancel_row` also drops what was done to the rows inside.
- A removed row is listed with the answers it had, since no command brings it back.
- **Short ids are the terminal's** (`short-ids.js`): `#3`, numbered as they are first shown. Commands take the real ones. The
  plan's elements get theirs from the same numbers, so `remove #3` goes by what `#3` is. A door has one number; as a wall
  sees it, it is `#3:#9`.

Decided:

- **Wrong values.** A wrong type or an unknown choice is refused, and nothing in that command is set. A number out of its
  range is kept, with an issue, and stops the save.
- **Rows stay open until `save row`**, also when filled in one line.
- **`save` never writes over another file.** After `--open`, plain `save` goes back to that file; `save --draft`
  keeps unfinished work (below).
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

### The plan in the form (unit c)

Core's commands run beside the form's own, in the same session, and answer in the same shape. After an edit of the plan,
what it changed in the form (a calculated field, a section that appeared) follows in the same answer.

- `inspect`, `set` and `clear` are **one command each**, for the form and the plan: `set notes x` is the form's,
  `set #3 wall_thickness 300` the plan's. `clear` is core's `set` with nothing.
- **`problems` counts both**: the answers the record still needs, and what core finds wrong in the drawing. `inspect problems
  #3` gives those of an element with what is in it. The same field left empty on many elements is one line.
- **`save` is refused while the drawing has problems**, as Save on the web's floor is. The record's own check doesn't look at
  them.
- A question from the plan holds the form's commands too, until it is answered.
- The plan is drawn with a row open too. A plan that is read-only or hidden refuses its edits.
- `undo` takes back the last edit of the plan, also when something in the form was answered since, and after a save. What was
  drawn before the record was opened isn't undone.
- **In the terminal**: `add room --rect 0 0 5 4`, `--corners 0,0 6,0 6,4`, `move wall #4 0.5`, `set length #3 4.2`,
  `set distance #9 left 0.5 --room #2`. An id exists once it has been shown, so a reopened record starts with `inspect plan`.

Found on the way, fixed in core: a wrong reply said no question was open; an emptied wall label was not told, since the wall
goes by the same name; a room placed too near another was refused by the name and id it would have had ("would run into Room
2"), and is now refused about the other room's wall. Rooms are measured inside, so the next one starts a wall's thickness
further (5.2 after a room of 5 m).

Known gaps:

- Only the form's first plan at its root: not a second one, nor one inside a row.
- Events an author puts on the plan's own fields (on a floor's change, for example) don't run for edits by commands.
- Core's descriptions of its commands are in English only, so `help` has them so in every language.
- What core only names as changed is printed with its inner name: `wall #4 W2: sharedWith`, `door #7 Door 1: sides`, when a room is
  put beside another.
- Each plan command checks the whole form again: about 0.02 s on an empty plan, 0.12 s with 8 rooms.

### Drafts and leaving (unit d)

- **`save --draft [file]`**, or `save draft`, saves whatever is left to fix, in the form or in the drawing. The file has the same shape as a
  finished record's, with `draft: true`, so `--open` takes both. The browser's preview prepares a draft as raw values
  instead, and still does; `--open` takes those too.
- A plain `save` later checks the form as always, and makes the draft a finished record: the same file, id and creation
  date.
- **A draft never replaces a finished record**: it asks for a file of its own.
- A row still open is saved or cancelled first, since the session can't keep it. A row in the form was checked by `save row`.
- The form's events run as for any save, with `isDraft`. If the form's own code fails, the draft isn't saved.
- **Leaving with unsaved changes** warns once. `exit`, Ctrl+D and Ctrl+C right after it leave; any other command in between, and
  it warns again. Piped lines just end, with a line saying that the last changes weren't saved.
- Unsaved is what differs from when the form was opened or last saved: answers, rows (an open one too) and the plan. What was
  undone or answered back isn't a change.

Agreed (2026-12-26): `save draft` is `save --draft`, since `save row` is typed that way (a file of that name: `save --to draft`);
and after a draft of a finished record, plain `save` goes to the draft's file, the last one saved to.

### JSON Lines for scripts (unit e)

`form0 form fill <schema> --jsonl [--open <record>]`: a command as JSON on each line, one line back for each, in order. Code in
`json-lines.js`, over the same commands as the terminal.

```
→ {"command":"set","values":{"survey_reference":"0012"}}
← {"command":"set","status":"applied","problems":1,"changed":[{"kind":"form","what":[{"field":"survey_reference","from":null,"to":"0012"}]}]}
```

- The first line back is the form as it opens. The last one, after `exit` or the end of the input, has `unsavedChanges`.
- **Empty parts are left out** (agreed), of the lines only: a script takes a missing list as empty. `status` and `problems`
  are always there, and so is what `inspect` was asked for, empty or not.
- **Ids are the record's own** (agreed), not `#3`: they are the same after saving and opening again.
- **Exit code** (agreed): 1 when the form can't open (its only line says why) or when changes are lost, otherwise 0. A
  refused command doesn't change it.
- A line that isn't JSON (`not_json`) or has no command (`no_command`) is refused, and the next one is read.
- `{"command":"help"}` gives the commands with what they take, and how a value of each type is written. The form's commands
  have their descriptions in their definitions now, in English as core's; the locale files keep how they are typed.
- Only JSON goes to the standard output; the reason a form can't open also goes to the error output, to read.

The prototype's walkthroughs are tests (`form-fill-walkthroughs.test.js`, `form-fill-walkthroughs-plan.test.js`), on its two forms.
Each takes every id from an answer, as a script would.

Found by them: `add_door` and `add_window` answered with the id of the wall they were added to, which stopped working when that
wall changed. **Changed with the user** (core `5d19c96`, form0-cli `9e40a89`): they answer with the door's own id, and `room` says from where it is seen (see
"Decided"). `set`, `clear`, `set_distance` and `inspect fields` take it. Given where it means nothing, `room` is refused, and so
is `anchor` for the form's own fields, which was passed over before.

Where it stands (2026-12-26):

- Units a to e, the words above, `preview` and the four changes are committed on `feat/form-fill` (`47abf41`, `6ccf5e2`,
  `d0c16c4`, `79fb37e`, `da9da27`, `ad50d3c`, `877646e`, `cfe8422`), and the room of a door (`9e40a89`; core `5d19c96`).
- All of it tried by hand by the user (2026-12-27), with the steps in
  `.local-test-harnesses/form0-command-first/HAND-TEST-FORM-FILL.md`, beside the repositories.
- Whole suites, after the move to core (2026-12-27): core 1655 of 1655, and its other files; form0-cli 421 of 423 (its tests of
  the commands are core's now), the two being the lockfile checks that fail on the worktree's linked `node_modules`. The preview
  driven in a browser, before and after: the same.
- `experiment/building-plan-model` (`ae594c1`) is merged into `feat/building-plan-commands` (`9c7f858`). Nothing is pushed or
  merged back.

## The form's session and commands in core

Agreed and done on 2026-12-27, before the release, so that an app or an AI can fill a form without form0-cli.

| In core | What it is |
|---|---|
| `src/form-session/` | A record being edited: its rows and drafts, events and questions, its plan, the checks before a save, the saved record. The preview's server had it before. |
| `form0-core/session` | That, for a host that shows a form (`createRecordEditor`, `serializeRecord`, `restoreRecord`, `createEventSession` and others). |
| `createFormSession` | One form being filled in without a screen, over the same. |
| `src/form-commands/` | The form's commands, with the plan's: `createFormCommands`, `FORM_COMMANDS`, `describeFormCommands`. |

- **Nothing of Node's is in it**, since it is to run in browsers and on phones: no `node:` module, `Buffer` or `process`.
- **The commands take a session**, `createFormSession`'s or one with the same functions, so an app can later hand them the form it
  shows.
- **A host stores the record** (`store`): `write` keeps it, `place` says where it goes and can refuse, `takes` is what `save` takes
  for that. form0-cli's has the file (`--to`).
- **An issue is a code and what it is about** until it goes out in an answer, where it gets its sentence in the host's language
  (`refusals.js`, `issue-texts.js`: English, French, Italian, Spanish). The terminal keeps the sentences about lines and files.
- **How a command is typed is the terminal's** (`typed-definitions.js`: what can stand in its place, `save draft`), and isn't in
  the definitions any more.
- form0-cli keeps the typed line, short ids, printing, Tab, help, files and JSON Lines; its preview server keeps the sessions' ids
  and order, replays and time limits (`session-manager.js`).
- Two sentences changed, both only in JSON Lines: `save` says it saves, without "to a file", and an unknown command isn't told to
  type `help` (the terminal still says so).
- form0-cli needs a core with `form0-core/session`: the two branches are merged and released together, core first.

**Left for later**, apart from this:

- `record-coordinator.js` and `event-session.js` (`managed-events.js` there) are also in form0-react and form0-react-native, nearly
  the same: 27 and 91 lines apart for the first. They change to core's when the work going on there is in.
- **Commands on the form open on the screen** (asked by the user on 2026-12-27). form0-react and form0-react-native keep the answers,
  the open rows, the questions and the plan in `form-renderer.jsx`. They need a small connection, so that commands read that form,
  set a field, open and save a row, answer a question and edit the plan, and it shows. Only for commands or an AI inside an
  app; the release doesn't need it. After the phone work on `feat/building-plan-mobile` is committed, form0-react first.
- `event-session.js` (572 lines) and `record-coordinator.js` (530) are still long; they stay alike in the three packages until those
  share them.

## An AI that fills forms (form0-cli, before the release)

Agreed in the earlier notes (`reform-backend-nestjs/docs/building-plan-command-first-record-editing.md` and its next-chat
prompt), kept here from 2026-12-26. The user wants it before the release (2026-12-27), for the plan's geometry and the form's answers.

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

**The approach, agreed with the user on 2026-12-27** (it replaces a line that starts with `ai` in `form fill`, "not very first class"):

- **`form0 ai` is the one place for natural language.** Plain text is a request, commands start with `/`, as today. What is new is what
  one works on: the schema, or a record of it.
- **`/fill [record]`** opens a new or a saved record of the form one is working on, `/schema` goes back; the record stays open. The switch
  is the person's, never the AI's guess: "add a phone number" can be a field or an answer, and it is the point from which people's
  answers can go to a provider.
- **After `/apply` the record is opened again on the changed form.** How: see "How the record goes on after `/apply`".
- **While filling, the typed commands work with a `/`** (`/set #3 wall_thickness 300`, `/draw`, `/save`), on the same record and with the
  same short ids. Each command the AI gives is shown with its answer, as if typed.
- **`/undo` while filling follows the rule in "Undo"**: only what is drawn, never an answer. (Until 2026-12-27 this line said that it takes
  back the whole request, the form's answers too, which went against that rule.) What it does for a request is agreed below.
- **One tool, `form0_form_command`**, which takes one command as data and gives its answer without its empty parts. The commands are
  described once, in the instructions (`describeFormCommands`: 32 commands, 15,720 characters, about 4,000 tokens). The AI has the
  tools of what one works on, not both.
- **The AI can't save**: nothing is in a file until the person says `/save`, as nothing of a schema is until `/apply`. A question of the
  plan or the form goes to the person.
- **What goes to a provider**: the form's questions, and the answers the AI reads or is given with a command's answer, not the whole
  record with each request. Never photos, signatures, or what the host keeps beside the answers (author, project, dates).
- **Consent is always asked for a cloud provider at `/fill`**, once for each session and provider, also when the form doesn't say
  `requiresConsent`: a schema is its author's, a record can be about other people. `allowCloud: false` on the form or on any field blocks
  the cloud, as for schemas; a local model (Ollama) always works.
- **The conversation while filling is another one, and isn't kept on disk** (Pi's `SessionManager.inMemory`), since it holds answers.
- **The names of the operations stay** (`addField`, `add_room`): only the AI sees them, and the schema's are published in form0-core
  (`applyFormMutationBatch`, `getFormAuthoringContext`). What is made alike is how it behaves: nothing in a file until said, `/undo`,
  and how changes and refusals are shown.

**Found on 2026-12-27, before the first unit** (`checks-2026-12-27/snapshot-events.mjs`, `cloud-policy-plan.mjs`):

- **A record can't be put back by a draft and a new session without running the form's own code**: the draft runs `save-record` (its alert
  shows, its question opens, a field it sets is set), and opening it again runs `edit-record`, which can change an answer. No longer
  needed for `/undo`, and since unit 10 not for `/apply` either: the session goes on with the answers themselves.
- **A field an author adds inside a plan can't block the cloud**: `getFormAICloudPolicy` doesn't look in `node_overrides`, so its
  `allowCloud: false` and `requiresConsent` are passed over on the form as authored, which is what the schema AI asks about today. On the
  expanded form it is seen.

**Agreed with the user on 2026-12-27:**

- **Prompts**: what one works on, then `ai`: `form0(schema)>`, `form0(fill)>`, `form0(schema,ai)>`, `form0(fill,ai)>`; `server` stays first,
  `busy` last. An open row follows: `form0(fill,ai) rooms #1>`. `ai` typed in either typed mode turns the AI on there; `/exit` goes back to
  where `ai` was typed.
- **A typed `fill [record]` in the shell**, with the commands of `form0 form fill`, over the same code.
- **Names in both sets**: `/clear <field>` empties a field and `/new` starts a conversation (while filling none is stored); `/cancel` stops
  the AI, `/cancel row` cancels a row; `/preview`, `/help` and `/exit` are about what one works on; `/save` is only for a record, `/apply`
  only for a schema.
- **The cloud policy sees a plan's own fields**, fixed in core first.
- **`ai-manager.js` is split.**
- **`/undo` is the plan's undo, as in typed `fill` and on the canvas.** After a request, one `/undo` takes back all that the request drew, and
  `/redo` draws it again; its answers stay, and are listed with what they were before. Tried (`checks-2026-12-27/request-drawing-undone.mjs`):
  the plan's own undo, once for each command that drew, gives the same drawing, with the form's answer and the author's question kept. It
  works with a row open (`undo-row-open.mjs`), and no load or save event runs. No copy of the record is needed.
- **A row the AI wants to remove from a list of the form, or of an author's in the plan, is confirmed by the person**, since nothing brings it
  back. It is no rule for the AI alone: form0-react and form0-react-native ask a person the same ("Remove this entry?", "This cannot be
  undone."). Core removes without asking, so asking is the host's. The browser's preview and the typed `remove` don't ask.
- **`save`, `answer`, `undo` and `redo` aren't open to the AI**: the program refuses them, not only the instructions. Saving is the person's,
  a question goes to the person, and undo could take back what the person drew; the AI corrects itself with `move`, `set` or `remove`.
- **`/fill` opens the form as last applied**, not with a proposal still pending.

**The rule behind these** (the user, 2026-12-27): the AI is aligned to what core allows, not the other way around, unless there is a fault to
fix, something to improve (consistency, the approach) or a new feature that is needed. So it starts from what a person can do with the same
commands.

**Units.** Each is one commit, with its tests; those of form0-cli on `feat/form-fill`.

- Core: (1) the cloud policy sees a plan's own fields, and the status and title fields, which were passed over too: **done** (`e9efda1`).
  (2) `undoSteps`, how many edits `undo` can take back: **done** (`5cd08da`).
- form0-cli, no change in behaviour: (3) providers, model, sign-in and consent out of `pi-session.js`: **done** (`3dfc5dc`). (4) `ai-manager.js`
  split: **done** (`2bb7f23`). (5) filling a record out of `form-fill.js`, for its three hosts (`src/form-fill/typed-form.js`): **done** (`5d2ece2`).
- (6) The prompts, `fill` in the shell, `ai` from both typed modes: **done** (`c8efebe`).
- (7) The tool and its instructions, tried with a scripted model: **done** (`7632232`).
- (8) `/fill`, `/schema`, consent, questions, `/cancel`: **done** (`79dbe53`).
- (9) `/undo` and `/redo` for a request: **done** (`6443de6`).
- (10) The record goes on after `/apply`: **done** (`5701ef0`), with three additions in core (`4ab2de0`, `f89b7c0`, `9671b25`).
- (11) The user's trial with a real model: **done once** (2026-12-27, `HAND-TEST-AI.md`, `ai-shell.sh`). What it found is below, all
  fixed the same day.

**How the record goes on after `/apply`** (unit 10):

- **No draft and no save**: `createFormSession` takes `state`, the answers and rows of the session before, so the form's `save-record` doesn't
  run and a row can be open. The form opens as one that is there: `load-record` and `edit-record` run, and what they change is told.
  `record`, what was last saved, is given too: otherwise what a row says of itself (who made it, when) would be lost.
- **It is told what goes**: each answer whose question is gone, in the form, its rows and the plan. A row in the session keeps such an answer
  until it is saved, and the file then doesn't have it, so the two forms are compared (`left-behind.js`), not the data. In the plan an answer
  is known by where it is stored (`plan.answerNameOf`): a floor and a room can each have a `note`, and a wall's sides keep copies.
- **Still unsaved**: `createFormCommands` takes `hasUnsaved`, or closing would lose the record without a word.
- **An answer that no longer fits** its question (another type, a choice that is gone) stays, counts as a thing to fix and stops the save.
  Core did that already.
- An open row is in the form as it was, no longer open; an open question is dropped without an answer; `/undo` starts over; the
  conversation starts over, since the instructions describe the form. Short ids and the file stay.
- **If the changed form can't be opened, the record stays on the form as it was**, and `/fill` tries again.

**What the trial found** (2026-12-27, openai/gpt-6-luna; the record and the form are in `out/ai-1227-213417`). As designed: consent once, the
form's question, `/undo` and `/redo` for a request, the row that was kept, no save by the AI, the record after `/apply`; nothing of the filling
conversation is on disk. The model gave 29 commands, 6 refused, each because of what core or the instructions say:

- **Core, a fault: `add_room` with `attach` refuses a room that touches its neighbour** (a gap of 0), though 0.05 to 0.45 m is seated and the
  description says "within 0.25 m". `seatRoom` skips a gap of 0 (`derive/seating.js`). "To its right" is naturally 5 + 0. 2 refusals.
- **`inspect` with `what: fields` and a list of the form** says "Nothing in the plan has the id findings." 2 refusals.
- **`add_row` for a list inside an open row**, given the row as `element`: "This command doesn't take element", and not what to do.
- **`add_room` takes only `room_name`**, while the AI is told that `room_elevation` is a required field of a room (it follows the floor).
- form0-cli: **a word in a refusal gets a short id** (`findings` became `#15`): `withShortIds` numbers whatever is under `id`.
- **A request pasted in two lines is two**: the first goes as it is, the rest waits on the input line. So the phone number was put after "Rooms
  inspected", not after the reference.
- **The schema AI said "No new changes were requested" after staging them**: the new schema is sent to it as a message of its own
  (`refreshStoredContext`), which it answers. It is older than this work.
- After `/apply`, a calculated answer that changed (`rooms_total`, 5 to 3) isn't told.
- The question before a row is removed doesn't say which rows inside it go too.
- A choice's label isn't taken (`room_name="Living Room"`), and the refusal doesn't say that `other:…` is.
- On the screen: `sharedWith` as it is in the data; `**` around names; every `inspect` of the AI in full; a question shown twice; the request
  repeated under itself; "The person chose to keep it" said to that person; "Exited AI authoring mode" after filling.

**Fixed** (2026-12-27, agreed with the user), in form0-core `eadc62c`, `724bcfa` and form0-cli `6b933b6`, `9cd4e32`, `8686f5d`:

- `attach` seats a room that touches its neighbour; one that is over it, however little, is still refused. Refusals say what to do for a list or
  a field of the form that is asked for as if it were the plan's.
- After staging, the schema AI gets no message with the new schema: the tool's result has it. It is told to change only what was asked, and to
  name every change in its summary.
- **A pasted request is one** (`pasted-request.js`): in the AI mode the terminal marks what is pasted (bracketed paste), its lines wait for
  Enter, and Ctrl+C drops them. Pasted lines that start with `/` are commands one by one, up to the first that doesn't. A terminal without such
  marks works as before. Pasting several lines as the answer to an open question isn't covered: the first line is the answer.
- **A label is taken only where a person types** (`typed-answers.js`): core and the AI use the value. Two choices with the same label need the
  value.
- **Of the AI's `inspect` the person sees the line, the AI the whole answer**; `draw`, changes and refusals show in full.

**For later, the user** (2026-12-27): spend time on the look of the output, which can be overwhelming. First candidates: the outline when `/fill`
opens, "2 things to fix before saving" after each command, the walls of each new room.

**Found and decided while building** (2026-12-27):

- `/fill` with a record open goes back to it; `/fill new` opens another, after asking about changes that aren't saved. `/load` asks too.
- `/undo` groups by the count of the plan's edits, noted before and after each request and typed command (`drawing-history.js`). A typed drawing
  command is taken back by itself. Undoing a room brings back, or takes away, an author's rows with it.
- The AI is told that the person used commands since its last turn, by their names, not what they answered.
- A BooleanField is a choice with values of its own (`yes`, `no`), not true or false: the instructions say so.
- `applied` can have issues: the fields before the refused one were set.
- The instructions take 5,677 characters for a small form and 27,160 with a plan, about 1,400 and 6,800 tokens.
- What is half typed when a question comes is set aside and comes back.
- `/serve` works in both. The AI mode's own texts are only in English, as before.

The public documents said that the AI has no access to records: changed on their branch (see "The public documents").

What it needs from the commands:

- [x] Commands and answers as plain data, apart from the terminal (units a and b).
- [x] The plan's commands with the same shape (unit c).
- [x] Short ids an AI can use too: the tool takes and gives them (form0-cli, `short-ids.js`), the same as on the screen.
- [x] JSON Lines, and the empty parts left out of an answer (unit e): 16% shorter over 13 commands, over 40% for a simple
      `set`. Done in the lines (`json-lines.js`) and for the AI's tool (`short-answer.js`).
- [x] Every field of the form as data, hidden ones too, with types and choices: `inspect` had it, so core needed nothing (form0-cli,
      `form-questions.js`).
- [x] The commands' descriptions given with their definitions (unit e; `describeFormCommands`, in core).

## Typed schema edits

`schema edit` in the shell has code of its own (form0-cli, `managers/schema-editor.js`, 737 lines, no tests): it is from 2026-01-12, and
core's operations, made for the schema AI, are from 2026-09-15 (`src/authoring/form-authoring.js`). The user wants both on core
(2026-12-27). Read and tried on that day:

- **Core's are better at** renaming (they also change calculations and events; the typed editor only conditions, form links and
  record defaults) and removing (refused while something reads the field; the typed editor removes it and saves).
- **What core lacks**, for the typed editor and for the AI:
  - the fields an author adds inside a plan (`node_overrides.<node>.extra_elements`), its `system_bindings` and `property_overrides`:
    `updateField` doesn't find such a field; only the plan's whole `node_overrides` can be replaced;
  - **a fault**: `addField` with the plan as `parentKey` is accepted and called valid, but the field goes in the plan's `elements` and the
    form no longer opens ("BuildingPlan structure is compiler-owned; use node_overrides for custom content."). `form0 ai` checks no
    more than that before it saves (`schema-workspace.js`), and what it tells the AI doesn't name `extra_elements`;
  - taking an attribute out of a field: `updateField` only sets. In the typed editor one deletes the line.
- **What would change for a person**: the typed editor saves a form with errors, with a warning; core refuses it. To decide with the user.

**Tried again on 2026-12-27** (`checks-2026-12-27/schema-operations.mjs`), more faults in core's operations, all about a plan:

- `moveField` into the plan is accepted too, and the form no longer opens.
- **Renaming a field leaves a calculation inside the plan reading the old name**, and removing it is accepted while that calculation reads it.
  Conditions there are changed.
- A broken calculation inside a plan is called valid; the same one in the form is refused.

And in the typed editor: it renames `source_field_id` of a form link's defaults, which names a field of the *other* form. Core leaves it alone.
A form it saved with errors isn't loaded the next time (`schema-manager.js` validates it).

**The shape** (agreed 2026-12-27). Core, for the typed editor and the AI alike:

1. **Faults first** (**done**, below): a draft is valid only if its plan can be expanded; `addField` and `moveField` into the plan without a node are refused, saying
   what to give; renaming, removing and checking calculations reach the questions inside a plan.
2. **`planNode: { planKey, node }`** (**done**), optional on `addField`, `updateField`, `moveField`, `removeField` and `setCalculation`: `fieldKey` and
   `parentKey` are then looked up among that element's questions (`rooms`, `walls`, …). It has to be said, since a floor and a room can each
   have a `note`, and a form can have two plans. A move stays in its element: elsewhere the answers would not follow.
3. **`updatePlanNode { planKey, node, changes }`** (**done**) for `canvas`, `system_bindings` and `property_overrides`: one entry at a time, null takes it out.
4. **`remove: ['building_plan', …]`** (**done**) on `updateField`: attributes to take out.

form0-cli, after those:

5. (**done**) Tests of `schema edit` as it is now (it has none), then each typed command becomes one operation of core's: `add`, `edit` (what was changed
   and what was deleted in the editor), `move`, `remove`. The ids and the external editor stay, and it still writes at once, without `/apply`.
   `schema-editor.js` is split on the way.
6. (**done**) The AI's instructions name the plan's operations.

**1 is done** (2026-12-27, `9243f87` and `5c4bc1b`):

- What a name means inside a plan is worked out in one place, `src/authoring/plan-scopes.js`: the element's own fields, those of what it is
  in, and the lists around, come before the form's. Renaming and removing use it (`field-references.js`), so a question of the plan that
  only shares a name with a form's field is left alone. Before, its conditions were changed too.
- A field can't take a name that means another one where the plan reads it: the calculation would silently read the other.
- `src/authoring/draft-checks.js` opens the plan and checks the calculations in it. Messages have the author's names, not the stored ones
  (`note`, not `note_2a41…`), and `source` says where: `calculation:drawing.rooms.total`.
- **Found on the way: a list an author added to a plan couldn't be summed.** `REPEATABLESUM($defects, 'size')` there was always empty, since
  the field's name, given as text, wasn't translated to the one it is stored by. Fixed in the expander.
- 133 forms of the repositories and harnesses were checked before and after: one verdict changed, of a form that was called valid and
  doesn't open.

**2, 3 and 4 are done** (2026-12-27, `767faee`, `cbb91c3` and the one after):

- Each name in a plan stands for one question, by where it is (`drawing.rooms.note`), so finding, renaming and removing work the same for the
  form's fields and for the plan's. A wall's question is followed by its name for the outside too, and one the form's events use there too.
- **A question that goes down to the elements inside (`inherit_to`) keeps its `property` when it is renamed.** The elements know it by that, and
  it is the question's own name unless it says another. Without this, a renamed question of a floor would leave the rooms' answers behind.
- A question looked for among the form's fields is refused with the `planNode` to give, so an AI can put it right by itself.
- When the last thing set on an element is taken out, nothing is left of it in the form.
- `updatePlanNode` refuses `extra_elements`, and an entry to take out that isn't there; `remove` refuses a name the field doesn't have, since
  a typing error would otherwise be said to have worked.
- **Not checked**: a question added or renamed inside a plan can take the name of a field further out (the form's, or a floor's) that a
  calculation in there reads, which then reads the nearer one.
- **A limit of core, seen on the way**: a question of a door or window can't be shown by an answer given for one side of its wall, only by one of the
  whole wall (`scope: physical_wall`). The form is refused, with "Condition references unknown field".
- `form-authoring.js` is 678 lines. Its table of operations and their checks could be a file of its own: to ask the user.

**5 and 6 are done** (2026-12-27, form0-cli `6585710`, `4d0356d`, `ecc6543`). `schema-editor.js` went from 737 lines to about 260, with
`src/schema-edit/` beside it: `field-operations.js` (an id and a place as core's operation), `external-editor.js`, `diagnostic-lines.js`.
What came up while building it, **for the user to confirm**:

- **Only an error the edit brings stops it** (`allowKnownErrors` in core). A form can be loaded with two broken calculations, and with one edit
  at a time neither could then be put right. What was wrong already is said after each save. The schema AI doesn't use this.
- **A new section is offered with a first text field in it**, since core takes no empty section and the editor no longer saves an error.
- **`inside` puts a field at the end of a section.** It took only empty sections, and there are none now.
- **A question stays on its element of the plan.** Moving it to another was possible, and its answers would not have followed.
- A refused removal says what reads the field, by name, before anything is asked: `rooms_total (calculate)`, `the form's events`.
- A plan that doesn't open is shown without its elements, and can be edited as a whole. The whole preview failed.

**Whole suites** (2026-12-27, core `3303618`, form0-cli `96d41c4`): core 1782 of 1782; form0-cli 496 of 498, the two being the lockfile checks
that fail on the worktree's linked `node_modules`.

**Seen, and left**: the preview of a plan shows the names and keys its fields are stored by (`room_area_2bba6bc8`), and an author has to write
`$room_area`. For the work on how the output looks. `form0 validate` doesn't check the calculations inside a plan, which core now can.

**Decided by the user** (2026-12-27): `schema edit` no longer saves a form with errors; it shows them and opens the editor again with what was
written. Removing a field that something reads is refused, with the list of what reads it, as for the AI.

### The user's trial of `schema edit` (2026-12-28)

**Decided by the user**: the four choices above are ok, unless what is below changes them; `form-authoring.js` isn't split for now; what is
useful in editing a form belongs in form0-core, for everyone who uses it, Reform too.

**Decided by the user on renaming** (2026-12-28): the `key` stays as it is; what reads the field by its `data_name` is updated by itself, and the
person is warned. Reform stays as it is, its label rule too, and says what is wrong only when saving. Ids of the preview stay as they are.

**Built** (2026-12-28, after the user agreed to the shape; core `73ca811`, form0-cli `3d07331` and `f7b00ce`):

- **Core**: `updateField` keeps the key, also of a plan's question. The operation's entry in `semanticDiff` has `renamed: { from, to }` and
  `references`, the path of each reader that changed; a condition that goes by the key has nothing to change and isn't listed.
- **An old name in quotes in the events** can't be followed when it is in a variable or compared as a text (`event.field === 'rooms'`): the warning
  `old_name_in_events` says so. It is looked for after all operations, and not when another field has that name.
- **A new field never gets a key the form has**: `generateFreeKey(dataName, taken)`, exported. A name that is taken is said as such.
- **`schema edit`** lists what a rename changes and asks before saving; if nothing changes elsewhere it doesn't ask. A no offers the text again.
  A new field is offered with a free name (`new_text_2`). The CLI's other makers of missing keys use core's helper.
- **The schema AI** shows the same list with the proposal, over all its steps. `/preview` (`/p`) and `preview` while filling open the plan with the
  author's questions only. Each request says whether a proposal is pending, so the AI doesn't go by what it said before.
- **Not done**: form0-react's `src/utils/ensure-keys.js` makes missing keys without looking at those there are; another chat works there.

**Reform isn't touched by an upgrade alone**: none of its parts calls `applyFormMutationBatch` (builder on 0.7.0; backend, mobile app and shared client
on 0.3.0), and `generateKey` hasn't changed since. It would meet the new key only by calling the operation.

**Seen in the trial of the schema AI** (2026-12-28; the question on the walls was proposed as it should):

- **`/preview` doesn't open the building plan**, so the question just added isn't in it. `schema edit` opens it, since only the preview with ids does
  (`formatSchemaPreviewLines`). `preview` while filling has the same gap. Built: the plan's elements with the author's questions, without
  the plan's own fields.
- **After `/apply` the AI said that the change was still pending**: nothing told it what the person did. Built: each request says whether a
  proposal is pending.

**Renaming, since when**:

| | New `key` | Conditions follow | Calculations and events follow |
|---|---|---|---|
| form0-cli's editor | since 0.1.0 (2026-01-17, `99f63aa`) | since then | only since `4d0356d` (2026-12-27, not released) |
| core's `updateField`, so the schema AI | since 0.3.0 (2026-09-16, `7b7a037`) | since then | since then; inside a building plan since `5c4bc1b` (2026-12-27, not released) |
| Reform's builder | never | not needed, they go by key | never: an error, and the save is refused |

Refusing to remove a field that is read is in core since 0.3.0 too. A key is made from the name when a field is made; nothing found needs it to
match the name later.

**What was found** (what was proposed for it is built, unless said otherwise):

- **Renaming a field loses its answer in saved records.** `updateField` gives the field a new `key` made from its new name, and records are
  stored by key: a saved 4 opened as 0. It has been so in core since the operation exists, and in the editor before it. Reform keeps the key.
  Proposed: core keeps the key.
- **"Field key '50a77d21' already exists"**: a key is made from the name, so two fields left as `new_text` get the same. Proposed: core says that
  the name is taken, and picks another key when only the key is; the editor offers a free name (`new_text_2`).
- **Ids move after each add, move or removal**: `add … inside 41` meant the rooms, which had become 42. Proposed: a field keeps its number while
  the form is open, as in `form fill`, and a refusal names what the number stands for. **Not built**: the user keeps the ids as they are.
- **Reform** (form0-core 0.7.0 in the builder, 0.3.0 in the backend) doesn't use core's operations. Removing a read field isn't stopped; the
  builder then refuses to save. Renaming one changes nothing that reads it, so a calculation breaks and the save is refused; changing a
  label can rename the field too. The backend checks conditions, not calculations. Proposed: core exports what reads a field, for a host to
  ask before removing. **Not built**: Reform stays as it is for now. **In its events** the check finds only `$rooms`: `ON('change', 'rooms')` and
  `SETVALUE('rooms', …)` with an old name aren't reported and don't stop the save (`reform-events.mjs`, tried). **About labels**: Reform changes the `data_name` with the label only while it is
  still the one made from the old label, also for a saved field (its own test, "keeps inspector edits in draft state"; since 2026-03-18).
- **The schema AI** doesn't tell the plan's own fields from the author's questions when asked about the plan. Proposed: a line in its
  instructions.

## The public documents (written 2026-12-28)

**The user** (2026-12-28): all four languages can be written, and core's commands for hosts get a page.

form0-docs-zudoku publishes what is merged into `main`, so this waits until the release on the branch `docs/form-commands`, taken from
`development` (`.worktrees/form-commands/form0-docs-zudoku`). Not pushed. Each page is in English, Spanish, French and Italian, kept alike.

1. **Three new pages**: `cli/fill-in-forms` (the typed commands, the building plan, drafts, `--jsonl`; marked as a preview),
   `cli/ai-authoring/fill-in-forms` (filling in with AI, and what only the user can do) and `core/form-commands` (a form's commands and a
   schema's operations, for applications).
2. **The AI's pages**: what is sent while filling in and when consent is asked, `/fill` and `/schema`, the commands that differ, what a rename
   changes, and the prompts (`form0(schema,ai)>`).
3. **`schema edit`**: `cli/schemas/load-edit` lists the commands and what the CLI checks; `getting-started/schema-edit` has a rename step.
4. **The shell, the command reference and the overviews**: `fill` and `form fill`.
5. **`core/schema/elements`**: a key is made when a field is created, and stays when it is renamed.
6. **Upgrade notes**: a number field's default of 0, and a renamed field keeps its key.

The examples' output is from form0-core `73ca811` and form0-cli `f7b00ce`, on the form that `form0 init` makes.

**To do at the release**: in the upgrade notes, in the four languages, put the date and the versions in place of `YYYY-MM-DD` and `X.Y.Z`
(table and entries); run the examples again on the released packages.

**Seen**: `form0 form fill … | head` ends with Node's error for a closed pipe (EPIPE). An answer in the wrong format is told so without the
author's own `pattern_description`. Both small, not fixed.

## The second merge (prepared 2026-12-28)

Nothing is merged yet: the user says when. The release comes later, once the other chats are done.

| Repository | Branch | Into | How |
|---|---|---|---|
| form0-core | `feat/building-plan-commands` | `experiment/building-plan-model` | one conflict, `package.json`'s list of tests |
| form0-cli | `feat/form-fill` | `experiment/building-plan-model` | a fast-forward |
| form0-docs-zudoku | `docs/form-commands` | `development` | a fast-forward, proposed for the release: what is in `development` goes public with its next merge into `main` |

**With `feat/building-plan-faster-drags`** (another chat's, 15 commits not merged yet; proposed to go first). Beside the list of tests, two
files conflict:

- `canvas-controller.js`: both imports stay.
- `session.js`: the history is `edit-history.js`'s, so `dependentEditDetails` goes; `validate(snapshot, settled)` and `lazily` are theirs; the
  options are `answerNames` and `checked`.

**Tried** in a clone, on `3f017a9` (experiment) and `6938186` (faster drags), with the branches at `d3c6a4f` and `f7b00ce`:

- with experiment: core 1800 of 1800, form0-cli 504 of 504, form0-react (`b6cf983`) 780 of 780, form0-react-native (`ee57b43`) 205 of 205;
- with the faster drags too: core 1939 of 1939, form0-cli 504 of 504. form0-react's not run on it.

form0-cli's two lockfile checks fail on a linked `node_modules` and pass on a real one: run so on the second.

**When the user says so**:

1. See again where every branch is, and that no file the merge changes has uncommitted work in the main folders.
2. In the worktree, merge `experiment/building-plan-model` into `feat/building-plan-commands`, as above. The suites on the result, and **all of
   `npm run test:geometry`, once** (35 minutes): `seating.js` seats a room that touches its neighbour. Not run on the trial.
3. In the main folder, `git merge --ff-only feat/building-plan-commands`; then form0-cli's, the same way.
4. No push, nor removing the worktrees, without asking.

The two trial merges and the scripts are in `.local-test-harnesses/form0-command-first/merge-2026-12-28/`, beside the repositories.

**At the release**: form0-cli's `form0-core` range (`^0.11.0` today) goes to the version released, and the upgrade notes get their date and
versions (see "The public documents").

## Trying it by hand

`node .local-test-harnesses/form0-command-first/try-core-commands.mjs` (beside the repositories) types the commands on the
local form0-core; `help` lists them, `--imperial` makes the form imperial. Nothing is saved.

The form's commands: `bash .local-test-harnesses/form0-command-first/form-fill.sh <schema> [--open <record>]`, which runs the
`feat/form-fill` worktree on the `feat/building-plan-commands` one.
