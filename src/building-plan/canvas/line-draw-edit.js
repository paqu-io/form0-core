import { formatLength } from './draw/dimensions.js';
import { parseTypedLength } from './length-edit.js';

/** @typedef {{ x: number, y: number }} Point */

/** A length under this (metres) has nothing to draw yet (the drags' own minimum, about 5 cm). */
const MIN_LENGTH_M = 0.05;

/**
 * A free wall or a room beam drawn by typing (step 4, 4g-2, T14, TD2 to TD7): its first end placed
 * by a click, its length typed. Until then its end follows the pointer; a typed length is held,
 * the pointer still giving the direction (one metre to the right while the pointer stays on the
 * first end), and core works out the end (`target.check`, `create_free_wall` or `create_beam`
 * with `length`). While a length is held, or after a refusal, each change asks core again; Enter
 * draws what is shown (`target.create`). Nothing of the DOM: the canvas draws from it, the field
 * types into it, and a laser meter could type a length the same way.
 */
export class LineDrawEdit {
  /**
   * @param {{
   *   kind: 'wall' | 'beam',
   *   roomId: string,
   *   target: { check: Function, create: Function, clear: Function },
   *   presentation?: object,
   *   gridSize: number,
   *   start: Point,
   *   pointer: Point,
   * }} options `target`: core's (`draw-targets.js`): `check(start, toward, length)` gives its
   *   verdict and `end`, `create(start, end)` draws it, `clear()` drops a reported refusal;
   *   `start`, `pointer`: the first end and where the pointer places the other (canvas units,
   *   snapped)
   */
  constructor({ kind, roomId, target, presentation, gridSize, start, pointer }) {
    Object.assign(this, { kind, roomId, target, presentation, gridSize });
    this.start = { ...start };
    this.pointer = { ...pointer };
    /** The way it goes while the pointer is on its first end: a metre to the right, or `turn`ed. */
    this.heading = { x: gridSize, y: 0 };
    /** The length typed (metres); null: the end follows the pointer. */
    this.held = null;
    /** Where core put the end for the length held (canvas units), or null. */
    this.coreEnd = null;
    this.typing = false;
    /** 'ready', 'invalid' (not a length), 'refused' (core). */
    this.status = 'ready';
    this.example = null;
    this.text = this.format(this.length);
  }

  /** The field's. */
  get key() {
    return `draw:${this.kind}:length`;
  }

  /** The field follows the pointer: nothing typed yet. */
  get live() {
    return !this.typing && this.held == null;
  }

  /** The way it goes: towards the pointer, or its `heading` while the pointer is on its start. */
  get toward() {
    const { start, pointer, heading } = this;
    const apart = Math.hypot(pointer.x - start.x, pointer.y - start.y) > 1e-9;
    return apart ? { ...pointer } : { x: start.x + heading.x, y: start.y + heading.y };
  }

  /** Its end as shown, canvas units: the pointer, or core's for the length typed. */
  get end() {
    if (this.held == null) return { ...this.pointer };
    return this.coreEnd ? { ...this.coreEnd } : { ...this.start };
  }

  /** Its length as shown (metres). */
  get length() {
    const { start, end } = this;
    return Math.hypot(end.x - start.x, end.y - start.y) / this.gridSize;
  }

  /** Nothing to draw yet: the pointer still on its first end, nothing typed. */
  get missing() {
    return this.held == null && this.length < MIN_LENGTH_M;
  }

  /** The pointer moved (snapped): the end follows, or turns with it; core asked when it asks. */
  point(pointer) {
    const before = JSON.stringify(this.toward);
    this.pointer = { ...pointer };
    if (this.live) this.text = this.format(this.length);
    const asks = this.held != null || this.status === 'refused';
    if (asks && this.status !== 'invalid' && JSON.stringify(this.toward) !== before) this.check();
    return this;
  }

  /** Typing started: the length stops following the pointer; read when typing pauses. */
  edit(text) {
    this.text = String(text ?? '');
    this.typing = true;
    return this;
  }

  /** What was typed: the length held at that value, core asked where its end goes. */
  type(text) {
    this.edit(text);
    this.example = null;
    const parsed = parseTypedLength(this.presentation, this.text);
    if (parsed.error) {
      this.status = 'invalid';
      this.example = parsed.example;
      this.target.clear();
      return this;
    }
    this.held = parsed.value;
    return this.check();
  }

  /** Core's verdict and its end; none while there is nothing to draw yet. */
  check() {
    if (this.missing) {
      this.status = 'ready';
      this.target.clear();
      return this;
    }
    const result = this.target.check(this.start, this.toward, this.held);
    if (this.held != null) this.coreEnd = result?.end ?? null;
    this.status = result?.status === 'ready' ? 'ready' : 'refused';
    return this;
  }

  /** A quarter turn clockwise about its first end, for a frontend without a pointer to follow. */
  turn() {
    const { start, pointer, toward } = this;
    const turned = { x: start.y - toward.y, y: toward.x - start.x };
    this.heading = turned;
    const apart = Math.hypot(pointer.x - start.x, pointer.y - start.y) > 1e-9;
    if (apart) this.pointer = { x: start.x + turned.x, y: start.y + turned.y };
    if (this.held != null || this.status === 'refused') this.check();
    return this;
  }

  /** Tab: a free wall or beam has one length. */
  swap() {
    return false;
  }

  /** Enter: draws it as shown, one undo step; what was created, or null (it stays open). */
  async apply() {
    if (this.status !== 'ready' || this.missing) return null;
    if (this.held != null && !this.coreEnd) return null;
    const created = await this.target.create(this.start, this.end);
    if (created) return created;
    this.status = 'refused';
    return null;
  }

  cancel() {
    this.target.clear();
  }

  format(metres) {
    return formatLength(metres, this.presentation);
  }
}
