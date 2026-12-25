# The geometry suite

Every corner and wall of ten building plans, dragged a little each way, alone and one after another,
beside stored results. It tells whether a change to the building plan's geometry changes anything a
person would see.

```bash
npm run test:geometry                          # all of it, about 21 minutes, one process
npm run test:geometry -- --part singles        # one part: singles or pairs
npm run test:geometry -- --plan two,own-c0     # some plans, or one slant of a plan
npm run test:geometry -- --all                 # every change listed, not ten of a kind
npm run test:geometry -- --update              # the changes are meant: store them
npm run test:geometry -- --part pairs --back   # each second drag dragged back too
```

`npm test` runs a part of it, about half a minute: `tests/building-plan-geometry-quick.test.js`.

## What it tries

`plans.js` draws each plan square and with corners dragged and saved (`slants`).

**Single drags** (`singles.js`). Every drag of 0.1 and 0.3 m, on its own:

- as it is;
- dragged back at once, and dragged back after a Save;
- on the plan mirrored, and turned a quarter.

**Pairs** (`pairs.js`). A drag of 0.1 m, a Save, then every drag of 0.1 m from there: the second one
meets the steps and walls that the first one added. On nine plans as drawn, and on the example's two
rooms slanted (`PAIR_PLANS`). With `--back` each second drag is also dragged back at once, and those
that don't return are listed. That never fails the run.

## What counts as a changed result

- A drag goes, is refused or asks when it didn't, or for another reason.
- An outline, or the point where a shared wall ends, is 0.02 mm or more off.
- A wall has another thickness, or another room beyond it.
- A door stands elsewhere.
- What came back no longer does, or a turned plan goes another way than the plan as drawn.
- A wall has another name. These are listed apart.

Internal ids and the words of messages don't count.

When the first drag of a pair ends otherwise, nearly every drag after it does too. Those are counted on
its line, and only what is refused now is listed.

## The stored results

- `expected/singles/<plan>-<slant>.txt`: a line per drag with what it changes. Under it, `back` and
  `saved` are there only when the plan doesn't return, `mirrored` and `quarter` only when the plan
  goes otherwise there. `plan-state.js` explains the notation.
- `expected/pairs/<plan>-<slant>.txt`: a line per first drag, and under it a line per second drag with
  what that changes from there. A first drag that is refused is only with the single drags.
- `expected/refused.txt`: every refusal, a line each. A line added here is a drag that went before,
  unless its plan is new.

Stored isn't the same as right: known faults are stored too. `looks-wrong.js` tells a new one from
one that was there.

## When it fails

Read the kinds from the top: a new refusal comes first, names last. If a change is meant, run it with
`--update` and commit the files with the change that caused them. Say in the commit why
`refused.txt` has a new line.

## Adding a plan

Add it to `PLANS` in `plans.js`, and to `PAIR_PLANS` if its drags are to be tried in pairs. Run
`npm run test:geometry -- --plan <name> --update`, and read what `expected/` got.
