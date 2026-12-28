import { BuildingPlanCanvasController } from '../../src/index.js';
import { PlanView } from '../../src/building-plan/canvas/index.js';
import { createBuildingPlanExample } from '../../examples/building-plan/create-example.js';

/**
 * The example plan (two rooms) on a view with no screen; `options` for the controller. `sized`:
 * false for one whose screen hasn't said how large it is.
 */
export function show(options = {}, viewOptions = {}, { sized = true } = {}) {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
    ...options,
  });
  const view = new PlanView({ controller, ...viewOptions });
  Object.assign(view, { setCursor() {}, holdPointer() {}, releasePointer() {} });
  view.canvas = { width: 0, height: 0 };
  const own = {
    measureText: (text) => ({
      width: String(text).length * 7,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 3,
    }),
  };
  view.ctx = new Proxy(own, { get: (target, key) => target[key] ?? (() => {}) });
  if (sized) view.setSize(900, 700, 1);
  view.start();
  return { view, controller };
}

/** What `on(name)` hears from now on. */
export const hear = (view, name) => {
  const heard = [];
  const stop = view.on(name, (value) => heard.push(value));
  return { heard, stop };
};
