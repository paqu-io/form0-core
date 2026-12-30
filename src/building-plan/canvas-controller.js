import { authorAnswerNames } from './author-answers.js';
import { lazily, recordWhenRead } from './lazily.js';
import { flippedSwingValues } from './opening-swing.js';
import { settleBuildingPlanQuestions } from './questions.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import { createBuildingPlanSession } from './session.js';
import { getBuildingPlanFieldState } from './transactions.js';
import { keepReadPlan, lastReadPlan } from './read-plans.js';
import {
  readBuildingPlanRecord,
  checkBuildingPlanPreview,
  writeBuildingPlanPreviewRecord,
  writeBuildingPlanRecord,
} from './records.js';
import { BUILDING_PLAN_PROPERTIES, copyBuildingPlanData as copy, equalValue } from './model.js';
import { distance, polygonArea, project, segmentFrame } from './geometry.js';
import { normalizeBuildingPlanEditingPolicy } from './editing-policy.js';
import { createBuildingPlanInteraction } from './interaction.js';
import { buildingPlanLengthStep } from './length-text.js';
import {
  freeWallSideDistance,
  newFreeWallFace,
  newFreeWallWidth,
  offsetLine,
} from './free-wall-lines.js';
import { buildingPlanCutPlacement, buildingPlanJoinPlacement } from './cut-placement.js';
import { newOpeningHeights } from './opening-heights.js';
import { buildingPlanFrontView } from './front-view.js';
import { frontViewWithRefs } from './front-view-refs.js';
import { buildingPlan3dView } from './view-3d/index.js';
import { keptViews3d } from './view-3d/kept-views.js';
import { buildingPlan3dStoreys } from './view-3d/storeys.js';
import { buildingPlanColumnCornerPlacement } from './column-resize.js';
import { buildingPlanDrawnEnd } from './draw-commands.js';
import { buildingPlanCanvasSnapshot } from './canvas-snapshot.js';
import { buildingPlanPreviewRows } from './preview-rows.js';
import { buildingPlanEdits, buildingPlanScope, dimOutside } from './canvas-scope.js';
import { openingCutQuestion } from './opening-cut-question.js';
import { otherRoomsChanged } from './changed-rooms.js';
import { buildingPlanIssueWords } from './refusal-words.js';
import { stepCorners } from './derive/step-corners.js';

// The canvas's read-only projection moved to `canvas-snapshot.js`; hosts import it from here.
export { buildingPlanCanvasSnapshot };

// A managed host's canvas previews in this scope of its own session (`previewScopeId`).
const PREVIEW_SCOPE_ID = 'canvas-preview';

/** A view's lists with an object of its own for each element, and what these hold as it is. */
const takeElements = (view) =>
  Object.fromEntries(
    Object.entries(view).map(([name, value]) => [
      name,
      Array.isArray(value)
        ? value.map((item) => (item && typeof item === 'object' ? { ...item } : item))
        : value,
    ])
  );

/**
 * Shared canvas rules. Hosts supply record transactions, navigation, and issue presentation.
 * No DOM, framework, lifecycle event, or record persistence belongs in this controller.
 * `scope`: what is open, `{ floorId, roomId }` (`setScope` changes it): the floor to show, else the
 * first, and what a canvas may edit there (`canvas-scope.js`). A host with rules of its own leaves
 * it out, and gives `floorId` for the floor to show (`showFloor` changes it).
 * `gridSize`: the drawing's units in a metre (`setGridSize` changes it); a view's own
 * (`PlanView.gridSize`) given here saves working the drawing out twice.
 * `measurementSystem`: the step drags land on (`setMeasurementSystem` changes it).
 * `locale`: the language of the door question (`setLocale` changes it, G33), and of the refusals
 * and problems it reports, in the units the measurement system gives (refusals unit). The
 * controller's own session takes both, as they are when it starts, for the questions it asks.
 * `focusRow(path, { collection, id })`: opens the row a double-click asks for (`focus`).
 * `currentRecord()`: a host with core's editor gives that one's (`editor.currentRecord`), read in
 * place of `readRecord`'s: never changed, only replaced, it isn't copied, nor compared but by what
 * was replaced in it.
 * `confirmOpeningRemoval(question)`: asks a door cut, core's question (G34: title, message,
 * buttons, focus); true removes the openings.
 */
export class BuildingPlanCanvasController {
  constructor({
    meta,
    readRecord,
    currentRecord = null,
    writeRecord,
    focusRow = () => {},
    reportIssues = () => {},
    readOnly = false,
    createId = generateUuidV7,
    scopeId = () => null,
    editingPolicy = {},
    confirmOpeningRemoval = () => false,
    managedTransactions = false,
    presentQuestion,
    scope = null,
    floorId = null,
    gridSize = 20,
    measurementSystem = 'si',
    locale = 'en',
  }) {
    Object.assign(this, {
      meta,
      readRecord,
      currentRecord,
      writeRecord,
      focusRow,
      // Refusals in the canvas's language and units, as its session words its own.
      reportIssues: (issues) => reportIssues(this.issueWords.issues(issues)),
      readOnly,
      createId,
      scopeId,
      confirmOpeningRemoval,
      managedTransactions,
      presentQuestion,
    });
    this.editingPolicy = normalizeBuildingPlanEditingPolicy(editingPolicy);
    // The floor below's pulls follow the host's switch (step 2, S4): off, the scene the pulls read
    // has no floor below. The snapshot keeps it, for the host to draw or not.
    this.floorBelowPulls = true;
    this.interaction = createBuildingPlanInteraction({
      scene: () => ({
        ...this.getSnapshot(),
        gridSize: this.gridSize,
        ...(this.floorBelowPulls ? {} : { floorBelow: null }),
      }),
      policy: () => this.editingPolicy,
      stepCorners: (faceId) => this.stepCorners(faceId),
      dragStart: (subject) => this.dragStart(subject),
    });
    this.gridSize = gridSize;
    this.setMeasurementSystem(measurementSystem);
    this.setLocale(locale);
    this.activeFloorIndex = 0;
    // The floor shown, by id, so it stays shown when floors are added or reordered: an entry's own
    // floor (`scope`, `floorId`), else the one its tabs chose; none, the first.
    this.shownFloorId = scope?.floorId || floorId;
    this.scope = null;
    this.listeners = new Set();
    this.pinnedFaceIds = new Set();
    this.disposed = false;
    this.busy = false;
    // The marks of the question open on this canvas (G34), in the view's units.
    this.question = null;
    // The other rooms the last edit changed, or the length being typed (`changed-rooms.js`), as long
    // as a refusal's sentences stay: until the next press.
    this.changedRooms = null;
    // The last edit previewed (`proposalOf`).
    this.lastPreview = null;
    this.views3d = keptViews3d();
    this.syncFromState();
    if (scope) this.setScope(scope);
  }
  /**
   * Opens a floor (`{ floorId }`) or a room (`{ roomId }`, with its `floorId` or without): the floor
   * is shown, and a canvas may edit what belongs there; null, the whole building, to look at.
   * @param {{ floorId?: string | null, roomId?: string | null } | null} scope
   */
  setScope(scope) {
    const { floorId, roomId } = this.scope || {};
    this.scope = buildingPlanScope(scope, this.semanticSnapshot);
    // A host gives the same one at each of its updates.
    if (this.scope.floorId !== floorId || this.scope.roomId !== roomId) this.changedRooms = null;
    if (this.scope.floorId) this.showFloor(this.scope.floorId);
    this.emitUpdate();
  }
  /** What a canvas may edit with what is open (`canvas-scope.js`). */
  get edits() {
    return buildingPlanEdits(this.scope);
  }
  /**
   * The scope this controller's own session previews in. A managed host commits through its
   * editor, in the entry's scope there; this session only previews, so it keeps a scope of its
   * own opened on the plan it started with, the entry's start (a canvas opens with its entry), for
   * the drags that read it (a shared wall dragged back, `derive/entry-return.js`).
   */
  previewScopeId() {
    return this.managedTransactions ? PREVIEW_SCOPE_ID : this.scopeId();
  }
  syncFromState() {
    if (this.busy || this.disposed) return;
    if (this.pinScopeId !== undefined && this.pinScopeId !== this.scopeId()) {
      this.pinnedFaceIds.clear();
      this.pinScopeId = undefined;
    }
    try {
      const record = this.currentRecord?.() ?? copy(this.readRecord());
      const plan = this.planOf(record);
      const before = this.session?.currentPlan();
      if (!this.session) {
        this.session = createBuildingPlanSession({
          snapshot: plan,
          checked: true,
          properties: this.meta.properties,
          answerNames: authorAnswerNames(this.meta),
          createId: this.createId,
          editingPolicy: this.editingPolicy,
          locale: this.locale,
          measurementSystem: this.measurementSystem,
        });
        if (this.managedTransactions) this.session.beginScope({ id: PREVIEW_SCOPE_ID });
      } else {
        const result = this.session.synchronize(plan);
        if (result.issues.length)
          throw Object.assign(new Error(result.issues[0].message), { issues: result.issues });
      }
      this.record = record;
      // Another plan (an undo, a field): not the edit just made, given back by its host.
      if (this.session.currentPlan() !== before) this.changedRooms = null;
      keepReadPlan(this.meta, { record: this.record, plan });
      this.refresh();
      this.follow();
    } catch (error) {
      this.reportIssues(
        error.issues || [
          {
            code: error.code || 'invalid_record',
            message: error.message,
            ...(error.context ? { context: error.context } : {}),
          },
        ]
      );
    }
  }
  /** `syncFromState`, where the host's record changed since it was taken over; true if it did. */
  followRecord() {
    if (this.session && this.followsRecord()) return false;
    this.syncFromState();
    return true;
  }
  /** The host's record taken over (`record`), the plan it holds, and the plan's revision. */
  follow() {
    this.followed = {
      record: this.record,
      plan: this.session.currentPlan(),
      revision: this.session.getState().revision,
      text: null,
    };
  }
  /** Whether nothing changed since the host's record was taken over. */
  followsRecord() {
    const { followed } = this;
    if (this.pinScopeId !== undefined && this.pinScopeId !== this.scopeId()) return false;
    if (followed?.revision !== this.session.getState().revision) return false;
    if (this.currentRecord) return followed.record === this.currentRecord();
    followed.text ??= JSON.stringify(followed.record);
    return followed.text === JSON.stringify(this.readRecord());
  }
  /** The plan a record holds, read only: the floors changed since the last one taken over. */
  planOf(record) {
    const known = this.followed || lastReadPlan(this.meta);
    return readBuildingPlanRecord({ meta: this.meta, record, known });
  }
  /** `plan`: the session's own, not a copy: an edit makes another. */
  refresh(plan = this.session.currentPlan(), record = this.record) {
    this.semanticSnapshot = plan;
    this.lastPreview = null;
    const shown = plan.floors.findIndex((floor) => floor.id === this.shownFloorId);
    if (shown >= 0) this.activeFloorIndex = shown;
    this.activeFloorIndex = Math.max(0, Math.min(this.activeFloorIndex, plan.floors.length - 1));
    this.snapshot = buildingPlanCanvasSnapshot({
      meta: this.meta,
      record,
      plan,
      gridSize: this.gridSize,
      activeFloorIndex: this.activeFloorIndex,
      freeWallBends: true,
      speech: this.speech(),
    });
    this.floors = this.snapshot.floors;
    this.floorCount = this.floors.length;
    for (const collection of [
      'rooms',
      'walls',
      'columns',
      'beams',
      'doors',
      'windows',
      'wallBeams',
    ])
      this[collection] = new Map(this.snapshot[collection].map((item) => [item.id, item]));
    for (const id of this.pinnedFaceIds) if (!this.walls.has(id)) this.pinnedFaceIds.delete(id);
  }
  canEdit() {
    return (
      !this.disposed &&
      !this.busy &&
      !(typeof this.readOnly === 'function' ? this.readOnly() : this.readOnly)
    );
  }
  isBusy() {
    return this.busy;
  }
  getSnapshot() {
    return this.viewOf(copy);
  }
  /** The view as shown now, its elements taken over by `take`: each a copy of its own. */
  viewOf(take) {
    const shown = this.previewView ||
      this.snapshot || {
        floors: [],
        rooms: [],
        walls: [],
        columns: [],
        beams: [],
        doors: [],
        windows: [],
        wallBeams: [],
      };
    const { plasterSurfaces, ...parts } = Object.getOwnPropertyDescriptors(shown);
    const view = take({
      ...Object.defineProperties({}, parts),
      history: this.session?.getState(),
      guides: this.interaction?.getGuides() || [],
      // What a drag lands on when nothing pulls it, in metres (4c).
      lengthStep: this.lengthStep,
      // What the open question names (G34): drawn over the plan, the selection set aside.
      question: this.question,
    });
    // Still to work out when read (`canvas-snapshot.js`).
    if (plasterSurfaces) lazily(view, 'plasterSurfaces', () => copy(shown.plasterSurfaces));
    for (const wall of view.walls) wall.pinned = this.pinnedFaceIds.has(wall.id);
    return dimOutside(view, this.scope);
  }
  /**
   * `listener` hears the view now and at each change. At a step of a drag its elements are its own,
   * to add to, but what they hold (points, bindings) is shared with the preview: only to read.
   */
  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }
  emitUpdate() {
    // A drag's preview is made for its step alone: copying all of it took a twentieth of the step.
    for (const listener of this.listeners)
      listener(this.previewView ? this.viewOf(takeElements) : this.getSnapshot());
  }
  /**
   * Shows what a plan question names on this canvas while it is open (G34): the marks of the floor
   * shown, in the view's units. The host asks; `clearQuestion` when it is answered.
   * @param {{ marks?: Array<object> } | null | undefined} focus a question's `focus`
   */
  showQuestion(focus) {
    const scale = (point) => ({ x: point.x * this.gridSize, y: point.y * this.gridSize });
    const marks = (focus?.marks || [])
      .filter((mark) => mark.floorId === this.floorId)
      .map((mark) => ({
        ...copy(mark),
        polygons: mark.polygons.map((polygon) => polygon.map(scale)),
        tag: { at: scale(mark.tag.at), normal: { ...mark.tag.normal } },
      }));
    this.question = { marks };
    this.emitUpdate();
  }
  clearQuestion() {
    if (!this.question) return;
    this.question = null;
    this.emitUpdate();
  }
  /** The plan's units (`si` or `imperial`): the step drags land on (4c), the problems' values. */
  setMeasurementSystem(measurementSystem) {
    const changed = measurementSystem !== this.measurementSystem;
    this.measurementSystem = measurementSystem;
    this.lengthStep = buildingPlanLengthStep(measurementSystem);
    if (changed) this.speak();
  }
  /** The plan's language: the door question's words (G33), the refusals' and problems'. */
  setLocale(locale) {
    const changed = locale !== this.locale;
    this.locale = locale;
    if (changed) this.speak();
  }
  /** The words of what the canvas reports, and its problems said again in them. */
  speak() {
    this.issueWords = buildingPlanIssueWords(this.speech());
    if (this.session && !this.disposed) {
      this.refresh();
      this.emitUpdate();
    }
  }
  speech() {
    return { locale: this.locale ?? 'en', measurementSystem: this.measurementSystem ?? 'si' };
  }
  setGridSize(size) {
    if (Number.isFinite(size) && size > 0) {
      const same = this.gridSize === size;
      this.gridSize = size;
      // The plan is the one shown already, in other units.
      if (this.session && !same) this.refresh(this.semanticSnapshot);
      this.emitUpdate();
    }
  }
  setActiveFloor(index) {
    this.pinnedFaceIds.clear();
    this.activeFloorIndex = index;
    this.shownFloorId = this.semanticSnapshot?.floors[index]?.id ?? null;
    this.refresh();
    this.emitUpdate();
  }
  /**
   * Shows the floor with this id (an entry's own floor), now and when the plan changes; none, or
   * one the plan doesn't have yet, keeps the floor shown.
   * @param {string | null} floorId
   */
  showFloor(floorId) {
    if (floorId === this.shownFloorId) return;
    this.pinnedFaceIds.clear();
    this.shownFloorId = floorId;
    if (this.session) this.refresh();
    this.emitUpdate();
  }
  getActiveFloorPath() {
    return this.floors[this.activeFloorIndex]?.path || [];
  }
  getActiveFloor() {
    return this.floors[this.activeFloorIndex] || null;
  }
  /** The floor shown as core's model has it, its last edit applied (read only), or null. */
  getActiveFloorModel() {
    return this.semanticSnapshot?.floors.find((floor) => floor.id === this.floorId) || null;
  }
  dispose() {
    this.disposed = true;
    this.session?.cancelUIRequests();
    this.listeners.clear();
    this.interaction.reset();
    this.pinnedFaceIds.clear();
  }
  setEditingPolicy(policy) {
    this.editingPolicy = normalizeBuildingPlanEditingPolicy(policy);
    this.lastPreview = null;
    this.session?.setEditingPolicy(this.editingPolicy);
    this.interaction.reset();
    this.emitUpdate();
  }
  async settleFieldUpdates() {
    return this.pending;
  }
  get floorId() {
    return this.floors[this.activeFloorIndex]?.id;
  }
  async apply(operation) {
    if (!this.canEdit() || !this.session) return null;
    this.followRecord();
    operation = {
      ...operation,
      pinnedFaceIds: [...this.pinnedFaceIds],
      thicknessAnchor: operation.thicknessAnchor ?? this.editingPolicy.thicknessAnchor,
    };
    this.previewView = null;
    const { proposal: first, view } = this.proposalOf(operation);
    let proposal = first;
    const cut = proposal.issues?.find(
      (issue) => issue.code === 'opening_cut_requires_confirmation'
    );
    if (cut) {
      // Asked with the edit done, the openings gone (G34), as every plan question.
      const removing = this.session.preview(
        { ...operation, removeOpeningIds: cut.openingIds },
        { scopeId: this.previewScopeId() }
      );
      if (removing.status !== 'ready') {
        this.reportIssues(removing.issues);
        this.emitUpdate();
        return null;
      }
      const question = openingCutQuestion({
        cut,
        current: this.session.getSnapshot(),
        candidate: removing.snapshot,
        locale: this.locale,
      });
      const before = JSON.stringify(this.readRecord());
      this.busy = true;
      // A question, no refusal: what a drag's preview reported of the cut goes.
      this.reportIssues([]);
      try {
        this.previewView = this.proposalView(removing);
      } catch {
        this.previewView = null;
      }
      this.showQuestion(question.focus);
      let confirmed;
      try {
        confirmed = await this.confirmOpeningRemoval(copy(question));
      } finally {
        this.busy = false;
        this.question = null;
        this.emitUpdate();
      }
      if (
        this.disposed ||
        !this.canEdit() ||
        JSON.stringify(this.readRecord()) !== before ||
        !confirmed
      ) {
        // Kept, the previous layout is no refusal.
        this.previewView = null;
        if (!this.disposed) this.emitUpdate();
        return null;
      }
      operation = {
        ...operation,
        removeOpeningIds: cut.openingIds,
      };
      proposal = this.session.preview(operation, { scopeId: this.previewScopeId() });
    }

    if (proposal.status !== 'ready') {
      this.reportIssues(proposal.issues);
      this.emitUpdate();
      return null;
    }
    this.busy = true;
    try {
      this.previewView = (proposal === first && view) || this.proposalView(proposal);
    } catch {
      this.previewView = null;
    }
    this.emitUpdate();
    const before = this.session.currentPlan();
    let committed = null;
    try {
      if (!this.managedTransactions) {
        const observedRecord = JSON.stringify(this.readRecord());
        committed = await settleBuildingPlanQuestions(
          this.session,
          this.session.commit(proposal),
          typeof this.presentQuestion === 'function'
            ? async (question, lifetime) => {
                const response = await this.presentQuestion(question, {
                  ...lifetime,
                  isCurrent: () =>
                    lifetime.isCurrent() &&
                    !this.disposed &&
                    observedRecord === JSON.stringify(this.readRecord()),
                });
                if (this.disposed || observedRecord !== JSON.stringify(this.readRecord()))
                  this.session.cancelUIRequests();
                return response;
              }
            : undefined
        );
        if (
          this.disposed ||
          (typeof this.readOnly === 'function' ? this.readOnly() : this.readOnly) ||
          committed.status !== 'applied'
        ) {
          this.session.synchronize(before, { operation });
          this.reportIssues(committed.issues || []);
          return null;
        }
      }
      // Managed hosts commit the operation themselves and ask its questions there, so the proposal
      // may still hold them; the host's result (its record, or 'pending') replaces this one.
      const { meta, record, followed } = this;
      const next = this.managedTransactions
        ? recordWhenRead(record, () =>
            writeBuildingPlanPreviewRecord({
              meta,
              record,
              plan: this.session.previewedPlan(proposal),
              // The host writes the record itself: in this one the other floors stay as read.
              written: followed?.record === record ? followed.plan : null,
            })
          )
        : writeBuildingPlanRecord({ meta, record, plan: committed.snapshot });
      this.pending = Promise.resolve(
        this.writeRecord(next, { operation, proposal, floorId: operation.floorId })
      );
      const accepted = await this.pending;
      if (
        this.disposed ||
        accepted === false ||
        accepted?.issues?.length ||
        accepted?.status === 'pending' ||
        accepted?.status === 'cancelled' ||
        accepted?.status === 'unchanged' ||
        accepted?.status === 'conflict'
      ) {
        if (committed) this.session.synchronize(before, { operation });
        if (accepted?.issues) this.reportIssues(accepted.issues);
        return null;
      }
      let result = committed;
      const taken = accepted?.record ? (this.currentRecord?.() ?? accepted.record) : null;
      const plan = taken && this.planOf(taken);
      if (plan) {
        const synchronized = this.session.synchronize(plan, {
          operation,
          asked: accepted.asked === true,
        });
        result = {
          ...accepted,
          status: synchronized.status === 'synchronized' ? 'applied' : 'conflict',
          issues: synchronized.issues,
        };
      } else if (!result) result = this.session.commit(proposal);
      if (result.status !== 'applied') {
        this.reportIssues(result.issues);
        return null;
      }
      this.record = taken || next;
      this.refresh();
      if (plan) this.follow();
      this.changedRooms = this.otherRoomsChanged(before, this.session.currentPlan());
      this.reportIssues([]);
      const created = result.createdFace || result.created;
      if (created)
        return (
          [
            ...this.floors,
            ...this.rooms.values(),
            ...this.walls.values(),
            ...this.columns.values(),
            ...this.beams.values(),
            ...this.doors.values(),
            ...this.windows.values(),
          ].find((entry) => entry.id === created.id || entry.subjectId === created.id) || created
        );
      return result;
    } catch (error) {
      // Hosts apply from pointer handlers: a throw here left the drag attached to the pointer
      // (web retest 2026-11-16). Report it and follow the host's record again.
      this.busy = false;
      this.syncFromState();
      this.reportIssues(error.issues || [{ code: 'invalid_operation', message: error.message }]);
      return null;
    } finally {
      this.busy = false;
      this.pending = null;
      this.previewView = null;
      this.emitUpdate();
    }
  }
  fieldState(path, name) {
    return getBuildingPlanFieldState(this.meta, this.record, this.semanticSnapshot, path, name);
  }
  /**
   * The front view of a wall row on the floor shown (A1, `front-view.js`), computed when asked,
   * each part with its canvas element (`front-view-refs.js`); null when the floor has no such row.
   * @param {string} faceId
   */
  frontView(faceId) {
    const floor = this.semanticSnapshot?.floors[this.activeFloorIndex];
    const view = floor ? buildingPlanFrontView(floor, faceId) : null;
    return view && frontViewWithRefs(view, this);
  }
  /**
   * The 3D view of the floor shown, or of one of its rooms (`view-3d/index.js`), computed when
   * asked; null when there is no room to show.
   * @param {{ roomId?: string | null, element?: { collection: string, id: string } | null,
   *   floorsBelow?: boolean | null }} [options] `element`: what an entry is about, as the canvas
   *   names it; `floorsBelow`: the floor in its building (`view-3d/storeys.js`), with the floors
   *   below or without; null: on its own
   * @returns {object | null} the same one until something it shows changes: to be read only
   */
  view3d({ roomId = null, element = null, floorsBelow = null } = {}) {
    const floors = this.semanticSnapshot?.floors || [];
    const floor = floors[this.activeFloorIndex];
    if (!floor) return null;
    const { ofFloor, ofBuilding } = this.views3d;
    if (floorsBelow !== null)
      return ofBuilding(floors, `${floor.id} ${floorsBelow}`, () =>
        buildingPlan3dStoreys(floors, floor, { below: floorsBelow, ofFloor })
      );
    // A door, window or wall beam is one entry per wall face; the others go by their own id.
    const entry = element && this[element.collection]?.get?.(element.id);
    const subjectId = entry?.subjectId ?? element?.id;
    return ofFloor(floor, `room ${roomId} ${subjectId}`, () =>
      buildingPlan3dView(floor, { roomId, subjectId })
    );
  }
  /**
   * Whether drawing and dragging pull to the floor below (F3): on by default; a host turns it off
   * with the floor below's switch (step 2, S4). Every pull reads the floor below from the
   * interaction's scene, so all of them follow.
   * @param {boolean} on
   */
  setFloorBelowPulls(on) {
    this.floorBelowPulls = on !== false;
    this.interaction.reset();
  }
  metric(point) {
    return { x: point.x / this.gridSize, y: point.y / this.gridSize };
  }
  /**
   * The proposal of an edit about to be applied, with what it draws when that is known: the last
   * preview's when it was of the same edit, as the last step of a drag is of its release.
   */
  proposalOf(operation) {
    const { lastPreview: last } = this;
    const scopeId = this.previewScopeId();
    this.lastPreview = null;
    if (
      last?.scopeId === scopeId &&
      this.session.isCurrent(last.proposal) &&
      equalValue(last.operation, operation)
    )
      return { proposal: last.proposal, view: last.record === this.record ? last.view : null };
    return { proposal: this.session.preview(operation, { scopeId }), view: null };
  }
  previewOperation(operation) {
    if (!this.canEdit() || !this.session) return { status: 'blocked', issues: [] };
    operation = {
      ...operation,
      pinnedFaceIds: [...this.pinnedFaceIds],
      thicknessAnchor: operation.thicknessAnchor ?? this.editingPolicy.thicknessAnchor,
    };
    const scopeId = this.previewScopeId();
    this.lastPreview = null;
    const proposal = this.session.preview(operation, { scopeId });
    if (proposal.status !== 'ready') {
      this.reportIssues(proposal.issues);
      return proposal;
    }
    // Hosts preview from pointer handlers, and the drop handler previews first: a preview that
    // threw lost the drop (web retest 2026-11-16). It reports instead and keeps the last preview.
    let previewView;
    try {
      previewView = this.proposalView(proposal);
    } catch (error) {
      const issues = error.issues || [{ code: 'invalid_preview', message: error.message }];
      this.reportIssues(issues);
      return { status: 'conflict', issues };
    }
    this.previewView = previewView;
    this.lastPreview = { operation, scopeId, proposal, view: previewView, record: this.record };
    this.reportIssues([]);
    this.emitUpdate();
    return proposal;
  }
  /** What `proposal` would draw: a drag's preview, and the edit while its host asks (G27). */
  proposalView(proposal) {
    // Read only, and not copied: a drag draws one at each of its steps.
    const plan = this.session.previewedPlan(proposal);
    if (!this.session.previewSettled(proposal))
      checkBuildingPlanPreview(plan, this.meta, [this.floorId]);
    return buildingPlanCanvasSnapshot({
      meta: this.meta,
      record: buildingPlanPreviewRows({
        meta: this.meta,
        record: this.record,
        plan,
        activeFloorIndex: this.activeFloorIndex,
      }),
      plan,
      gridSize: this.gridSize,
      activeFloorIndex: this.activeFloorIndex,
      freeWallBends: true,
      floorBelow: this.snapshot?.floorBelow ?? null,
      speech: this.speech(),
    });
  }
  clearPreview({ clearIssues = false } = {}) {
    this.previewView = null;
    this.interaction.reset();
    if (clearIssues) {
      this.changedRooms = null;
      this.reportIssues([]);
    }
    this.emitUpdate();
  }
  createFloor(values = {}) {
    return this.apply({ type: 'create_floor', values });
  }
  createRoom(rect) {
    return this.apply(this.roomCreation(rect));
  }
  /**
   * A room drawn by typing (step 4, 4g-1, TD6): core's verdict on the `create_room` that
   * `createRoom(rect)` would send; a refusal is reported, the plan isn't previewed (the host
   * keeps drawing its draft).
   */
  checkCreateRoom(rect) {
    return this.checkOperation(this.roomCreation(rect));
  }
  roomCreation(rect) {
    return {
      type: 'create_room',
      attach: true,
      attachmentTolerance: 0.25,
      floorId: this.floorId,
      rectangle: {
        ...this.metric(rect),
        width: rect.width / this.gridSize,
        height: rect.height / this.gridSize,
      },
    };
  }
  /** Core's verdict on an operation, reported; nothing previewed on the plan, nothing written. */
  checkOperation(operation) {
    if (!this.canEdit() || !this.session) return { status: 'blocked', issues: [] };
    const proposal = this.session.preview(
      {
        ...operation,
        pinnedFaceIds: [...this.pinnedFaceIds],
        thicknessAnchor: operation.thicknessAnchor ?? this.editingPolicy.thicknessAnchor,
      },
      { scopeId: this.previewScopeId() }
    );
    this.reportIssues(proposal.status === 'ready' ? [] : proposal.issues);
    return proposal;
  }
  updateRoom(id, rect) {
    const operation = this.roomOperation(id, rect);
    return operation && this.apply(operation);
  }
  previewRoom(id, rect) {
    const operation = this.roomOperation(id, rect);
    return operation && this.previewOperation(operation);
  }
  roomOperation(id, rect) {
    const room = this.rooms.get(id);
    if (!room) return null;
    // A drag that keeps the size within 1 mm is a move (hosts round the dragged rectangle).
    const tolerance = this.gridSize * 1e-3;
    const sameSize =
      Math.abs(rect.width - room.rect.width) < tolerance &&
      Math.abs(rect.height - room.rect.height) < tolerance;
    return sameSize
      ? {
          type: 'move_room',
          attach: true,
          attachmentTolerance: 0.25,
          floorId: this.floorId,
          roomId: id,
          delta: this.metric({ x: rect.x - room.rect.x, y: rect.y - room.rect.y }),
        }
      : {
          type: 'resize_room',
          floorId: this.floorId,
          roomId: id,
          rectangle: {
            ...this.metric(rect),
            width: rect.width / this.gridSize,
            height: rect.height / this.gridSize,
          },
        };
  }
  /**
   * A free wall drawn by its centreline (4a-3): the row keeps the face it lies along. Its two ends
   * (canvas units) are a `create_free_wall` (4g-2, TD7), the command an AI runs too.
   */
  createWall(roomId, points) {
    if (points.length === 2) return this.apply(this.freeWallCreation(roomId, points));
    const floor = this.session?.readFloor(this.floorId);
    const width = newFreeWallWidth(floor, roomId, this.meta.properties);
    return this.apply({
      type: 'create_wall',
      floorId: this.floorId,
      roomId,
      vertices: newFreeWallFace(
        points.map((p) => this.metric(p)),
        width
      ),
    });
  }
  /**
   * A free wall drawn by typing (4g-2, TD6, TD7): core's verdict on its `create_free_wall`, the
   * typed `length` (metres) from its first end towards the second (canvas units), and the `end`
   * core works out (canvas units; null when it has none). Nothing previewed, nothing written.
   */
  checkFreeWall(roomId, points, { length = null } = {}) {
    return this.checkLine(this.freeWallCreation(roomId, points, length));
  }
  freeWallCreation(roomId, [start, end], length = null) {
    return {
      type: 'create_free_wall',
      floorId: this.floorId,
      roomId,
      start: this.metric(start),
      end: this.metric(end),
      ...(length == null ? {} : { length }),
    };
  }
  /** Core's verdict on a free wall or beam drawn, with where its end goes (canvas units). */
  checkLine(command) {
    let end = null;
    try {
      const at = buildingPlanDrawnEnd(command);
      end = { x: at.x * this.gridSize, y: at.y * this.gridSize };
    } catch {
      end = null;
    }
    return { ...this.checkOperation(command), end };
  }
  getCornerPlacement(point, { roomId, preferredRoomId, zoom = 1 } = {}) {
    const corner = (this.snapshot.corners || [])
      .filter(
        (corner) =>
          (!roomId || corner.roomId === roomId) && distance(corner.point, point) * zoom <= 9
      )
      .sort(
        (a, b) =>
          Number(b.roomId === preferredRoomId) - Number(a.roomId === preferredRoomId) ||
          distance(a.point, point) - distance(b.point, point)
      )[0];
    if (!corner) return null;
    // Reserve the centre of short portions for wall selection: adjacent vertex handles
    // otherwise cover the entire return at ordinary zoom levels.
    const wallCentre = this.snapshot.walls.some((wall) => {
      if (wall.roomId !== corner.roomId || wall.points.length !== 2) return false;
      const frame = segmentFrame(...wall.points),
        value = project(frame, point);
      return (
        frame.length * zoom < 18 &&
        value.along / frame.length > 0.25 &&
        value.along / frame.length < 0.75 &&
        Math.abs(value.offset) * zoom <= 3
      );
    });
    return wallCentre ? null : copy(corner);
  }
  toggleWallPin(id) {
    if (!this.canEdit() || !this.walls.has(id)) return false;
    this.pinScopeId = this.scopeId();
    if (this.pinnedFaceIds.has(id)) this.pinnedFaceIds.delete(id);
    else this.pinnedFaceIds.add(id);
    this.emitUpdate();
    return true;
  }
  previewCorner(roomId, vertexId, point) {
    return this.previewOperation({
      ...this.cornerOperation(roomId, vertexId),
      point: this.metric(point),
    });
  }
  updateCorner(roomId, vertexId, point) {
    return this.apply({ ...this.cornerOperation(roomId, vertexId), point: this.metric(point) });
  }
  /** A room corner moves; a free wall's split point bends the wall (4a-4). */
  cornerOperation(roomId, vertexId) {
    const bend = (this.snapshot.corners || []).find((corner) => corner.id === vertexId)?.freeWall;
    return bend
      ? { type: 'move_free_wall_point', floorId: this.floorId, roomId, cutId: bend.cutId }
      : { type: 'move_corner', floorId: this.floorId, roomId, vertexId };
  }
  updateWall(id, points) {
    const operation = this.wallOperation(id, points);
    return operation && this.apply(operation);
  }
  /** Where a drag of this wall row closes the step beside it (canvas units), for its pull. */
  stepCorners(faceId) {
    const floor = this.session?.readFloor(this.floorId);
    const edgeId = this.walls.get(faceId)?.bindings?.[0]?.edgeId;
    if (!floor || !edgeId) return [];
    const specifications = { ...BUILDING_PLAN_PROPERTIES, ...this.meta.properties };
    return stepCorners(floor, { faceId, edgeId }, specifications).map(({ x, y }) => ({
      x: x * this.gridSize,
      y: y * this.gridSize,
    }));
  }
  /**
   * Where a wall row (`faceId`: its ends) or a corner (`roomId`, `vertexId`) stood before the drags
   * the next one goes on with (canvas units), for its pull; empty when it goes on with none.
   */
  dragStart({ faceId, roomId, vertexId }) {
    const { floorId } = this;
    const operation = faceId
      ? { type: 'resize_face', floorId, faceId }
      : { type: 'move_corner', floorId, roomId, vertexId };
    const started = this.session?.dragStart(
      { ...operation, pinnedFaceIds: [...this.pinnedFaceIds] },
      { scopeId: this.previewScopeId() }
    );
    return (started || []).map(({ x, y }) => ({ x: x * this.gridSize, y: y * this.gridSize }));
  }
  previewWall(id, points) {
    const operation = this.wallOperation(id, points);
    return operation && this.previewOperation(operation);
  }
  getCutPlacement(point, options = {}) {
    return buildingPlanCutPlacement({ ...this.snapshot, gridSize: this.gridSize }, point, {
      snapping: this.editingPolicy.snapping,
      ...options,
    });
  }
  getJoinPlacement(point, options = {}) {
    return buildingPlanJoinPlacement(this.snapshot, point, options);
  }
  /**
   * A typed length (step 4, `length-commands.js`): { roomId, from, to, keep, length }, its ends
   * from a side's stations; previewed as a drag is, applied as one edit.
   */
  previewLength(command) {
    const operation = { ...command, type: 'set_length', floorId: this.floorId };
    const proposal = this.previewOperation(operation);
    this.changedRooms =
      proposal.status === 'ready'
        ? this.otherRoomsChanged(this.session.currentPlan(), this.session.previewedPlan(proposal))
        : null;
    return proposal;
  }
  /** The other rooms an edit in the room open changed (`changedRooms`), or null for none. */
  otherRoomsChanged(before, after) {
    const at = { floorId: this.floorId, roomId: this.scope?.roomId };
    const rooms = otherRoomsChanged(before, after, at);
    return rooms.length ? rooms : null;
  }
  applyLength(command) {
    return this.apply({ ...command, type: 'set_length', floorId: this.floorId });
  }
  /**
   * A column's dragged corner (step 4, 4f, `column-resize.js`): { keep, point, from, zoom,
   * bypass }; where it lands, the column's new rect (canvas units) and size (metres), or null.
   */
  getColumnCornerPlacement(id, options = {}) {
    return buildingPlanColumnCornerPlacement(
      { ...this.snapshot, gridSize: this.gridSize },
      { ...options, columnId: id, snapping: this.editingPolicy.snapping }
    );
  }
  /** `resize_column` (4f): { roomId, columnId, keep, width, height }, as one edit. */
  previewColumnResize(command) {
    return this.previewOperation({ ...command, type: 'resize_column', floorId: this.floorId });
  }
  resizeColumn(command) {
    return this.apply({ ...command, type: 'resize_column', floorId: this.floorId });
  }
  /** A split at a typed distance (step 4, 4e): previewed as a typed length is, before Enter. */
  previewSplit(id, { offset } = {}) {
    return this.previewOperation({ type: 'split_face', floorId: this.floorId, faceId: id, offset });
  }
  splitWall(id, { offset } = {}) {
    return this.apply({ type: 'split_face', floorId: this.floorId, faceId: id, offset });
  }
  rejoinCut(id) {
    return this.apply({ type: 'rejoin_cut', floorId: this.floorId, cutId: id });
  }
  wallOperation(id, points) {
    const info = this.walls.get(id);
    if (!info) return null;
    const floor = this.session.readFloor(this.floorId);
    const room = floor.rooms.find((entry) => entry.id === info.roomId);
    const face = room.faces.find((entry) => entry.id === id);
    // A free wall moves by its centreline (4a-3); its row's face keeps its side and distance.
    if (face.freePath)
      return {
        type: 'update_wall',
        faceId: id,
        floorId: floor.id,
        wallId: face.wallId,
        vertices: offsetLine(
          points.map((p) => this.metric(p)),
          freeWallSideDistance(
            info.points.map((p) => this.metric(p)),
            info.sidePoints?.map((p) => this.metric(p))
          )
        ),
      };
    const binding = face.bindings[0];
    const old = segmentFrame(this.metric(info.points[0]), this.metric(info.points[1]));
    const offsets = points.map(
      (point, index) =>
        project(old, this.metric(point)).offset -
        project(old, this.metric(info.points[index] || info.points[0])).offset
    );
    const delta = offsets.reduce(
      (selected, value) => (Math.abs(value) > Math.abs(selected) ? value : selected),
      0
    );
    // The direction of an outward displacement follows the room's actual winding.
    return {
      type: 'resize_face',
      floorId: floor.id,
      faceId: id,
      edgeId: binding.edgeId,
      distance: -Math.sign(polygonArea(room.vertices)) * delta,
    };
  }
  createColumn(roomId, values = {}) {
    return this.element('columns', roomId, null, values);
  }
  updateColumn(id, values = {}) {
    return this.element('columns', this.columns.get(id)?.roomId, id, values);
  }
  createBeam(roomId, values = {}) {
    return this.element('beams', roomId, null, values);
  }
  updateBeam(id, values = {}) {
    return this.element('beams', this.beams.get(id)?.roomId, id, values);
  }
  previewElement(collection, id, updates) {
    return this.element(collection, this[collection]?.get(id)?.roomId, id, updates, true);
  }
  /**
   * A room beam drawn by typing (4g-2, TD6, TD7): `values` as `createBeam` takes them, the typed
   * `length` (metres) from its start towards its end; core's verdict and the `end` it works out
   * (canvas units; null when it has none). Nothing previewed, nothing written.
   */
  checkBeam(roomId, values = {}, { length = null } = {}) {
    const command = this.elementOperation('beams', roomId, null, values);
    if (!command) return { status: 'blocked', issues: [], end: null };
    return this.checkLine(length == null ? command : { ...command, length });
  }
  element(collection, roomId, id, updates, preview = false) {
    const operation = this.elementOperation(collection, roomId, id, updates);
    return operation && this[preview ? 'previewOperation' : 'apply'](operation);
  }
  /** A column's or beam's edit; a new beam is a `create_beam` (4g-2, TD7). */
  elementOperation(collection, roomId, id, updates) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const old = id ? this[collection].get(id) : {};
    const input = { ...old, ...updates };
    const bounds = {
      ...this.metric(room.rect),
      width: room.rect.width / this.gridSize,
      height: room.rect.height / this.gridSize,
    };
    const point = (u, v) => ({ x: bounds.x + u * bounds.width, y: bounds.y + v * bounds.height });
    const prefix = collection === 'columns' ? 'column' : 'beam';
    const values = {
      ...(old.values || {}),
      [`${prefix}_label`]: input.label ?? '',
      [`${prefix}_width`]: input.width ?? 0.3,
      [`${prefix}_depth`]: input.height ?? 0.3,
    };
    let shape;
    // The canvas places elements in fractions of the room's box; the record keeps floor metres
    // (unit 5, 2026-12-12).
    if (collection === 'columns') {
      const position = point(input.centerU ?? 0.5, input.centerV ?? 0.5);
      Object.assign(values, {
        column_center_x: position.x,
        column_center_y: position.y,
        column_height: input.vertical ?? 3,
      });
      shape = {
        position,
        width: values.column_width,
        height: values.column_depth,
        rotation: input.rotation ?? 0,
      };
    } else {
      const start = point(input.startU ?? 0.25, input.startV ?? 0.5);
      const end = point(input.endU ?? 0.75, input.endV ?? 0.5);
      Object.assign(values, {
        beam_start_x: start.x,
        beam_start_y: start.y,
        beam_end_x: end.x,
        beam_end_y: end.y,
      });
      shape = { start, end, width: values.beam_width, height: values.beam_depth };
      values.beam_length = distance(shape.start, shape.end);
      if (!id)
        return {
          type: 'create_beam',
          floorId: this.floorId,
          roomId,
          start: shape.start,
          end: shape.end,
          width: shape.width,
          depth: shape.height,
          values,
        };
    }
    return {
      type: id ? 'update_element' : 'create_element',
      floorId: this.floorId,
      roomId,
      collection,
      ...(id ? { elementId: id } : {}),
      element: { ...shape, values },
      values,
    };
  }
  createDoor(faceId, options) {
    return this.createOpening('door', faceId, options);
  }
  createWindow(faceId, options) {
    return this.createOpening('window', faceId, options);
  }
  /** The new door or window as this room sees it: a shared wall's is in both rooms' lists. */
  async createOpening(kind, faceId, options) {
    const created = await this.opening(kind, faceId, null, options);
    const seen = [...this[`${kind}s`].values()].find(
      (entry) => entry.wallId === faceId && entry.subjectId === created?.subjectId
    );
    return seen || created;
  }
  updateDoor(id, options) {
    const entry = this.doors.get(id);
    return entry && this.opening('door', entry.wallId, entry, options);
  }
  updateWindow(id, options) {
    const entry = this.windows.get(id);
    return entry && this.opening('window', entry.wallId, entry, options);
  }
  /**
   * Door swing (web unit A, 2026-12-17): flips a door's hinge side (`hinge`) or the side it opens
   * to (`swing`). Stored terms, so the same from either room's entry; one edit, undone as any.
   */
  flipDoor(id, which) {
    return this.flipOpening('doors', id, which);
  }
  /**
   * Windows (2026-12-17): as `flipDoor`; null for a double casement's hinge (hinged at both
   * jambs), which has nothing to flip.
   */
  flipWindow(id, which) {
    return this.flipOpening('windows', id, which);
  }
  flipOpening(collection, id, which) {
    const entry = this[collection]?.get(id);
    if (!entry) return null;
    const opening = this.session
      ?.readFloor(this.floorId)
      ?.walls.find((wall) => wall.id === entry.physicalWallId)
      ?.[collection].find((item) => item.id === entry.subjectId);
    const values =
      opening &&
      flippedSwingValues(collection === 'doors' ? 'door' : 'window', opening.values, which);
    if (!values) return null;
    return this.apply({
      type: 'update_opening',
      floorId: this.floorId,
      wallId: entry.physicalWallId,
      openingId: opening.id,
      values,
    });
  }
  previewOpening(collection, id, updates) {
    const entry = this[collection]?.get(id);
    return (
      entry &&
      this.opening(collection === 'doors' ? 'door' : 'window', entry.wallId, entry, updates, true)
    );
  }
  opening(kind, faceId, previous, options = {}, preview = false) {
    const wall = this.walls.get(faceId);
    if (!wall) return null;
    const input = { ...(previous || {}), ...options };
    const binding = wall.bindings[input.segmentIndex ?? 0];
    if (!binding) return null;
    const span = binding.interval[1] - binding.interval[0];
    // Canvas ratios carry float noise into metres: the stored width and distance from the wall
    // start are kept to the millimetre, inside this room side's portion of the wall.
    const mm = (value) => Math.round(value * 1000) / 1000;
    const width = mm(
      options.width ??
        previous?.width ??
        ((input.endRatio ?? 0.5) - (input.startRatio ?? 0.2)) * span
    );
    const offset = Math.max(
      binding.interval[0],
      Math.min(
        mm(
          binding.direction > 0
            ? binding.interval[0] + (input.startRatio ?? 0.2) * span
            : binding.interval[1] - (input.startRatio ?? 0.2) * span - width
        ),
        binding.interval[1] - width
      )
    );
    // A new opening's heights from the bands on its segment (bands unit 5); an edit sends the
    // opening's own, blank ones included.
    const heights = previous
      ? { height: null, sillHeight: null }
      : newOpeningHeights(this.session?.readFloor(this.floorId), {
          wallId: wall.physicalWallId,
          segmentId: binding.segmentId,
          kind,
        });
    return this[preview ? 'previewOperation' : 'apply']({
      type: previous ? 'update_opening' : 'create_opening',
      floorId: this.floorId,
      wallId: wall.physicalWallId,
      // A new door opens into this room (door swing, 2026-12-17): the room's side of the wall.
      ...(previous ? { openingId: previous.subjectId } : { kind, side: binding.side }),
      segmentId: binding.segmentId,
      offset,
      width,
      height: input.height ?? heights.height,
      sillHeight: input.distanceFromFloor ?? heights.sillHeight,
      values: { [`${kind}_label`]: input.label || '' },
    });
  }
  /**
   * A double-click: asks the host to open the element's row (`focusRow(path, { collection, id })`).
   * With no room open, on the building or a floor, anything in a room opens that room (decided
   * 2026-11-22); a host with rules of its own (no `scope`) gets the element itself.
   */
  focus(collection, id) {
    const entry =
      collection === 'floors'
        ? this.floors.find((floor) => floor.id === id)
        : this[collection].get(id);
    if (!entry) return;
    const room = this.scope && !this.scope.roomId ? this.rooms.get(entry.roomId) : null;
    if (room) return this.focusRow(copy(room.path), { collection: 'rooms', id: room.id });
    this.focusRow(copy(entry.path), { collection, id });
  }
  focusRoom(id) {
    this.focus('rooms', id);
  }
  focusWall(id) {
    this.focus('walls', id);
  }
  focusColumn(id) {
    this.focus('columns', id);
  }
  focusBeam(id) {
    this.focus('beams', id);
  }
  focusDoor(id) {
    this.focus('doors', id);
  }
  focusWindow(id) {
    this.focus('windows', id);
  }
}
