# The geometry suite

Every corner and wall of 14 building plans, dragged a little each way, alone and one after another,
and the plans saved while the building plan was developed, beside stored results. It tells whether a
change to the building plan's geometry changes anything a person would see.

```bash
npm run test:geometry                          # all of it, about 35 minutes, one process
npm run test:geometry -- --part singles        # one part, or several: singles,long
npm run test:geometry -- --plan two,own-c0     # some plans, or one slant of a plan
npm run test:geometry -- --all                 # every change listed, not ten of a kind
npm run test:geometry -- --update              # the changes are meant: store them
npm run test:geometry -- --part pairs --back   # each second drag dragged back too
```

The parts are `singles`, `long`, `splits`, `pairs`, `floors` and `recorded`. `npm test` runs some of it,
under a minute: `tests/building-plan-geometry-quick.test.js`, with all of `floors` and `recorded`.

On GitHub all of it runs after a merge into `main` that touches the plan's code or the suite, and by hand
(Actions, "Geometry suite", "Run workflow"): `.github/workflows/geometry.yml`, a job for each list of
parts. It doesn't run on pull requests, so run it here before you open one that changes the geometry.

## What it tries

`plans.js` draws each plan square and with corners dragged and saved (`slants`). On `answers`,
`concrete` and `finishes` the walls where the two rooms meet have a material or a finish of their own.
On `whole` a shared wall's drag moves it whole both ways, the other setting for it.

**Single drags** (`singles.js`). Every drag of 0.1 and 0.3 m, on its own:

- as it is;
- dragged back at once, and dragged back after a Save;
- on the plan mirrored, and turned a quarter.

**Long** (`longDrags` in `singles.js`). Every drag by ten other distances, from 0.02 to 1.9 m, each
dragged back at once. A shared wall is also dragged back in two goes: dragged far, it parts into two
walls, which become one on the way. On the two rooms with every slant, and the others as drawn
(`LONG_PLANS`).

**Splits** (`splits.js`). Every wall divided near each end and in the middle (`SPLIT_PLANS`), and Rejoin.
From each divided plan, every drag of 0.1 m, the Split point's too, each dragged back at once.

**Pairs** (`pairs.js`). A drag of 0.1 m, a Save, then every drag of 0.1 m from there: the second one
meets the steps and walls that the first one added. On ten plans as drawn, and on the example's two
rooms slanted (`PAIR_PLANS`). With `--back` each second drag is also dragged back at once, and those
that don't return are listed. That never fails the run.

**Floors** (`savedFloors` in `saved-plans.js`). 800 saved floors, each worked out again from its rooms
and answers, as the first edit does. They have what the 14 plans don't: free walls, windows, columns,
cleared thicknesses, many Splits, answers from a room or a floor.

**Recorded** (`recordedDrags` in `saved-plans.js`). 351 drags of walls and corners recorded on 247 saved
plans, with the settings each had, and dragged back at once. A drag that asks first gets the answer
that was recorded.

## What counts as a changed result

- A drag goes, is refused or asks when it didn't, or for another reason.
- An outline, or the point where a shared wall ends, is 0.02 mm or more off.
- A wall has another thickness, another answer, or another room beyond it.
- A Split point is gone.
- A door, a window, a column or a free wall stands elsewhere.
- A drag asks first when it didn't, or offers other answers.
- What came back no longer does, or a turned plan goes another way than the plan as drawn.
- A wall has another name. These are listed apart.

Internal ids and the words of messages don't count.

When the first drag of a pair ends otherwise, nearly every drag after it does too. Those are counted on
its line, and only what is refused now is listed.

## The stored results

- `expected/singles/<plan>-<slant>.txt`: a line per drag with what it changes. Under it, `back` and
  `saved` are there only when the plan doesn't return, `mirrored` and `quarter` only when the plan
  goes otherwise there. `plan-state.js` explains the notation.
- `expected/long/`: the same, for the other distances, with `halves` for the way back in two goes.
- `expected/pairs/<plan>-<slant>.txt`: a line per first drag, and under it a line per second drag with
  what that changes from there. A first drag that is refused is only with the single drags.
- `expected/splits/`: the same, with a Split for the first drag. `back` under a Split is there only when
  Rejoin doesn't give the plan back.
- `expected/floors.txt`: a line per saved floor with what it becomes.
- `expected/recorded.txt`: a line per saved plan as it opens, and under it a line per drag recorded
  there. `back` is there only when the plan doesn't return, also when only a wall's name differs.
- `expected/refused.txt`: every refusal, a line each. A line added here is a drag that went before,
  unless its plan is new.

Stored isn't the same as right: known faults are stored too. `looks-wrong.js` tells a new one from
one that was there.

## When it fails

Read the kinds from the top: a new refusal comes first, names last. If a change is meant, run it with
`--update` and commit the files with the change that caused them. Say in the commit why
`refused.txt` has a new line.

## Adding a plan

Add it to `PLANS` in `plans.js`, and to `PAIR_PLANS`, `SPLIT_PLANS` or `LONG_PLANS` if those parts are
to try it. Run
`npm run test:geometry -- --plan <name> --update`, and read what `expected/` got.

## The saved plans

`saved/floors.json.br` and `saved/drags.json.br` are JSON compressed with Brotli, 25 and 9 MB when read.
They hold test values only. Most were captured in November 2026 from the tests of the engine before
this one, so what is stored for them is what today's engine makes of them, not how they were saved.
No form was ever published with those plans: a changed line is a difference to look at, not a record
that breaks. The files aren't made again: a new case is easier to read as a plan in `plans.js`.
