import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLOOR_ANSWERS, planByCommands } from './helpers/plan-commands.js';

// The commands (2026-12-26) leave the plans that the prototype they replace left: its results on
// fixed plans, recorded by `.local-test-harnesses/form0-command-first/record-results.mjs`, step by
// step. Steps name things by letter, or by place ("the wall A shares with B, as A sees it").

const { plans } = JSON.parse(
  readFileSync(new URL('./fixtures/building-plan-prototype-commands.json', import.meta.url), 'utf8')
);

const round = (value) => Number(value.toFixed(6)) + 0;
const at = ({ x, y }) => [round(x), round(y)];
const optionsOf = (words) =>
  Object.fromEntries(
    words.flatMap((word, index) =>
      typeof word === 'string' && word.startsWith('--') ? [[word.slice(2), words[index + 1]]] : []
    )
  );
const rectangle = ([x, y, width, height]) => ({ x, y, width, height });

/** What the prototype recorded of a floor: shapes and sizes by letter, never ids. */
function shape(editor, floorId, names) {
  const floor = editor.getSnapshot().floors.find((entry) => entry.id === floorId);
  const nameOf = (id) => [...names].find(([, value]) => value === id)?.[0] ?? null;
  const cuts = new Map();
  for (const room of floor.rooms)
    for (const { editingCutId, ...point } of room.vertices)
      if (editingCutId)
        cuts.set(editingCutId, [
          ...(cuts.get(editingCutId) || []),
          { room: nameOf(room.id), point: at(point) },
        ]);
  const opening = ({ id, offset, width, height }) => ({
    name: nameOf(id),
    offset: round(offset),
    width: round(width),
    height: round(height),
  });
  const { floor_lintel_band: band, ...answers } = floor.values;
  return {
    lintel:
      band?.choice?.[0]?.value === 'yes'
        ? {
            underside: answers.floor_lintel_band_underside,
            depth: answers.floor_lintel_band_depth,
          }
        : null,
    rooms: floor.rooms.map((room) => ({ name: nameOf(room.id), outline: room.vertices.map(at) })),
    walls: floor.walls
      .map((wall) => ({
        axis: wall.segments.map(({ start, end }) => [at(start), at(end)]),
        thickness: round(wall.properties.wall_thickness),
        ownThickness: wall.provenance.wall_thickness.mode === 'override',
        rooms: floor.rooms
          .filter((room) => room.faces.some((face) => face.wallId === wall.id))
          .map((room) => nameOf(room.id))
          .sort(),
        doors: wall.doors.map(opening),
        windows: wall.windows.map((entry) => ({
          ...opening(entry),
          sillHeight: round(entry.sillHeight),
        })),
      }))
      .sort((a, b) => (JSON.stringify(a.axis) < JSON.stringify(b.axis) ? -1 : 1)),
    cuts: [...cuts.values()],
  };
}

/** A prototype's command line as a command. */
function commandFor([verb, target, ...words], { idOf, names, floor, question }) {
  const options = optionsOf([target, ...words]);
  const number = (name, otherwise) => Number(options[name] ?? otherwise);
  const wall = options.face && idOf(options.face);
  switch (`${verb} ${target}`) {
    case 'add floor': {
      const name = options.name ?? 'ground_floor';
      return {
        command: 'add_floor',
        values: {
          ...FLOOR_ANSWERS,
          floor_name: name,
          floor_elevation: number('elevation', 0),
          ...(options.number ? { floor_upper_number: number('number') } : {}),
        },
      };
    }
    case 'add room':
      return {
        command: 'add_room',
        floor,
        rectangle: rectangle(words.slice(1, 5).map(Number)),
        attach: words.includes('--attach'),
      };
    case 'add door':
    case 'add window':
      return {
        command: `add_${target}`,
        wall,
        offset: number('offset', 0.5),
        width: number('width', 0.9),
        height: number('height', 2),
        ...(options.sill ? { sill: number('sill') } : {}),
      };
    case 'move room':
      return {
        command: 'move_room',
        room: idOf(words[0]),
        by: { x: Number(words[2]), y: Number(words[3]) },
      };
    case 'move wall':
      return { command: 'move_wall', wall, by: number('by') };
    case 'resize room':
      return {
        command: 'resize_room',
        room: idOf(words[0]),
        rectangle: rectangle(words.slice(2).map(Number)),
      };
    case 'split wall':
      return { command: 'split_wall', wall, offset: number('offset') };
    // Where the prototype had a command for each answer, there is one for the form's fields.
    case 'set lintel':
      return {
        command: 'set',
        element: floor,
        values: {
          floor_lintel_band: 'yes',
          floor_lintel_band_underside: Number(words[0]),
          floor_lintel_band_depth: 0.25,
        },
      };
    case 'set wall-thickness':
      return {
        command: 'set',
        element: wall,
        values: { wall_thickness: number('to') },
        anchor: options.anchor,
      };
    case 'reset wall-thickness':
      return { command: 'reset', element: wall, field: 'wall_thickness', anchor: options.anchor };
    case 'edit window': {
      const fields = {
        sill: 'window_sill_height',
        width: 'window_width',
        height: 'window_height',
      };
      const values = Object.fromEntries(
        Object.entries(fields)
          .filter(([name]) => options[name])
          .map(([name, field]) => [field, number(name)])
      );
      return { command: 'set', element: idOf(words[0]), values };
    }
    case 'remove window':
      return { command: 'remove', element: idOf(words[0]) };
    case 'rejoin wall':
      return { command: 'rejoin_wall', cut: names.get(options.cut.id) };
    default:
      return verb === 'answer'
        ? { command: verb, question: question.id, choice: words[0] }
        : { command: verb };
  }
}

const STATUS = {
  undone: 'applied',
  redone: 'applied',
  conflict: 'refused',
  pending: 'needs_answer',
};

let compared = 0;
for (const [title, steps] of Object.entries(plans))
  test(`as the prototype: ${title}`, async () => {
    const { run, editor, plan } = planByCommands();
    const names = new Map();
    let floor = null;
    let question = null;
    for (const { command: words, as, status, issues, plan: recorded } of steps) {
      const line = words
        .map((word) => (typeof word === 'string' ? word : JSON.stringify(word)))
        .join(' ');
      if (words[0] === 'select') {
        floor = names.get(words[2].id);
        continue;
      }
      const shown = floor && (await plan(floor));
      const idOf = (word) =>
        word.id
          ? names.get(word.id)
          : shown.walls.find(
              (wall) =>
                wall.room === names.get(word.face) &&
                wall.sharedWith.includes(names.get(word.sharedWith))
            ).id;
      const answer = await run(commandFor(words, { idOf, names, floor, question }));
      question = answer.question;
      // The prototype refused an edit that cuts a door; a command asks, as the canvas does.
      const asks = issues.includes('opening_cut_requires_confirmation');
      assert.equal(answer.status, asks ? 'needs_answer' : (STATUS[status] ?? status), line);
      assert.deepEqual(
        answer.issues.map(({ code }) => code),
        asks ? [] : issues,
        line
      );
      if (words[1] === 'floor' && words[0] === 'add') floor = answer.id;
      if (as) names.set(as, answer.id?.split(':').at(-1));
      assert.deepEqual(shape(editor, floor, names), recorded, line);
      compared++;
    }
  });

test('every step of the prototype is compared', () => assert.equal(compared, 55));
