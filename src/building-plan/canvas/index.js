/**
 * The building plan on a canvas, for any frontend: a web page, a phone, form0's own packages. No
 * DOM, no React. These names are a preview until form0's mobile runs on them, and stable after;
 * what is not written here (`internals.js`, a `PlanView`'s other methods and fields) may change in
 * any version.
 *
 * ```js
 * import { BuildingPlanCanvasController } from 'form0-core/building-plan';
 * import { PlanView, planText } from 'form0-core/building-plan/canvas';
 * ```
 *
 * **The view.** `new PlanView({ controller, presentation, labelSettings, readOnly, lockedSelection,
 * windowSwing })`, extended with its screen (below), then `start()`; `destroy()` when it closes.
 * `controller` is the plan's `BuildingPlanCanvasController`, which reads and writes the record.
 *
 * **What is open.** `open({ floorId })` a floor, whose rooms are drawn and moved; `open({ roomId })`
 * a room, everything in it edited; `open(null)` the whole building, to look at, as at the start.
 * `showFloor(floorId)` changes the floor the building shows.
 *
 * **What it tells.** `on(name, listener)`: the value there is, at once, and each new one; it returns
 * a function that stops listening. The names: `PLAN_REPORTS` (`view/reports.js`). Their answers:
 * - `lengthField`: `lengthFieldTyped(text)`, `lengthFieldKey(key, shift)`, `lengthFieldLeft()`;
 * - `openingFlips`: `flipOpening(which)`;
 * - `messages`: `showMessage(index)`, `dismissMessages()`.
 *
 * **Tools and commands.** `setTool(tool)`: 'select'; with a floor open 'draw-room'; with a room open
 * 'draw-wall', 'draw-beam', 'split', 'rejoin' and 'pin'. One not allowed there changes nothing.
 * `addElement(kind)`, a 'door', 'window' or 'column' where the selection says
 * (`waitingCommands(collection)`: which of them wait for one, and the hint).
 * `zoomIn()`, `zoomOut()`, `resetZoom()`, `fit()`.
 *
 * **The selection.** `select({ collection, id })`, `selectRow(path)`, `clearSelection()`;
 * `pickElement(target)`, a click on it in another view (null: on nothing). `setHighlight(target)`
 * marks an element for a moment, `setFocus(target)` is the one the frontend's own form is about,
 * `setFindingMarkers(paths)` puts a "!" on rows with problems.
 *
 * **How it looks.** `setTheme(theme)` (`DEFAULT_PLAN_THEME`), `setLayers(layers)`,
 * `setPresentation(presentation)`, `setLabelSettings(settings)`, `setOptions(options)`.
 *
 * **What it is told.** `showIssues(issues)`: what the controller's `reportIssues` gives, or an undo
 * refused; `showHint(key, params)`: a hint in the status line, until the next press. While a plan
 * question is asked: `openQuestion()`, `frameQuestion(inset)` (its card's height), `closeQuestion()`.
 *
 * **The pointer and the keys.** A pointer is `{ pointerId, pointerType, button, x, y, shiftKey,
 * altKey }`, in screen pixels from the canvas's top left: `pointerDown`, `pointerMove`, `pointerUp`,
 * and `pointerCancel()`, `pointerLeave()`, `doubleClick()`; `wheelZoom({ x, y }, deltaY)`;
 * `dragKey(event)`, `escapeKey({ dismisses })`, true when the plan took the key.
 *
 * **Its screen.** What a frontend's class gives:
 * - `ctx`, a 2D context, and `canvas`, what it draws on, with the bitmap's `width` and `height`;
 *   `setSize(width, height, pixelRatio)` sets them, from the box on screen;
 * - `setCursor(name)`, `holdPointer(id)` and `releasePointer(id)`: a CSS cursor name, and a drag's
 *   pointer kept until its release; they may do nothing on a touch screen;
 * - `nextFrame(callback)`, `cancelFrame(id)` and `lessMotion()`: frames for a drag and for a view
 *   that glides (`callback` gets the time in milliseconds), and whether it moves at once instead.
 *
 * **Words.** `planText(key, params)` and `planTextParts` say the texts the reports name by key;
 * `formatLength` writes a length as the plan does.
 */
export { PlanView } from './view/plan-view.js';
export { PLAN_REPORTS } from './view/reports.js';
export { waitingCommands } from './add-elements.js';
export { formatLength } from './draw/dimensions.js';
export { DEFAULT_PLAN_THEME } from './draw/plan-theme.js';
export { planText, planTextParts } from './plan-text.js';
