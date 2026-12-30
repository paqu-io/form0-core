import { PlanView } from '../../src/building-plan/canvas/index.js';

/** A plan view on a screen that isn't there, 800 × 600 at 2 pixels each; what it asks is kept. */
export class NoScreen extends PlanView {
  constructor(options) {
    super(options);
    this.drawn = [];
    this.frames = new Map();
    this.canvas = { width: 0, height: 0 };
    const measure = (text) => ({
      width: String(text).length * 7,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 3,
    });
    this.ctx = new Proxy(
      { measureText: measure },
      {
        get: (own, key) =>
          own[key] ?? ((...args) => this.drawn.push(key === 'fillText' ? args[0] : key)),
        set: (own, key, value) => ((own[key] = value), true),
      }
    );
    this.setSize(800, 600, 2);
    this.start();
  }
  setCursor(name) {
    this.cursor = name;
  }
  holdPointer(id) {
    this.held = id;
  }
  releasePointer() {
    this.held = null;
  }
  nextFrame(callback) {
    this.frames.set(this.frames.size + 1, callback);
    return this.frames.size;
  }
  cancelFrame(id) {
    this.frames.delete(id);
  }
  lessMotion() {
    return true;
  }
  /** Runs the frames asked for so far. */
  frame() {
    const due = [...this.frames.values()];
    this.frames.clear();
    for (const callback of due) callback(0);
  }
}
