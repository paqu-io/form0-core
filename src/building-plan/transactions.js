import { authorAnswerNames } from './author-answers.js';
import { bandFieldState } from './band-field-state.js';
import { evaluatedRecord } from './evaluated-record.js';
import { lazily } from './lazily.js';
import { normalizeFieldValue } from '../utilities/field-value-normalization.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import { createBuildingPlanSession } from './session.js';
import { copyBuildingPlanData as copy, equalValue, findFace, findRoom, own } from './model.js';
import { wallSide } from './wall-sides.js';
import { storedOpeningEdit } from './opening-sides.js';
import { wallChildForNode } from './wall-children.js';
import { nodeSubjects } from './inheritance.js';
import { sharedWallRooms } from './shared-value-question.js';
import { keepReadPlan, lastReadPlan } from './read-plans.js';
import { buildingPlanIssueWords } from './refusal-words.js';
import {
  getBuildingPlanRecordMetadata,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from './records.js';

export function resolveBuildingPlanRow(record, path = []) {
  let row = record;
  for (const part of path) {
    const key = part.repeatableKey || part.key;
    const items = row?.repeatable?.[key] || [];
    const id = own(part, 'instanceId') ? part.instanceId : part.id;
    row =
      id != null && part.identity !== 'position'
        ? items.find((entry) => (entry.id ?? entry.record_id) === id)
        : items[part.index];
    if (!row) return null;
  }
  return row;
}

/** `record` with what `change` makes of the row at `path`; every other row is `record`'s own. */
export function replaceBuildingPlanRow(record, [part, ...rest], change) {
  const key = part.repeatableKey || part.key;
  const row = resolveBuildingPlanRow(record, [part]);
  const replaced = rest.length ? replaceBuildingPlanRow(row, rest, change) : change(row);
  const rows = record.repeatable[key].map((entry) => (entry === row ? replaced : entry));
  return { ...record, repeatable: { ...record.repeatable, [key]: rows } };
}

function rowModel(node, row) {
  const field = node.fields.find(
    (entry) => entry.binding?.role === 'storage' || entry.binding?.storageRole === 'storage'
  );
  try {
    const model = JSON.parse(row.values[field.dataName]);
    if (model.version === 2 && typeof model.id === 'string') return model;
  } catch {
    /* Report a typed error at the adapter seam. */
  }
  throw new TypeError('The selected BuildingPlan row has no valid model identity.');
}

function viewNode(meta, key) {
  const node = meta.repeatables.find((entry) =>
    [entry.preferredKey, entry.dataName, entry.nodeKey].includes(key)
  );
  if (!node) throw new TypeError('The selected row does not belong to this BuildingPlanSection.');
  return node;
}

function selection(meta, record, path) {
  const part = path.at(-1);
  const node = viewNode(meta, part?.repeatableKey || part?.key);
  const row = resolveBuildingPlanRow(record, path);
  if (!row) throw new TypeError('The BuildingPlan editor row no longer exists.');
  let floor = null,
    room = null,
    face = null;
  for (let depth = 1; depth <= path.length; depth++) {
    const current = resolveBuildingPlanRow(record, path.slice(0, depth));
    const info = viewNode(meta, path[depth - 1].repeatableKey || path[depth - 1].key);
    if (info.nodeKey === 'floors') floor = rowModel(info, current);
    if (info.nodeKey === 'rooms') room = rowModel(info, current);
    if (info.nodeKey === 'walls') face = rowModel(info, current);
  }
  if (!floor) throw new TypeError('Open the owning floor editor before editing its elements.');
  return {
    node,
    row,
    model: rowModel(node, row),
    floorId: floor.id,
    roomId: room?.id,
    faceId: face?.id,
  };
}

/** Convert only this editor's declared writes to semantic operations. */
export function buildingPlanOperationsForRow({
  meta,
  record,
  path,
  editedRow,
  initialRow,
  resetProperties = [],
}) {
  const target = selection(meta, record, path);
  const { node, model, floorId, roomId, faceId } = target;
  const changed = initialRow || target.row;
  const editedModel = rowModel(node, editedRow);
  if (editedModel.id !== model.id)
    throw new TypeError('An editor cannot replace its BuildingPlan subject identity.');
  const commands = [];
  const plain = {};
  // A wall child's value reset (a band row's own value, bands unit 3) is sent as a reset.
  const resetPlain = new Set();
  const wallId =
    node.nodeKey === 'physical_walls' ? model.id : node.nodeKey === 'walls' ? model.wallId : null;
  for (const field of node.fields) {
    // Display only (a note an author may add), the engine's (a calculated value) or the row's
    // children (a list's rows, 2026-12-13): nothing to write; normalising it would refuse.
    if (['LabelField', 'TitleField', 'CalculatedField', 'RepeatableSection'].includes(field.type))
      continue;
    const binding = field.binding;
    const property = binding?.property;
    const reset =
      resetProperties.includes(field.dataName) ||
      (property && resetProperties.includes(property) && !binding.outside);
    const before = changed.values?.[field.dataName];
    const value = editedRow.values?.[field.dataName];
    const isProperty =
      binding?.role === 'property' ||
      (binding?.role === 'projection' && binding.storageRole === 'property');
    const isDefault = binding?.role === 'default';
    const isProvider = binding?.role === 'provider';
    const previousFlags = isDefault
      ? rowModel(node, changed).defaultProperties
      : rowModel(node, changed).overrideProperties;
    const flags = isDefault ? editedModel.defaultProperties : editedModel.overrideProperties;
    const modeChanged =
      (previousFlags || []).includes(property) !== (flags || []).includes(property);
    if (
      !reset &&
      !modeChanged &&
      equalValue(normalizeFieldValue(field.field, before), normalizeFieldValue(field.field, value))
    )
      continue;
    if (binding && ['storage', 'geometry', 'derived', 'reference'].includes(binding.role)) continue;
    if (
      binding?.role === 'projection' &&
      binding.storageRole !== 'property' &&
      binding.storageRole !== 'value'
    )
      continue;
    if (field.field.read_only === true || target.row.read_only?.[field.dataName] === true) {
      const error = new TypeError('This BuildingPlan field is read-only.');
      error.issues = [
        { code: 'readonly_field', message: error.message, fieldName: field.dataName },
      ];
      throw error;
    }
    if (isProperty || isDefault || isProvider) {
      const command = {
        type: isProvider ? 'set_provider' : isDefault ? 'set_defaults' : 'set_property',
        floorId,
        property,
        activeRoomId: roomId,
        nodeKey: ['walls', 'physical_walls', 'wall_sides'].includes(node.nodeKey)
          ? 'walls'
          : node.sourceNode || node.nodeKey,
        scope: binding.scope,
        outside: binding.outside === true,
        ...(isProvider ? { fieldName: field.originalDataName } : {}),
        ...(node.nodeKey === 'walls'
          ? { faceId: model.id, wallId }
          : node.nodeKey === 'physical_walls'
            ? { wallId }
            : node.nodeKey === 'rooms'
              ? { roomId: model.id, elementId: model.id }
              : { roomId, elementId: model.id }),
      };
      if (reset || (modeChanged && !(flags || []).includes(property))) command.reset = true;
      else command.value = normalizeFieldValue(field.field, value);
      commands.push(command);
    } else if (reset && wallChildForNode(node.nodeKey)) resetPlain.add(field.originalDataName);
    else plain[field.originalDataName] = normalizeFieldValue(field.field, value);
  }
  const child = wallChildForNode(node.nodeKey);
  if (child) {
    const floor = readBuildingPlanRecord({ meta, record }).floors.find(
      (entry) => entry.id === floorId
    );
    const wall = floor.walls.find((entry) =>
      (entry[child.list] || []).some((opening) => opening.id === model.id)
    );
    if (!wall) throw new TypeError('The opening host no longer exists.');
    const opening = wall[child.list].find((entry) => entry.id === model.id);
    const command = {
      type: 'update_opening',
      floorId,
      wallId: wall.id,
      openingId: opening.id,
      values: { ...opening.values, ...plain },
    };
    for (const [name, key] of child.fields) if (own(plain, name)) command[key] = plain[name];
    const reset = child.fields.filter(([name]) => resetPlain.has(name)).map(([, key]) => key);
    if (reset.length) command.reset = reset;
    // WB3: a room on the segment's side -1 typed its distance from its own left end.
    const face = floor.rooms.flatMap((entry) => entry.faces).find((entry) => entry.id === faceId);
    commands.push(
      storedOpeningEdit(command, { opening, face, segments: wall.segments, typed: plain })
    );
  } else if (['columns', 'beams', 'objects'].includes(node.nodeKey)) {
    const floor = readBuildingPlanRecord({ meta, record }).floors.find(
      (entry) => entry.id === floorId
    );
    const room = findRoom(floor, roomId);
    const element = room[node.nodeKey].find((entry) => entry.id === model.id);
    const values = { ...element.values, ...plain };
    const shape = { ...element, values };
    // The position fields are geometry, not plain values: an edit without them (a typed width)
    // keeps the element where it is. In floor metres (unit 5, 2026-12-12).
    const point = (xName, yName, current) =>
      values[xName] == null || values[yName] == null
        ? (current ?? null)
        : { x: values[xName], y: values[yName] };
    if (node.nodeKey === 'columns') {
      shape.position = point('column_center_x', 'column_center_y', element.position);
      shape.width = values.column_width;
      shape.height = values.column_depth;
      shape.rotation = values.column_rotation_deg ?? 0;
    } else if (node.nodeKey === 'beams') {
      shape.start = point('beam_start_x', 'beam_start_y', element.start);
      shape.end = point('beam_end_x', 'beam_end_y', element.end);
      shape.width = values.beam_width;
      shape.height = values.beam_depth;
    } else shape.position = point('object_x', 'object_y', element.position);
    commands.push({
      type: 'update_element',
      floorId,
      roomId,
      collection: node.nodeKey,
      elementId: model.id,
      element: shape,
    });
  } else if (Object.keys(plain).length) {
    const grouped = new Map();
    for (const [name, value] of Object.entries(plain)) {
      const binding = node.fieldsByOriginalDataName[name]?.binding;
      const scope = binding?.scope || 'node';
      const key = `${scope}:${binding?.outside === true}`;
      if (!grouped.has(key)) grouped.set(key, { binding, values: {} });
      grouped.get(key).values[name] = value;
    }
    for (const { binding, values } of grouped.values())
      commands.push({
        type: 'set_values',
        floorId,
        nodeKey: node.sourceNode || node.nodeKey,
        elementId: model.id,
        roomId: node.nodeKey === 'rooms' ? model.id : roomId,
        wallId,
        faceId: node.nodeKey === 'walls' ? model.id : undefined,
        scope: binding?.scope,
        outside: binding?.outside,
        values,
      });
  }
  // A door's lists are kept on the door, not on its copy in a room's wall row.
  const sourceKey = node.sourceNode || node.nodeKey;
  for (const field of node.fields.filter((entry) => entry.type === 'RepeatableSection')) {
    const before = changed.repeatable?.[field.preferredKey] || [],
      after = editedRow.repeatable?.[field.preferredKey] || [];
    if (equalValue(before, after)) continue;
    const convert = (entries, row) => ({
      ...copy(row),
      values: Object.fromEntries(
        entries
          .filter((entry) => entry.type !== 'RepeatableSection' && entry.type !== 'CalculatedField')
          .map((entry) => [entry.originalDataName, copy(row.values?.[entry.dataName] ?? null)])
      ),
      repeatable: Object.fromEntries(
        entries
          .filter((entry) => entry.type === 'RepeatableSection')
          .map((entry) => [
            entry.originalDataName,
            (row.repeatable?.[entry.preferredKey] || []).map((row) =>
              convert(entry.children || [], row)
            ),
          ])
      ),
    });
    const binding = field.binding;
    const plan = readBuildingPlanRecord({ meta, record });
    const floor = plan.floors.find((entry) => entry.id === floorId);
    const wall = wallId && floor.walls.find((entry) => entry.id === wallId);
    const subject =
      node.nodeKey === 'walls'
        ? binding?.scope === 'physical_wall'
          ? wall
          : wallSide(floor, findFace(floor, model.id).face, binding?.outside)
        : node.nodeKey === 'physical_walls'
          ? wall
          : nodeSubjects(floor, sourceKey).find((entry) => entry.subject.id === model.id)?.subject;
    commands.push({
      type: 'set_custom_rows',
      floorId,
      nodeKey: sourceKey,
      elementId: model.id,
      roomId,
      wallId,
      faceId: node.nodeKey === 'walls' ? model.id : undefined,
      scope: binding?.scope,
      outside: binding?.outside,
      repeatable: {
        ...subject?.repeatable,
        [binding?.sourceOriginalDataName || field.originalDataName]: after.map((row) =>
          convert(field.children || [], row)
        ),
      },
    });
  }
  return {
    type: 'batch',
    operations: commands,
    activeRoomId: roomId,
    subject: { nodeKey: node.nodeKey, id: model.id },
    floorId,
    faceId,
  };
}

/** One adapter for canonical record ownership, editor scopes, and semantic operations. */
export function createBuildingPlanRecordSession({
  record,
  meta: suppliedMeta,
  schema,
  sectionKey,
  createId = generateUuidV7,
  createRowId = generateUuidV7,
  readOnly = false,
  editingPolicy = {},
  locale = 'en',
  measurementSystem = 'si',
}) {
  const meta = getBuildingPlanRecordMetadata({ meta: suppliedMeta, schema, sectionKey });
  const issueWords = buildingPlanIssueWords({ locale, measurementSystem });
  let source = copy(record || { values: {}, repeatable: {} });
  let evaluationRequest = 0;
  const read = readBuildingPlanRecord({ meta, record: source, known: lastReadPlan(meta) });
  // `source` is another object from here on, so what was read stays as it is.
  keepReadPlan(meta, { record: source, plan: read });
  const session = createBuildingPlanSession({
    snapshot: read,
    checked: true,
    properties: meta.properties,
    answerNames: authorAnswerNames(meta),
    createId,
    readOnly,
    editingPolicy,
    locale,
    measurementSystem,
  });
  source = writeBuildingPlanRecord({
    meta,
    record: source,
    plan: session.getSnapshot(),
    createRowId,
  });
  // The plan `source` was written from. An evaluation leaves it so: what it works out is never
  // written here, and a floor that stays the same keeps its row with it.
  let written = session.currentPlan();
  // `source` is never changed, only replaced: the rows of the floors that stay the same are the
  // same, and it is copied for who reads it, as most don't.
  const write = (what) => writeBuildingPlanRecord({ meta, createRowId, shares: true, ...what });
  const withRecord = (result) => {
    const at = source;
    lazily(result, 'record', () => copy(at));
    return result;
  };
  const materialize = (result) => {
    if (['applied', 'accepted', 'cancelled', 'undone', 'redone'].includes(result.status)) {
      const plan = session.currentPlan();
      source = write({ record: source, plan, written });
      written = plan;
    }
    return withRecord(result);
  };
  const apply = (operation, options) => materialize(session.apply(operation, options));
  /** `floorId`: the only floor whose rows are others than those written; without it, any may be. */
  const adopt = (record, floorId = null) => {
    const plan = session.currentPlan();
    const others =
      floorId === null ? [] : (written?.floors || []).filter(({ id }) => id !== floorId);
    source = write({ record, plan, written: { ...written, floors: others } });
    written = plan;
  };
  const rowOperation = (options, preview) => {
    try {
      const operation = buildingPlanOperationsForRow({ ...options, meta, record: source });
      return preview
        ? session.preview(operation, { scopeId: options.scopeId })
        : apply(operation, { scopeId: options.scopeId });
    } catch (error) {
      // A value refused before the session saw it (a band typed above its wall), as it words its
      // own.
      return {
        status: 'conflict',
        issues: issueWords.issues(
          error.issues || [{ code: 'invalid_row_write', message: error.message }]
        ),
        record: copy(source),
      };
    }
  };
  return {
    meta,
    getSnapshot: session.getSnapshot,
    resolveUIRequest: (id, response) => materialize(session.resolveUIRequest(id, response)),
    cancelUIRequests: session.cancelUIRequests,
    isUIRequestCurrent: session.isUIRequestCurrent,
    setEditingPolicy: session.setEditingPolicy,
    getRecord: () => copy(source),
    /**
     * The record itself, for core's own reading and a plan canvas's: an edit makes another, and
     * whoever takes it must not change it.
     */
    currentRecord: () => source,
    adoptRowMetadata(record) {
      adopt(record);
      return copy(source);
    },
    /** For core's own editor: a row of the floor `floorId` has other metadata in `record`. */
    adoptOnFloor: adopt,
    async evaluate(evaluator, parentValues = {}) {
      const request = ++evaluationRequest;
      const revision = session.getState().revision;
      const result = await evaluator.evaluate(
        {
          ...copy(source),
          values: { ...parentValues, ...source.values },
        },
        { mode: 'refresh' }
      );
      if (request !== evaluationRequest || revision !== session.getState().revision)
        return withRecord({ status: 'stale', issues: [] });
      const before = source;
      source = evaluatedRecord(meta, source, result.snapshot);
      return withRecord({ status: 'evaluated', issues: [], changed: source !== before });
    },
    getState: session.getState,
    synchronize(record) {
      const result = session.synchronize(readBuildingPlanRecord({ meta, record }));
      if (result.status === 'synchronized') {
        source = copy(record);
        written = null;
      }
      return { ...result, record: copy(source) };
    },
    preview: session.preview,
    commit: (proposal) => materialize(session.commit(proposal)),
    apply,
    beginScope: session.beginScope,
    acceptScope: (id) => materialize(session.acceptScope(id)),
    cancelScope: (id) => materialize(session.cancelScope(id)),
    undo: (options) => materialize(session.undo(options)),
    redo: (options) => materialize(session.redo(options)),
    previewRow: (options) => rowOperation(options, true),
    applyRow: (options) => rowOperation(options, false),
    resolveRow: (path) => selection(meta, source, path),
    fieldState: (path, dataName) =>
      // Only read there: a copy of every floor for each field drawn was most of a keystroke.
      getBuildingPlanFieldState(meta, source, session.currentPlan(), path, dataName, locale),
  };
}

/** Display ownership without altering schema visibility or record storage. */
export function getBuildingPlanFieldState(meta, record, plan, path, dataName, locale = 'en') {
  const selected = selection(meta, record, path);
  const field = selected.node.fields.find((entry) => entry.dataName === dataName);
  const binding = field?.binding;
  if (!binding) return null;
  const band = bandFieldState(plan, selected, field, locale);
  if (band) return band;
  // Written by core, so not shown: its model, geometry and hidden references. A reference it
  // shows (step 6, 2, unit 6: a room's area) is displayed, read-only.
  const managed =
    ['storage', 'geometry', 'derived'].includes(binding.role) ||
    ['storage', 'geometry', 'derived'].includes(binding.storageRole) ||
    ([binding.role, binding.storageRole].includes('reference') && field.field?.visible === false);
  const floor = plan.floors.find((entry) => entry.id === selected.floorId);
  const room = floor.rooms.find((entry) => entry.id === selected.roomId);
  const property = binding.property;
  const physical = binding.scope === 'physical_wall' && binding.role !== 'provider';
  const wall = floor.walls.find(
    (entry) => entry.id === (selected.model.wallId || selected.model.id)
  );
  const subject = physical
    ? wall
    : binding.scope === 'wall_face'
      ? wallSide(floor, findFace(floor, selected.model.id).face, binding.outside)
      : nodeSubjects(floor, selected.node.nodeKey).find(
          (entry) => entry.subject.id === selected.model.id
        )?.subject;
  // A system provider that is also its row's own inherited property (the room's structural clear
  // height, inherited from the floor and passed on to walls and columns) shows that property's
  // ownership, so the row says where the value comes from and offers "Reset to inheritance".
  const ownProperty =
    binding.system &&
    binding.role === 'provider' &&
    Object.values(meta.properties).some(
      (spec) =>
        spec.nodeKey === selected.node.nodeKey &&
        spec.property === field.originalDataName &&
        spec.inherit !== false
    );
  const source = ownProperty
    ? subject?.provenance?.[field.originalDataName]
    : binding.role === 'provider'
      ? {
          scope: selected.node.nodeKey,
          mode: own(subject?.providerOverrides, field.originalDataName) ? 'override' : 'inherit',
        }
      : subject?.provenance?.[property];
  // A provider (a floor default) is set where it is, core's own or an author's (2026-12-13).
  const hidden = binding.role === 'provider' && !ownProperty;
  return {
    managed,
    dataName,
    scope: binding.scope,
    property: ownProperty ? field.originalDataName : property,
    inheritable:
      !hidden &&
      Boolean(binding.inherit || binding.role === 'provider' || binding.role === 'default'),
    value: copy(selected.row.values[dataName]),
    source: hidden ? null : copy(source || null),
    subjectId: subject?.id,
    outside: binding.outside === true && Boolean(subject) && subject.roomId == null,
    opposite: binding.outside === true && Boolean(subject?.roomId),
    applicable: binding.outside ? Boolean(subject) : true,
    // A whole-wall field of a wall other rooms share: those rooms, named (2026-11-23).
    sharedWith: physical && wall ? sharedWallRooms(floor, wall, selected.roomId) : [],
    // A free wall's row: both its sides face its room (G35, 2026-12-15).
    freeWall: Array.isArray(selected.model?.freePath),
  };
}
