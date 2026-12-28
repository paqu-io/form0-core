import { createBuildingPlanCommands } from '../building-plan/commands/index.js';
import { createBuildingPlanEditor } from '../building-plan/editor.js';
import { areJsonValuesEqual } from '../utilities/value-equality.js';
import { copyEventData } from './event-session.js';

/** The lists of a floor that `inspect` gives, with what each has. */
const KINDS = {
  rooms: 'room',
  walls: 'wall',
  doors: 'door',
  windows: 'window',
  wallBeams: 'wall_beam',
  columns: 'column',
  beams: 'beam',
  rows: 'row',
};

/** Rows by their answers. A save, also a refused one, drops what is worked out from these. */
export const answered = (rows) =>
  rows.map(({ id, values, repeatable = {} }) => ({
    id,
    values,
    repeatable: Object.fromEntries(
      Object.entries(repeatable).map(([key, inside]) => [key, answered(inside)])
    ),
  }));

/**
 * The form's building plan as one plan, for core's commands (2026-12-26). In the browser a floor is
 * opened as a row and drawn in an editor of its own; a command is about the whole plan, whichever
 * floor it names, so here all the record's floors are in one editor, and written back after each
 * edit. Undo goes as far back as this editor.
 *
 * @param {object} options
 * @param {object} options.meta the plan's metadata
 * @param {{ locale: string, measurementSystem: 'si' | 'imperial' }} options.words of its questions
 *   and refusals
 * @param {() => object[]} options.readFloors the record's floors
 * @param {(floors: object[]) => Promise<void>} options.writeFloors
 * @param {object} options.evaluator core's record evaluator: what the plan's own fields show
 * @param {() => object} options.readValues the form's answers, which those fields can depend on
 */
export function createWholePlan({ meta, words, readFloors, writeFloors, evaluator, readValues }) {
  const key = meta.repeatablesByNodeKey.floors.preferredKey;
  let editor = null;
  let commands = null;
  let written = null;
  let evaluatedWith = null;

  function open() {
    const floors = readFloors();
    // Written by another than these commands: what was done before can't be undone on top of it.
    if (editor && (floors === written || areJsonValuesEqual(answered(floors), answered(written)))) {
      written = floors;
      return;
    }
    const record = { values: {}, repeatable: { [key]: copyEventData(floors) } };
    editor = createBuildingPlanEditor({ meta, ...words, record });
    commands = createBuildingPlanCommands({ editor, ...words });
    written = floors;
    evaluatedWith = null;
  }
  async function evaluate(values) {
    const result = await editor.evaluate(evaluator, values);
    if (result.status !== 'evaluated')
      throw new Error(result.issues?.[0]?.message ?? 'The building plan could not be evaluated.');
    evaluatedWith = JSON.stringify(values);
  }

  const read = (asked) => commands.run({ command: 'inspect', ...asked });

  return {
    /**
     * @param {{ command: string }} command one of `BUILDING_PLAN_COMMANDS`
     * @param {object} [host] how its host draws (`building-plan/commands/draw-plan.js`)
     * @returns {Promise<{ answer: object, problems: object[], undoSteps: number }>} its answer, what
     *   then stops the plan from being saved, and how many edits can be undone
     */
    async run(command, host) {
      open();
      const values = readValues();
      if (evaluatedWith !== JSON.stringify(values)) await evaluate(values);
      const { revision } = editor.getState();
      const answer = await commands.run(command, host);
      if (editor.getState().revision !== revision) {
        await evaluate(values);
        written = copyEventData(editor.getRecord().repeatable[key]);
        await writeFloors(written);
      }
      const { problems } = await read({ what: 'problems' });
      return { answer, problems, undoSteps: editor.getState().undoSteps };
    },

    /**
     * The elements some rows of the record are about, by the ids commands take.
     * @param {object[][]} paths the rows' places, as a finding's `instancePath`
     * @returns {Promise<({ kind: string, id: string, name?: string, within: string[] } | null)[]>}
     *   `within`: the floor, room and wall it is of
     */
    async elementsAt(paths) {
      open();
      const known = new Map();
      for (const floor of (await read({ what: 'floors' })).floors) {
        known.set(floor.id, { kind: 'floor', id: floor.id, name: floor.name });
        const { plan } = await read({ what: 'plan', floor: floor.id });
        for (const [list, kind] of Object.entries(KINDS))
          for (const { id, name, list: ofList } of plan[list] ?? [])
            known.set(id, { kind, id, ...(name && { name }), ...(ofList && { list: ofList }) });
      }
      const nodes = new Set(meta.repeatables.map(({ preferredKey }) => preferredKey));
      return paths.map((path) => {
        // A row of an author's own list is on an element, or in another such row.
        const onElement = path.filter(({ repeatableKey }) => nodes.has(repeatableKey));
        const rows = path.slice(onElement.length).map(({ instanceId }) => instanceId);
        const { node, model, floorId, roomId, faceId } = editor.resolveRow(onElement);
        const id = node.nodeKey === 'walls' ? faceId : model.id;
        const element = known.get(rows.at(-1) ?? id);
        const within = [floorId, roomId, faceId, ...(rows.length ? [id, ...rows] : [])];
        return element ? { ...element, within: [...new Set(within.filter(Boolean))] } : null;
      });
    },
  };
}
