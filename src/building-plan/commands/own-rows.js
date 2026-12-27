import { copyBuildingPlanData as copy } from '../model.js';
import { wallSide } from '../wall-sides.js';
import { plainAnswer } from './element-fields.js';

/**
 * The lists a form's author added to what is in the plan (the defects of a room), and their rows
 * (2026-12-27). Core keeps them with the element's answers, by the names the author gave, and takes
 * all of an element's lists in one edit (`set_custom_rows`). A row goes by its own id, whichever room
 * its wall is seen from. A list for each side of a wall is there twice, as the wall's fields are: the
 * room side's, and `<name>_outside` for the outside of an exterior wall or a free wall's other side.
 */

const NODES = {
  floor: 'floors',
  room: 'rooms',
  wall: 'walls',
  free_wall: 'walls',
  door: 'doors',
  window: 'windows',
  wall_beam: 'wall_beams',
  column: 'columns',
  beam: 'beams',
};

/**
 * What can have lists on a floor: `subject`, where core keeps them; `elements`, the ids it goes by
 * (a wall two rooms share has two); `address`, how an edit says it, with `outside` for that side.
 */
function owners(floor) {
  const own = (nodeKey) => (subject) => ({
    subject,
    elements: [subject.id],
    address: { nodeKey, elementId: subject.id },
  });
  const faces = floor.rooms.flatMap((room) => room.faces);
  const onWall = (wall) => {
    const seen = faces.filter(({ wallId }) => wallId === wall.id);
    const [first] = seen;
    const address = (face, scope) => ({ nodeKey: 'walls', faceId: face.id, scope });
    return [
      ...(first
        ? [
            {
              subject: wall,
              elements: seen.map(({ id }) => id),
              address: address(first, 'physical_wall'),
            },
          ]
        : []),
      ...seen.flatMap((face) =>
        [false, true].map((outside) => ({
          subject: wallSide(floor, face, outside),
          elements: [face.id],
          address: { ...address(face, 'wall_face'), ...(outside ? { outside } : {}) },
        }))
      ),
      ...wall.doors.map(own('doors')),
      ...wall.windows.map(own('windows')),
      ...(wall.beams || []).map(own('wall_beams')),
    ];
  };
  return [
    own('floors')(floor),
    ...floor.rooms.flatMap((room) => [
      own('rooms')(room),
      ...room.columns.map(own('columns')),
      ...room.beams.map(own('beams')),
    ]),
    ...floor.walls.flatMap(onWall),
  ].filter(({ subject }) => subject);
}

/**
 * The rows of the authors' own lists on a floor, each before those inside it.
 * @returns {{ row: object, list: string, elements: string[], trail: { list: string, id: string }[],
 *   owner: object }[]} `trail`: the way to it from its element, itself last, by the names core keeps
 */
export function ownRows(floor) {
  const inside = (owner, repeatable, trail) =>
    Object.entries(repeatable || {}).flatMap(([list, rows]) =>
      rows.flatMap((row) => {
        const there = [...trail, { list, id: row.id }];
        const isOutside = owner.address.outside && !trail.length;
        const name = isOutside ? `${list}_outside` : list;
        const entry = { row, list: name, elements: owner.elements, trail: there, owner };
        return [entry, ...inside(owner, row.repeatable, there)];
      })
    );
  return owners(floor).flatMap((owner) => inside(owner, owner.subject.repeatable, []));
}

/** Answers in the order the form asks for them, whichever came first. */
export const inOrder = (fields, values) =>
  Object.fromEntries(
    fields.flatMap(({ originalDataName: name }) =>
      Object.hasOwn(values, name) ? [[name, values[name]]] : []
    )
  );

/** A row's answers, as `set` would take them; one not answered is left out. */
export const rowAnswers = ({ values = {} }) =>
  Object.fromEntries(
    Object.entries(values)
      .map(([field, value]) => [field, plainAnswer(value)])
      .filter(([, value]) => value !== null && value !== '')
  );

/** A row as `inspect` shows it. `within`: the element it is on, then the rows it is in. */
export const rowView = ({ row, list, elements, trail }) => ({
  id: row.id,
  list,
  within: [elements[0], ...trail.slice(0, -1).map(({ id }) => id)],
  answers: rowAnswers(row),
});

export const ownLists = (fields) => fields.filter(({ type }) => type === 'RepeatableSection');

/** A list's name where core keeps it. */
export const storedName = ({ binding, originalDataName }) =>
  binding?.sourceOriginalDataName || originalDataName;

/**
 * A row in the record, as a person opens it: with what it shows and asks, and its list's entry in the
 * plan's metadata, whose `children` are its fields.
 * @returns {{ row: object, list: object, values: object } | null} `values`: its own and those above
 */
export function rowInRecord(id, { meta, record }) {
  const lists = new Map();
  const register = (fields) => {
    for (const entry of ownLists(fields)) {
      lists.set(entry.preferredKey, entry);
      register(entry.children || []);
    }
  };
  for (const node of meta.repeatables) register(node.fields);
  const find = (above, values) => {
    for (const [key, rows] of Object.entries(above.repeatable || {}))
      for (const row of rows) {
        const own = { ...values, ...row.values };
        if (row.id === id && lists.has(key)) return { row, list: lists.get(key), values: own };
        const found = find(row, own);
        if (found) return found;
      }
    return null;
  };
  return find(record, { ...record.values });
}

/** The owner of an element's list. */
export function ownerOf({ kind, floor, face, ...found }, list) {
  const nodeKey = NODES[kind];
  const id = (found.opening ?? found.item ?? (kind === 'floor' ? floor : (face ?? found.room))).id;
  const scope = nodeKey === 'walls' ? (list.binding?.scope ?? 'wall_face') : undefined;
  const isOutside = list.binding?.outside === true;
  return owners(floor).find(
    ({ address, elements }) =>
      address.nodeKey === nodeKey &&
      address.scope === scope &&
      (address.outside === true) === isOutside &&
      elements.includes(id)
  );
}

/**
 * Core's edit of an owner's lists, with one row changed.
 * @param {object} floor
 * @param {object} owner
 * @param {{ list: string, id?: string }[]} trail the way to the list, its last step the list itself
 * @param {(rows: object[]) => object[]} change of the list's rows
 */
export function rowsOperation(floor, { subject, address }, trail, change) {
  const repeatable = copy(subject.repeatable || {});
  let lists = repeatable;
  for (const { list, id } of trail.slice(0, -1)) {
    const row = lists[list].find((entry) => entry.id === id);
    lists = row.repeatable ??= {};
  }
  const { list } = trail.at(-1);
  lists[list] = change(lists[list] || []);
  return { type: 'set_custom_rows', floorId: floor.id, ...address, repeatable };
}
