/**
 * What a plan view tells the frontend around it, one way for everything: `view.on(name, listener)`.
 * A listener gets the value there is at once, then each new one; it only informs, no answer is
 * waited for. Places are screen pixels from the canvas's top left. The names are `PLAN_REPORTS`';
 * two of them have an answer of their own, below: the field a length is typed in, and a door's or a
 * window's two buttons.
 */
import { fieldKey, fieldLeft, fieldTyped } from '../field-typing.js';
import { flipSelectedOpening } from '../opening-flips.js';

/** What a plan view tells, with the value before anything happened. */
export const PLAN_REPORTS = Object.freeze({
  /**
   * The element selected, or null: `{ collection, id, roomId, path }`, its list on the plan, its id
   * there, its room and its row's index path; a wall's also `wallId`, a door's or window's also
   * `wallId` and `openingId`, as core's operations name them; a wall beam's or band's also `wallId`
   * and `beamId`.
   */
  selection: null,
  /**
   * With one panel for everything (`onePanel`), what it says and offers, null until then: `{ title,
   * facts, hint, actions, closes }`, the name of what is selected or open, its measures, what a
   * finger does now or null, `[{ id, label, on, disabled }]` for `runAction`, and whether there is
   * something to put away (`stepBack`).
   */
  panel: null,
  /** The tool on (`setTool`). */
  tool: 'select',
  /** The zoom, 1 being 100%. */
  zoom: 1,
  /**
   * `{ available, shown, wall, index, total }`: whether what is open has Front (`showFront`), whether
   * it is what is drawn, and then its wall's name, which of the room's it is and of how many
   * (`stepFront`); 1 of 1 where it shows one wall only.
   */
  front: Object.freeze({ available: false, shown: false, wall: '', index: 0, total: 0 }),
  /**
   * `{ available, shown, note }`: whether what is open has rooms for 3D (`show3d`), whether 3D is
   * what is looked at, also while its scene is awaited, and then what it leaves out, in words, or
   * null.
   */
  view3d: Object.freeze({ available: false, shown: false, note: null }),
  /**
   * `{ floors, below }`: the floors to choose from (`showFloor`), in level order, each
   * `{ id, index, label, active, rowId }`, only its own with a floor or room open; and the name of
   * the floor drawn under the one shown, or null.
   */
  floors: Object.freeze({ floors: Object.freeze([]), below: null }),
  /**
   * `{ hintKey, hintParams, noteKey, noteParams }`: what the tool does now and a note, for
   * `planText`; a note with params is news (another room an edit changed).
   */
  status: Object.freeze({ hintKey: null, hintParams: null, noteKey: null, noteParams: null }),
  /**
   * `{ messages, index, codes }`: the sentences of an edit core refused, the one shown
   * (`showMessage`, `dismissMessages`) and its codes; no messages: nothing refused.
   */
  messages: Object.freeze({
    messages: Object.freeze([]),
    index: 0,
    codes: Object.freeze([]),
  }),
  /**
   * What the floor shown has to put right before it is saved, though no edit was refused: core's
   * problems, `{ id, code, message, wallName, elements, paths, markPaths }`, for `planIssues`.
   */
  problems: Object.freeze([]),
  /**
   * The field a length is typed in, or null: `{ key, text, status, imperial, x, y }`, with `measure`
   * on a diagonal and `live` while the pointer still gives it. Its answers: `lengthFieldTyped`,
   * `lengthFieldKey`, `lengthFieldLeft`.
   */
  lengthField: null,
  /**
   * The selected door's or window's two buttons, or null: `{ id, kind, hinge, swing, angle,
   * hingeDisabled }`, the places of ⇄ and ⇅ and their wall's angle. Their answer: `flipOpening`.
   */
  openingFlips: null,
  /** `{ text, box }`, a tooltip and the box of what it is about, or null. */
  tooltip: null,
});

/** What a view has told and who listens; made when first needed. */
const reportsOf = (view) => (view.reports ??= { last: { ...PLAN_REPORTS }, listeners: new Map() });

export const REPORTS_METHODS = {
  /**
   * Whether the view is on its way to a place, or fingers move 3D: a host leaves for later what
   * would keep it from drawing.
   */
  isMoving() {
    const { viewMotion, front, in3d } = this;
    return Boolean(viewMotion || front.motion || in3d.motion || in3d.press);
  },

  /**
   * Listens to one of the view's reports (`PLAN_REPORTS`): the value there is now, at once, and
   * each new one.
   * @param {keyof typeof PLAN_REPORTS} name
   * @param {(value: any) => void} listener
   * @returns {() => void} stops listening
   */
  on(name, listener) {
    if (!Object.hasOwn(PLAN_REPORTS, name))
      throw new TypeError('A plan view tells only the reports named in PLAN_REPORTS.');
    const { last, listeners } = reportsOf(this);
    if (!listeners.has(name)) listeners.set(name, new Set());
    const heard = listeners.get(name);
    // Its own entry, so one function can listen twice.
    const entry = { listener };
    heard.add(entry);
    listener(last[name]);
    return () => {
      heard.delete(entry);
    };
  },

  /** Tells one of the reports, when it changed. */
  tell(name, value) {
    const { last, listeners } = reportsOf(this);
    if (Object.is(last[name], value)) return;
    last[name] = value;
    for (const { listener } of listeners.get(name) || []) listener(value);
  },

  /** As `tell`, for a value made anew each time: the same one again isn't told. */
  tellIfNew(name, value) {
    if (JSON.stringify(reportsOf(this).last[name]) !== JSON.stringify(value))
      this.tell(name, value);
  },

  /** Text typed in the length field. */
  lengthFieldTyped(text) {
    fieldTyped(this, text);
  },

  /**
   * A key pressed in the length field: Enter applies, Tab and Shift+Tab go to another length,
   * Escape gives it up.
   * @param {'Enter' | 'Tab' | 'Escape'} key
   * @param {boolean} [shift]
   */
  lengthFieldKey(key, shift = false) {
    return fieldKey(this, key, shift);
  },

  /** A press outside the plan and the field: a length typed is applied, a drawing given up. */
  lengthFieldLeft() {
    return fieldLeft(this);
  },

  /**
   * Flips the selected door or window where its buttons show: the side it hinges on, or the side it
   * opens to.
   * @param {'hinge' | 'swing'} which
   */
  flipOpening(which) {
    return flipSelectedOpening(this, which);
  },
};
