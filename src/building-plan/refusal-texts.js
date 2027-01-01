import { COMMAND_REFUSAL_TEXTS } from './commands/refusal-texts-commands.js';
import { REFUSAL_TEXTS_ES } from './refusal-texts-es.js';
import { REFUSAL_TEXTS_FR } from './refusal-texts-fr.js';
import { REFUSAL_TEXTS_IT } from './refusal-texts-it.js';

/**
 * The refusals' sentences in French, Italian and Spanish (refusals unit, aligned 2026-12-16):
 * every sentence core's plan code can show a person editing (a refused edit, a problem to fix
 * before saving, the session's own), keyed by its English with {placeholders} as the questions'
 * (`question-texts.js`), merged into the plan's translations by `presentation.js`. Parts are
 * worded by `refusal-words.js`. One file per language, each kept under 300 lines.
 */
export const REFUSAL_TEXTS = Object.freeze({
  fr: { ...REFUSAL_TEXTS_FR, ...COMMAND_REFUSAL_TEXTS.fr },
  it: { ...REFUSAL_TEXTS_IT, ...COMMAND_REFUSAL_TEXTS.it },
  es: { ...REFUSAL_TEXTS_ES, ...COMMAND_REFUSAL_TEXTS.es },
});

/**
 * Integrator errors, English only: what a host, an operation built by hand or a malformed record
 * causes, never an edit someone makes on the canvas or in a field (a malformed snapshot, an
 * unknown operation, an editing policy's values, an editor scope, the model's identity and
 * binding invariants, an id that no longer exists). For the developer integrating form0, like a
 * TypeError; translated, they would hinder bug reports.
 * `tests/building-plan-refusal-texts.test.js` reads every sentence in the plan code: each is
 * translated or listed here. The commands' descriptions are for whoever builds on them (a host's
 * own help is in its catalog).
 */
export const ENGLISH_ONLY_FILES = Object.freeze([
  'export.js',
  'records.js',
  'editing-policy.js',
  'commands/definitions.js',
  'commands/add-definitions.js',
  'commands/argument-definitions.js',
]);

export const ENGLISH_ONLY_MESSAGES = Object.freeze([
  // An operation's arguments.
  'Choose an existing room corner and a finite position.',
  'A finite face displacement is required.',
  'A batch holds data operations only.',
  'Moving a room requires a finite displacement.',
  'The room bounds must have positive finite dimensions.',
  'Choose a supported room element collection.',
  'Choose a door, a window or a beam.',
  'Edit a boundary wall using its room-facing edge.',
  'Use split/join operations to change the number of wall segments.',
  'A finite point and positive viewport scale are required.',
  'Choose an existing editing cut to rejoin.',
  'Choose a partition portion created with Split.',
  // A frontend listening to a plan view (`canvas/view/reports.js`).
  'A plan view tells only the reports named in PLAN_REPORTS.',
  // A refused push tried again (`derive/facing-beside.js`): the first refusal is the one told.
  'No wall beside this one can give way.',
  // A group resize (`resize_preserve_group`), which no host sends.
  'Explicitly identify the affected room group.',
  'The operation would change rooms outside the supplied group.',
  'Size-preserving group edits require a complete shared face.',
  // The editing policy.
  'thicknessAnchor must be room_face or midline.',
  'sharedWallDrag must be widen or move_wall.',
  'Room attachment tolerance must be between zero and half a metre.',
  // Geometry a command gets wrong.
  'Cannot project an invalid room polygon.',
  'A segment requires distinct endpoints.',
  'A room requires at least three finite metric vertices.',
  // The model's invariants and a malformed snapshot.
  'The building-plan snapshot has malformed subject or geometry data.',
  'Expected BuildingPlan version 2 metric data. Version 1 development payloads are not migrated.',
  'An editing cut requires a nonempty string identity.',
  'Subject and geometry IDs must be nonempty and unique.',
  'A floor requires rooms and physical walls.',
  'Predefined observation collections are not supported in version 2.',
  'A physical wall requires two canonical sides.',
  'A physical wall requires exactly one straight geometry span.',
  'Geometry spans cannot own physical properties in version 2.',
  'Wall segments require finite, distinct endpoints.',
  'A material profile must reference an existing physical wall and canonical side.',
  'Room segments must identify each consecutive pair of vertices once.',
  'A room-facing portion references a missing physical wall.',
  'The room-facing portion no longer matches its physical wall.',
  'A straight facing portion needs a physical wall binding.',
  'The wall binding has a missing or invalid extent.',
  'The facing extent must match its host segment coordinates.',
  'A captured boundary must face the room interior, not the opposite wall face.',
  'Captured faces and accepted wall thickness disagree.',
  'The reference face must belong to this physical wall.',
  // An id that no longer exists (an operation sent after its element went).
  'The building-plan floor no longer exists.',
  'The room no longer exists.',
  'The physical wall no longer exists.',
  'The room-facing wall portion no longer exists.',
  'The wall face no longer exists.',
  'The split point no longer exists.',
  'The room element no longer exists.',
  'The opening no longer exists.',
  'The selected element no longer exists.',
  'The opening host no longer exists.',
  // Editors, rows and properties as a host drives them.
  'The editor scope must be unique and have an open parent.',
  'Undo and Redo belong to the editor that owns the operation.',
  'Create physical walls through a room wall row or the canvas.',
  'The new BuildingPlan row was not materialized.',
  'The editor path does not identify its new row.',
  'This BuildingPlan editor has ended.',
  'Remove this wall through its room relationship.',
  'The selected BuildingPlan row has no valid model identity.',
  'The selected row does not belong to this BuildingPlanSection.',
  'The BuildingPlan editor row no longer exists.',
  'Open the owning floor editor before editing its elements.',
  'An editor cannot replace its BuildingPlan subject identity.',
  'This BuildingPlan field is read-only.',
  'A valid declared property name is required.',
  'Physical properties belong to one complete wall piece in version 2.',
  'Address the element with wallId, faceId, roomId or nodeKey, not subject.',
  'Choose a declared property.',
  'Choose a declared BuildingPlan source field.',
  'This property does not accept inherited defaults.',
]);
