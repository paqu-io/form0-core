import { isFieldValueEmpty } from '../engine/submission-validation.js';
import { lazily } from './lazily.js';
import { refusedFields } from './refused-fields.js';
import { stillTyping } from './row-typing.js';
import { validateFieldValue } from '../schema/field-value-registry.js';
import { normalizeFieldValue } from '../utilities/field-value-normalization.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import {
  copyBuildingPlanData as copy,
  equalValue,
  findBuildingPlanFloor,
  findRoom,
  findWall,
} from './model.js';
import { roomBounds, distance } from './geometry.js';
import {
  createBuildingPlanRecordSession,
  replaceBuildingPlanRow,
  resolveBuildingPlanRow,
} from './transactions.js';
import { NEW_BEAM_DEPTH, NEW_BEAM_WIDTH, newWallBeamOperation } from './beam-defaults.js';
import { wallChildForNode, wallChildren } from './wall-children.js';
import { newOpeningHeights } from './opening-heights.js';
import { buildingPlanIssueWords } from './refusal-words.js';

const nodeFor = (meta, key) =>
  meta.repeatables.find((entry) =>
    [entry.preferredKey, entry.dataName, entry.nodeKey].includes(key)
  );
const keyOf = (part) => part.repeatableKey || part.key;

/**
 * Connect normal nested row lifetimes to one floor transaction. Hosts continue to own their
 * engines, validation, lifecycle events, and Save/Cancel controls. `locale` and
 * `measurementSystem` (the form's `measurement_system`) are the session's: the plan's questions
 * are worded in them (G33).
 */
export function createBuildingPlanEditor(options) {
  const createId = options.createId || generateUuidV7;
  const { adoptOnFloor, ...session } = createBuildingPlanRecordSession(options);
  const { currentRecord } = session;
  const { meta } = session;
  const issueWords = buildingPlanIssueWords(options);
  const editors = new Map();
  const listeners = new Set();
  let revision = 0;
  let evaluation = null;
  const publish = (result) => {
    if (result.issues?.length || ['unchanged', 'pending'].includes(result.status)) return result;
    if (result.changes && !result.changes.length) return result;
    revision++;
    for (const listener of listeners) listener();
    return result;
  };
  const fail = (message) => {
    throw new TypeError(message);
  };

  const openingEditorConflict = (ids) => {
    const removing = new Set(ids);
    if (!removing.size) return null;
    for (const editor of editors.values()) {
      const target = session.resolveRow(editor.path);
      if (removing.has(target?.model?.id))
        return {
          status: 'conflict',
          record: session.getRecord(),
          issues: issueWords.issues([
            {
              code: 'opening_editor_active',
              message:
                'Save or cancel the open entry of this door or window, then repeat this move.',
              subject: { type: target.model.type, id: target.model.id },
            },
          ]),
        };
    }
    return null;
  };
  const faceEditorConflict = (snapshot) => {
    const surviving = new Set(
      snapshot.floors.flatMap((floor) =>
        floor.rooms.flatMap((room) => room.faces.map((face) => face.id))
      )
    );
    for (const editor of editors.values()) {
      const target = session.resolveRow(editor.path);
      if (target.faceId && !surviving.has(target.faceId))
        return {
          status: 'conflict',
          record: session.getRecord(),
          issues: issueWords.issues([
            {
              code: 'wall_editor_active',
              message: 'Save or cancel the open entry of this wall, then repeat this edit.',
              subject: { type: 'room_face', id: target.faceId },
            },
          ]),
        };
    }
    return null;
  };
  const includesFaceEdit = (operation) =>
    operation?.type === 'rejoin_cut' ||
    (operation?.type === 'set_property' &&
      operation.faceId &&
      operation.property === 'wall_thickness') ||
    (operation?.type === 'batch' && operation.operations?.some(includesFaceEdit));

  function createOperation(path) {
    const kind = nodeFor(meta, keyOf(path.at(-1)))?.nodeKey;
    if (kind === 'floors') return { type: 'create_floor' };
    const parent = session.resolveRow(path.slice(0, -1));
    const floor = findBuildingPlanFloor(session.getSnapshot(), parent.floorId);
    const base = { floorId: floor.id };
    if (kind === 'rooms') {
      const x = floor.rooms.length
        ? Math.max(
            ...floor.rooms.map((room) => {
              const bounds = roomBounds(room);
              return bounds.x + bounds.width;
            })
          ) + 1
        : 0;
      return { ...base, type: 'create_room', rectangle: { x, y: 0, width: 5, height: 4 } };
    }
    const room = parent.roomId && findRoom(floor, parent.roomId);
    if (kind === 'walls') {
      const bounds = roomBounds(room);
      return {
        ...base,
        type: 'create_wall',
        roomId: room.id,
        vertices: [
          { x: bounds.x + bounds.width * 0.2, y: bounds.y + bounds.height * 0.5 },
          { x: bounds.x + bounds.width * 0.8, y: bounds.y + bounds.height * 0.5 },
        ],
      };
    }
    if (['columns', 'beams', 'objects'].includes(kind)) {
      const bounds = roomBounds(room);
      return {
        ...base,
        type: 'create_element',
        roomId: room.id,
        collection: kind,
        element:
          kind === 'beams'
            ? {
                start: { x: bounds.x + bounds.width / 4, y: bounds.y + bounds.height / 2 },
                end: { x: bounds.x + (bounds.width * 3) / 4, y: bounds.y + bounds.height / 2 },
                width: NEW_BEAM_WIDTH,
                height: NEW_BEAM_DEPTH,
              }
            : {
                position: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
                width: 0.3,
                height: 0.3,
              },
      };
    }
    if (['wall_beams', 'face_beams'].includes(kind)) {
      const face = parent.faceId && room.faces.find((entry) => entry.id === parent.faceId);
      return newWallBeamOperation(base, findWall(floor, face?.wallId || parent.model.id), face);
    }
    if (['doors', 'windows', 'face_doors', 'face_windows'].includes(kind)) {
      const face = parent.faceId && room.faces.find((entry) => entry.id === parent.faceId);
      const wall = findWall(floor, face?.wallId || parent.model.id);
      const binding = face?.bindings[0];
      const segment =
        wall.segments.find((entry) => entry.id === binding?.segmentId) || wall.segments[0];
      const low = binding?.interval[0] || 0;
      const high = binding?.interval[1] ?? distance(segment.start, segment.end);
      const window = kind.endsWith('windows');
      const width = window ? 1.2 : 0.9;
      return {
        ...base,
        type: 'create_opening',
        wallId: wall.id,
        segmentId: segment.id,
        kind: window ? 'window' : 'door',
        // A new door opens into this room (door swing, 2026-12-17).
        side: binding?.side,
        offset: low + Math.max(0, (high - low - width) / 2),
        width,
        // From the bands on its segment (bands unit 5).
        ...newOpeningHeights(floor, {
          wallId: wall.id,
          segmentId: segment.id,
          kind: window ? 'window' : 'door',
        }),
      };
    }
    fail('Create physical walls through a room wall row or the canvas.');
  }

  function openRow({ path, scopeId = createId(), parentScopeId = null, row = null }) {
    const existing = resolveBuildingPlanRow(currentRecord(), path);
    const opened = session.beginScope({ id: scopeId, parentScopeId, subject: { path } });
    if (opened.status !== 'opened') return opened;
    try {
      return fillOpenedRow({ path, scopeId, row, existing, opened });
    } catch (error) {
      // Anything that throws once the scope is open (a listener while the opening publishes, a
      // row that does not materialize) would leave it open, and its parent could then neither
      // save nor cancel. Close it and report the first error.
      if (session.getState().scopes.some((entry) => entry.id === scopeId)) {
        try {
          close(scopeId, false);
        } catch {
          // A listener throwing again while the cancellation publishes: the first error stands.
        }
      }
      throw error;
    }
  }

  function fillOpenedRow({ path, scopeId, row, existing, opened }) {
    if (!existing) {
      const operation = createOperation(path);
      // The row's creation: cancelled with the editor, never undone inside it.
      const created = session.apply(operation, { scopeId, opening: true });
      if (created.status !== 'applied') {
        session.cancelScope(scopeId);
        return created;
      }
      const record = session.getRecord();
      const selectedNode = nodeFor(meta, keyOf(path.at(-1)));
      const parent = resolveBuildingPlanRow(record, path.slice(0, -1));
      const selectedId = created.createdFace?.id || created.created.id;
      const storage = selectedNode.fields.find(
        (entry) => entry.binding?.role === 'storage' || entry.binding?.storageRole === 'storage'
      ).dataName;
      const selected = parent.repeatable[selectedNode.preferredKey].find(
        (entry) => JSON.parse(entry.values[storage]).id === selectedId
      );
      if (!selected) fail('The new BuildingPlan row was not materialized.');
      if (row) {
        const { values, repeatable, ...metadata } = copy(row);
        Object.assign(selected, metadata);
        if (selectedNode.sourceNode) {
          const canonical = nodeFor(meta, selectedNode.sourceNode);
          const storage = canonical.fields.find(
            (field) => field.binding?.role === 'storage'
          ).dataName;
          const adopt = (parent) => {
            for (const [key, rows] of Object.entries(parent.repeatable || {}))
              for (const candidate of rows) {
                if (
                  key === canonical.preferredKey &&
                  JSON.parse(candidate.values[storage]).id === selectedId
                )
                  Object.assign(candidate, metadata);
                else adopt(candidate);
              }
          };
          // Opening rows shown beneath a room face project a canonical host row.
          // A newly opened editor's record identity must survive the projection.
          adopt(record);
        }
        for (const field of selectedNode.fields) {
          if (
            (!field.binding || field.binding.role === 'value') &&
            values?.[field.dataName] != null
          )
            selected.values[field.dataName] = copy(values[field.dataName]);
        }
      }
      adoptOnFloor(record, selectedNode.nodeKey === 'floors' ? selectedId : operation.floorId);
    }
    const selected = resolveBuildingPlanRow(currentRecord(), path);
    if (!selected) {
      session.cancelScope(scopeId);
      fail('The editor path does not identify its new row.');
    }
    // Ordinary editor lifetimes follow row identities when geometry inserts sibling rows.
    let parent = currentRecord();
    const stablePath = path.map((part) => {
      const row = resolveBuildingPlanRow(parent, [part]);
      parent = row;
      return part.identity === 'position'
        ? copy(part)
        : { ...copy(part), instanceId: row.id ?? row.record_id };
    });
    editors.set(scopeId, { path: stablePath, initialRow: copy(selected) });
    // A row that was there opens with the plan as it was: nothing to tell. Told, every entry open
    // below would take the whole plan over again, which on a phone was most of the wait for a room.
    if (!existing) publish(opened);
    return {
      status: 'opened',
      scopeId,
      issues: [],
      record: session.getRecord(),
      row: copy(selected),
    };
  }

  /** The rows open start from the record as it is now: what they are compared with. */
  function restartRows() {
    for (const editor of editors.values()) {
      const row = resolveBuildingPlanRow(currentRecord(), editor.path);
      if (row) editor.initialRow = copy(row);
    }
  }

  function updateRow(scopeId, row, { resetProperties = [] } = {}) {
    const editor = editors.get(scopeId);
    if (!editor) fail('This BuildingPlan editor has ended.');
    const proposal = session.previewRow({
      path: editor.path,
      initialRow: editor.initialRow,
      editedRow: row,
      resetProperties,
      scopeId,
    });
    const result =
      proposal.status === 'ready'
        ? faceEditorConflict(proposal.snapshot) || session.commit(proposal)
        : { ...proposal, record: session.getRecord() };
    if (result.status === 'applied') {
      const { values, repeatable, ...metadata } = copy(row);
      const record = replaceBuildingPlanRow(currentRecord(), editor.path, (target) => ({
        ...target,
        ...metadata,
      }));
      adoptOnFloor(record, session.resolveRow(editor.path).floorId);
      const at = currentRecord();
      lazily(result, 'record', () => copy(at));
      editor.initialRow = copy(resolveBuildingPlanRow(at, editor.path));
    }
    return publish(result);
  }

  function close(scopeId, accept) {
    const result = accept ? session.acceptScope(scopeId) : session.cancelScope(scopeId);
    if (result.status === (accept ? 'accepted' : 'cancelled')) {
      editors.delete(scopeId);
      for (const id of [...editors.keys()])
        if (!session.getState().scopes.some((entry) => entry.id === id)) editors.delete(id);
    }
    return publish(result);
  }

  function removeRow(path, { scopeId = null, preview = false } = {}) {
    const target = session.resolveRow(path);
    const { floorId, roomId, faceId, model, node } = target;
    const base = { floorId };
    let operation;
    if (node.nodeKey === 'floors') operation = { ...base, type: 'remove_floor' };
    else if (node.nodeKey === 'rooms')
      operation = { ...base, type: 'remove_room', roomId: model.id };
    else if (node.nodeKey === 'walls') operation = { ...base, type: 'remove_face', faceId };
    else if (['columns', 'beams', 'objects'].includes(node.nodeKey))
      operation = {
        ...base,
        type: 'remove_element',
        roomId,
        collection: node.nodeKey,
        elementId: model.id,
      };
    else if (wallChildForNode(node.nodeKey)) {
      const floor = findBuildingPlanFloor(session.getSnapshot(), floorId);
      const wall = floor.walls.find((entry) =>
        wallChildren(entry).some((opening) => opening.id === model.id)
      );
      operation = { ...base, type: 'remove_opening', wallId: wall.id, openingId: model.id };
    } else fail('Remove this wall through its room relationship.');
    return preview
      ? session.preview(operation, { scopeId })
      : publish(session.apply(operation, { scopeId }));
  }
  return {
    ...session,
    evaluate(evaluator, values = {}) {
      const stamp = session.getState().revision;
      const input = JSON.stringify(values);
      if (
        evaluation?.evaluator === evaluator &&
        evaluation.stamp === stamp &&
        evaluation.input === input
      )
        return evaluation.promise;
      const promise = session.evaluate(evaluator, values).then((result) => {
        if (result.status !== 'evaluated') return result;
        // What was worked out isn't an edit of the rows open: without it in what they started from,
        // each wrote the whole plan again at once, for nothing.
        if (result.changed) restartRows();
        return result.changed ? publish(result) : result;
      });
      evaluation = { evaluator, stamp, input, promise };
      return promise;
    },
    apply(operation, options) {
      const conflict = openingEditorConflict(
        Array.isArray(operation?.removeOpeningIds) ? operation.removeOpeningIds : []
      );
      if (conflict) return conflict;
      if (includesFaceEdit(operation)) {
        const proposal = session.preview(operation, options);
        if (proposal.status !== 'ready') return proposal;
        return faceEditorConflict(proposal.snapshot) || publish(session.commit(proposal));
      }
      return publish(session.apply(operation, options));
    },
    commit(proposal) {
      if (proposal?.snapshot) {
        const faceConflict = faceEditorConflict(proposal.snapshot);
        if (faceConflict) return faceConflict;
        const surviving = new Set(
          proposal.snapshot.floors.flatMap((floor) =>
            floor.walls.flatMap((wall) =>
              [...wall.doors, ...wall.windows].map((opening) => opening.id)
            )
          )
        );
        const removed = session
          .getSnapshot()
          .floors.flatMap((floor) =>
            floor.walls.flatMap((wall) =>
              [...wall.doors, ...wall.windows]
                .filter((opening) => !surviving.has(opening.id))
                .map((opening) => opening.id)
            )
          );
        const conflict = openingEditorConflict(removed);
        if (conflict) return conflict;
      }
      return publish(session.commit(proposal));
    },
    undo: (...args) => publish(session.undo(...args)),
    redo: (...args) => publish(session.redo(...args)),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getRevision: () => revision,
    /** A copy of the row a path leads to, null where there is none: the rest is not copied. */
    getRow(path) {
      const row = resolveBuildingPlanRow(currentRecord(), path);
      return row ? copy(row) : null;
    },
    openRow,
    updateRow,
    completeRow(scopeId, row, { fieldName = null, finishAll = false } = {}) {
      // What writes nothing gives the record only to who reads it.
      const nothing = (status) => {
        const at = currentRecord();
        const result = { status, issues: [] };
        lazily(result, 'record', () => copy(at));
        return result;
      };
      const editor = editors.get(scopeId);
      if (!editor) return nothing('stale');
      const node = session.resolveRow(editor.path).node;
      const changedFrom = (from) =>
        node.fields.filter(
          (field) =>
            ![
              'CalculatedField',
              'LabelField',
              'TitleField',
              'Section',
              'BuildingPlanSection',
              'RepeatableSection',
            ].includes(field.type) &&
            !['storage', 'geometry', 'derived', 'reference'].includes(field.binding?.role) &&
            !['storage', 'geometry', 'derived', 'reference'].includes(field.binding?.storageRole) &&
            !equalValue(
              normalizeFieldValue(field.field, row.values?.[field.dataName]),
              normalizeFieldValue(field.field, from.values?.[field.dataName])
            )
        );
      let changed;
      try {
        changed = changedFrom(editor.initialRow);
        if (!changed.length && equalValue(row.repeatable, editor.initialRow.repeatable))
          return nothing('unchanged');
        // The form took the plan's row after an edit elsewhere (the canvas): it is in the plan
        // already, and writing it again cost as much as the edit.
        const written = resolveBuildingPlanRow(currentRecord(), editor.path);
        if (!changedFrom(written).length && equalValue(row.repeatable, written.repeatable)) {
          editor.initialRow = copy(written);
          return nothing('unchanged');
        }
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        return nothing('invalid');
      }
      if (
        !finishAll &&
        !fieldName &&
        changed.some((field) => stillTyping(field, row, editor.initialRow))
      )
        return nothing('draft');
      if (
        changed.some(
          (field) =>
            row.errors?.[field.dataName] ||
            ((row.required?.[field.dataName] ?? field.field.required) &&
              row.visible?.[field.dataName] !== false &&
              isFieldValueEmpty(
                field.field,
                normalizeFieldValue(field.field, row.values?.[field.dataName])
              )) ||
            validateFieldValue(
              field.field,
              normalizeFieldValue(field.field, row.values?.[field.dataName])
            )
        )
      )
        return nothing('invalid');
      const result = updateRow(scopeId, row);
      if (result.status !== 'conflict') return result;
      // The fields the refusal is about, for their field errors (2026-11-25).
      const previewRow = (editedRow) =>
        session.previewRow({
          path: editor.path,
          initialRow: editor.initialRow,
          editedRow,
          scopeId,
        });
      const { initialRow } = editor;
      const issues = result.issues || [];
      return {
        ...result,
        refusedFields: refusedFields({ previewRow, initialRow, row, changed, issues }),
      };
    },
    resolveUIRequest(id, response) {
      const result = session.resolveUIRequest(id, response);
      if (result.status === 'applied') restartRows();
      return publish(result);
    },
    removeRow,
    acceptRow: (id) => close(id, true),
    cancelRow: (id) => close(id, false),
    hasEditor: (id) => editors.has(id),
  };
}
