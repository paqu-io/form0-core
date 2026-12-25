import { formatLength } from './draw/dimensions.js';
import { parseTypedLength } from './length-edit.js';

/**
 * A split at a typed distance (step 4, 4e, T8: place, then type; SP2 to SP5): the mark a click
 * placed on a wall row, its distance from the row's 0 end typed (or from the other end, after
 * Tab), each value previewed through core (`previewSplit`: a mark inside a door is refused with
 * core's message), Enter splitting there (`splitWall`, core's `split_face` by the row's id). It
 * knows nothing of the DOM: the canvas draws from it, the field types into it, and a laser meter
 * could type a distance the same way.
 */
export class SplitEdit {
  /**
   * @param {{
   *   controller: { previewSplit: Function, splitWall: Function, clearPreview: Function },
   *   presentation?: object,
   *   target: { wallId: string, start: { x: number, y: number }, end: { x: number, y: number },
   *     offset: number, length: number },
   * }} options `target`: core's cut placement (the row's ends in canvas units; where the mark
   *   is and the row's length, in metres from its 0 end)
   */
  constructor({ controller, presentation, target }) {
    this.controller = controller;
    this.presentation = presentation;
    this.target = target;
    this.offset = target.offset;
    /** Which end the typed distance is measured from: the row's 0 end, or the other. */
    this.from = 'start';
    /** 'ready' (a split core would make), 'invalid' (not a length), 'refused' (core). */
    this.status = 'ready';
    this.example = null;
    this.text = this.format(this.distance);
  }

  /** The field's: a new one (its text selected) for each end the distance is measured from. */
  get key() {
    return `split:${this.target.wallId}:${this.from}`;
  }

  /** The distance being typed, from the end it is measured from (metres). */
  get distance() {
    return this.from === 'start' ? this.offset : this.target.length - this.offset;
  }

  /** Where the mark stands, canvas units. */
  get point() {
    const { start, end, length } = this.target;
    const ratio = length ? this.offset / length : 0;
    return {
      x: start.x + (end.x - start.x) * ratio,
      y: start.y + (end.y - start.y) * ratio,
    };
  }

  /** What was typed: the mark moves there, previewed. */
  type(text) {
    this.text = String(text ?? '');
    this.example = null;
    const parsed = parseTypedLength(this.presentation, this.text);
    if (parsed.error) {
      this.status = 'invalid';
      this.example = parsed.example;
      this.controller.clearPreview({ clearIssues: true });
      return this;
    }
    this.offset = this.from === 'start' ? parsed.value : this.target.length - parsed.value;
    return this.preview();
  }

  /** Core's verdict on a split where the mark is (and the plan showing it). */
  preview() {
    const result = this.controller.previewSplit(this.target.wallId, { offset: this.offset });
    this.status = result?.status === 'ready' ? 'ready' : 'refused';
    return this;
  }

  /** Tab: the distance measured from the other end, the mark where it is. */
  swap() {
    this.from = this.from === 'start' ? 'end' : 'start';
    if (this.status !== 'invalid') this.text = this.format(this.distance);
    return true;
  }

  /** Enter: splits at the mark, one undo step. True when done; false when it stays open. */
  async apply() {
    if (this.status !== 'ready') return false;
    const result = await this.controller.splitWall(this.target.wallId, { offset: this.offset });
    if (result) return true;
    this.status = 'refused';
    return false;
  }

  cancel() {
    this.controller.clearPreview({ clearIssues: true });
  }

  format(metres) {
    return formatLength(metres, this.presentation);
  }
}
