import { formatLength } from './draw/dimensions.js';
import { parseTypedLength } from './length-edit.js';

/** @typedef {{ x: number, y: number }} Point */

/** Each length's coordinate: the width runs along x, the depth along y. */
const COORDINATE = { width: 'x', depth: 'y' };
/** A length under this (metres) has nothing to draw yet (the drag's own minimum, 5 cm). */
const MIN_SIZE_M = 0.05;
const tidy = (value) => Math.round(value * 1000) / 1000;

/**
 * A room drawn by typing (step 4, 4g-1, T14, TD2 to TD6): its first corner placed by a click,
 * its width typed, then (Tab) its depth. A typed length is held; the other follows the pointer,
 * which also says which way the room grows from its corner on each axis. While a length is held,
 * each change asks core's verdict on the `create_room` the room would be (`checkCreateRoom`);
 * the canvas keeps drawing its draft. Enter draws what is shown (`createRoom`). It knows nothing
 * of the DOM: the canvas draws from it, the field types into it, and a laser meter could type a
 * width the same way.
 */
export class RoomDrawEdit {
  /**
   * @param {{
   *   controller: { checkCreateRoom: Function, createRoom: Function, clearPreview: Function },
   *   presentation?: object,
   *   gridSize: number,
   *   corner: Point,
   *   pointer: Point,
   * }} options `corner`: the first corner; `pointer`: where the far corner would be, as the
   *   pointer places it (both canvas units, snapped)
   */
  constructor({ controller, presentation, gridSize, corner, pointer }) {
    this.kind = 'room';
    this.controller = controller;
    this.presentation = presentation;
    this.gridSize = gridSize;
    this.corner = { ...corner };
    this.pointer = { ...pointer };
    /** The lengths typed (metres); null: it follows the pointer. */
    this.held = { width: null, depth: null };
    /** The length the field types. */
    this.axis = 'width';
    /** Something was typed in the field for its length (read when typing pauses). */
    this.typing = false;
    /** 'ready', 'invalid' (not a length), 'refused' (core). */
    this.status = 'ready';
    this.example = null;
    this.text = this.format(this.size(this.axis));
  }

  /** The field's: a new one (its text selected) for each length. */
  get key() {
    return `draw:room:${this.axis}`;
  }

  /** The field follows the pointer: nothing typed for its length yet. */
  get live() {
    return !this.typing && this.held[this.axis] == null;
  }

  /** The far corner as shown, canvas units: a typed length from the corner, the pointer's way. */
  get far() {
    const at = (axis) => {
      const coordinate = COORDINATE[axis];
      const held = this.held[axis];
      if (held == null) return this.pointer[coordinate];
      const way = this.pointer[coordinate] < this.corner[coordinate] ? -1 : 1;
      return tidy(this.corner[coordinate] + way * held * this.gridSize);
    };
    return { x: at('width'), y: at('depth') };
  }

  /** The room as shown, as `createRoom` takes it (canvas units). */
  get rect() {
    const { corner, far } = this;
    return {
      x: Math.min(corner.x, far.x),
      y: Math.min(corner.y, far.y),
      width: Math.abs(far.x - corner.x),
      height: Math.abs(far.y - corner.y),
    };
  }

  /** A length as shown (metres). */
  size(axis) {
    const coordinate = COORDINATE[axis];
    return Math.abs(this.far[coordinate] - this.corner[coordinate]) / this.gridSize;
  }

  /** A length the pointer gives that has nothing to draw yet (Enter goes there), or null. */
  get missing() {
    return (
      ['width', 'depth'].find((axis) => this.held[axis] == null && this.size(axis) < MIN_SIZE_M) ??
      null
    );
  }

  /**
   * The pointer moved (snapped): what isn't typed follows it, the field's text too while live.
   * Core is asked again when the room changes while a length is held (TD6), or after a refusal,
   * which was the room as it was (a refused click: the next one, clear of it, draws).
   */
  point(pointer) {
    const before = JSON.stringify(this.rect);
    this.pointer = { ...pointer };
    if (this.live) this.text = this.format(this.size(this.axis));
    const holds = this.held.width != null || this.held.depth != null;
    const asks = holds || this.status === 'refused';
    if (asks && this.status !== 'invalid' && JSON.stringify(this.rect) !== before) this.check();
    return this;
  }

  /** Typing started: the field's length stops following the pointer; read when typing pauses. */
  edit(text) {
    this.text = String(text ?? '');
    this.typing = true;
    return this;
  }

  /** What was typed: the length held at that value, core asked. */
  type(text) {
    this.edit(text);
    this.example = null;
    const parsed = parseTypedLength(this.presentation, this.text);
    if (parsed.error) {
      this.status = 'invalid';
      this.example = parsed.example;
      this.controller.clearPreview({ clearIssues: true });
      return this;
    }
    this.held[this.axis] = parsed.value;
    return this.check();
  }

  /** Core's verdict on the room as shown; none while a length has nothing to draw yet. */
  check() {
    if (this.missing) {
      this.status = 'ready';
      this.controller.clearPreview({ clearIssues: true });
      return this;
    }
    const result = this.controller.checkCreateRoom(this.rect);
    this.status = result?.status === 'ready' ? 'ready' : 'refused';
    return this;
  }

  /** Tab or Shift+Tab: the other length, its value in the field. False on what isn't a length. */
  swap(axis = this.axis === 'width' ? 'depth' : 'width') {
    if (this.status === 'invalid') return false;
    this.axis = axis;
    this.typing = false;
    this.text = this.format(this.size(axis));
    return true;
  }

  /** Enter: draws the room as shown, one undo step; the room created, or null (it stays open). */
  async apply() {
    if (this.status !== 'ready' || this.missing) return null;
    const created = await this.controller.createRoom(this.rect);
    if (created) return created;
    this.status = 'refused';
    return null;
  }

  cancel() {
    this.controller.clearPreview({ clearIssues: true });
  }

  format(metres) {
    return formatLength(metres, this.presentation);
  }
}
