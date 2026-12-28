/**
 * `form0-core/session` (2026-12-27): a record being edited, for the hosts that show or fill a form.
 * One implementation of its rows, events, questions, saving and building plan, in Node, in a browser
 * and on a phone; what is stored, sent or shown is the host's.
 */
export { createCanvasFloorStager } from './building-plan-updates.js';
export {
  completeEventOperations,
  copyEventData,
  createEventSession,
  mergeCustomValidation,
  normalizeEventOptions,
} from './event-session.js';
export { createRecordBackend, hasRecordCollections } from './record-coordinator.js';
export { failed } from './failed.js';
export { createRecordEditor } from './record-editor.js';
export { restoreRecord } from './restore-record.js';
export { serializeRecord } from './serialize-record.js';
export { answered } from './whole-plan.js';
