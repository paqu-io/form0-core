import { parseBuildingPlanLength } from '../length-text.js';
import { parseTypedAngle } from './slope-lengths.js';

/**
 * Typing a length (step 4, 4a): one edit, from the click on its pill to Enter, Esc or Tab. It
 * holds what was typed and which end stays, and turns each keystroke into core's `set_length`
 * preview (T9: the plan follows as in a drag; a refusal is core's, reported by the controller).
 * It knows nothing of the DOM: the canvas draws from it, the field types into it, and anything
 * else that measures (a laser meter later) can call `type` and `apply` the same way. A diagonal's
 * run, rise or angle (D11, `slope-lengths.js`) is typed the same way: its `measure` names what the
 * value is (an angle in degrees), and core's command carries it in place of `length`.
 */
export class LengthEdit {
  /**
   * @param {{
   *   controller: { previewLength: Function, applyLength: Function, clearPreview: Function },
   *   presentation?: { parseLength?: Function, measurementSystem?: string, locale?: string },
   *   roomId: string,
   *   dimension: { key: string, measure?: 'run' | 'rise' | 'angle', ends: { from: object,
   *     to: object, keep: 'from' | 'to', movable: { from: boolean, to: boolean } } },
   *   text: string,
   *   metres: number,
   * }} options `text`: the pill's, shown first; `metres`: the value as it is (an angle's in
   *   degrees)
   */
  constructor({ controller, presentation, roomId, dimension, text, metres }) {
    this.controller = controller;
    this.presentation = presentation;
    this.roomId = roomId;
    this.dimension = dimension;
    this.key = dimension.key;
    /** 'length', or a diagonal's 'run', 'rise' or 'angle' (D11). */
    this.measure = dimension.measure || 'length';
    this.initial = text;
    this.metres = metres;
    this.text = text;
    this.keep = dimension.ends.keep;
    /**
     * 'ready' (unchanged, or a preview core took), 'invalid' (not a length), 'refused' (core), or
     * 'asks' (4d-3b: core would ask first, as after a drag: it cuts through a door or window).
     */
    this.status = 'ready';
    this.value = null;
    this.example = null;
  }

  /** Whether the end that stays now could move instead (its mark can be clicked to swap). */
  get canSwap() {
    return Boolean(this.dimension.ends.movable[this.keep]);
  }

  /** Whether what was typed is what the pill showed (nothing moves, whichever end stays). */
  get unchanged() {
    return this.text.trim() === this.initial.trim();
  }

  /** What was typed, previewed. */
  type(text) {
    this.text = String(text ?? '');
    this.value = null;
    this.example = null;
    if (this.unchanged) {
      this.status = 'ready';
      this.controller.clearPreview({ clearIssues: true });
      return this;
    }
    const parsed = this.parse(this.text);
    if (parsed.error) {
      this.status = 'invalid';
      this.example = parsed.example;
      this.controller.clearPreview({ clearIssues: true });
      return this;
    }
    // The length as it is, typed again: nothing to do.
    if (Math.abs(parsed.value - this.metres) < 1e-9) {
      this.status = 'ready';
      this.controller.clearPreview({ clearIssues: true });
      return this;
    }
    this.value = parsed.value;
    const result = this.controller.previewLength(this.command());
    this.status = result?.status === 'ready' ? 'ready' : asksFirst(result) ? 'asks' : 'refused';
    return this;
  }

  /** The other end stays (T1: its mark clicked), when it can move. */
  swap() {
    if (!this.canSwap) return false;
    this.keep = this.keep === 'from' ? 'to' : 'from';
    this.type(this.text);
    return true;
  }

  /**
   * Applies what was typed, as one undo step. True when the edit is over (applied, or nothing
   * changed); false when it stays open (not a length, or refused).
   */
  async apply() {
    if (this.status !== 'ready' && this.status !== 'asks') return false;
    if (this.value == null) {
      this.controller.clearPreview({ clearIssues: true });
      return true;
    }
    // The controller asks first when core would (4d-3b); declined, the value stays to retype.
    const result = await this.controller.applyLength(this.command());
    if (result) return true;
    if (this.status !== 'asks') this.status = 'refused';
    return false;
  }

  cancel() {
    this.controller.clearPreview({ clearIssues: true });
  }

  /**
   * The command core runs (`set_length`, by ids; the floor is the controller's), the value under
   * its measure's name (`length`, `run`, `rise` or `angle`).
   */
  command() {
    const { from, to } = this.dimension.ends;
    return { roomId: this.roomId, from, to, keep: this.keep, [this.measure]: this.value };
  }

  parse(text) {
    return this.measure === 'angle'
      ? parseTypedAngle(this.presentation, text)
      : parseTypedLength(this.presentation, text);
  }
}

/**
 * Typed text as a length in metres, in the form's units and locale (core's parser): `{ value }`,
 * or `{ error, example }` when it isn't one. A split's distance is typed the same way (4e).
 * @param {{ parseLength?: Function, measurementSystem?: string, locale?: string } | undefined}
 *   presentation
 * @param {string} text
 */
export function parseTypedLength(presentation, text) {
  if (typeof presentation?.parseLength === 'function') return presentation.parseLength(text);
  return parseBuildingPlanLength(text, {
    measurementSystem: presentation?.measurementSystem,
    locale: presentation?.locale,
  });
}

// A preview core would apply once asked (a door or window cut through), as the controller's apply
// asks after a drag; any other conflict is a refusal.
function asksFirst(result) {
  const issues = result?.issues || [];
  return (
    result?.status === 'conflict' &&
    issues.length > 0 &&
    issues.every((issue) => issue.code === 'opening_cut_requires_confirmation')
  );
}
