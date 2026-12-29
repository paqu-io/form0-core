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
 * windowSwing, onePanel, lengthScale })`, extended with its screen (below), then `start()`;
 * `destroy()` when it closes. `lengthScale`: how much larger than on a web page the lengths are.
 *
 * **The record.** `controller` is a `BuildingPlanCanvasController`, between the view and whatever
 * keeps the record. That can be `createBuildingPlanEditor({ meta, record })`, with its undo and the
 * questions an edit asks: `readRecord: () => editor.getRecord()`, `managedTransactions: true`, and
 * `writeRecord: (record, { operation }) => settleBuildingPlanQuestions(editor,
 * editor.apply(operation), ask)`, where `ask(question)` gives `{ value }`, the button's id. After a
 * change made elsewhere (an undo): `controller.followRecord()`, then `controller.emitUpdate()`;
 * `controller.syncFromState()` takes the record over even when it is the same. With
 * `currentRecord: editor.currentRecord` beside `readRecord` it reads the editor's own record in
 * place of a copy, which counts on a phone with several floors. An edit made elsewhere can wait
 * while the view `isMoving()`, so as not to hold it up. With
 * `gridSize: PlanView.gridSize` it starts in the view's units, and works the plan out once.
 * `controller.getSnapshot()`: the floors, and the elements of the one shown, each with its `id`, its
 * row's `path` and its name (`label` for a floor, `displayLabel` for the others).
 *
 * **What is open.** `open({ floorId })` a floor, whose rooms are drawn and moved; `open({ roomId })`
 * a room, everything in it edited; `open(null)` the whole building, to look at, as at the start.
 * `showFloor(floorId)` changes the floor the building shows. A double-click asks the controller's
 * `focusRow(path, { collection, id })` to open a row: with a room open the element's own, else its
 * room's.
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
 * (`waitingCommands(collection)`: which of them wait for one, and the hint). What is allowed, for a
 * toolbar: `controller.edits`.
 * `zoomIn()`, `zoomOut()`, `resetZoom()`, `fit()`.
 *
 * **Front.** A wall seen from inside its room, in the plan's place, to look at: `showFront()`, true
 * where what is open has it (a room, or a wall, a door, a window, a wall beam or a band said by
 * `setFocus`), and `showPlan()`. In a room it shows one wall at a time: `stepFront(1)` and
 * `stepFront(-1)` go around, as a finger drawn sideways does, and so does a press on its small map.
 * The report `front` says what there is. Zoom, `fit()`, a tap and two taps are as on the plan; the
 * tools wait. `setFrontLayout({ margin, lengths, heights, map })` keeps it clear of what stands over
 * it.
 *
 * **3D.** The floor open, or the room, in the plan's place, to turn and look at: `show3d()`, true
 * where there are rooms, and `showPlan()`. The plan tilts up into it and lies flat again. Its solids
 * are drawn on a WebGL 2 canvas of the frontend's, as large as this one and right under it, which
 * then shows only the names: `setScene(planScene(gl, { pixelRatio }))` once that canvas is there,
 * the plan staying until then, and `setScene(null)` when it is gone; a new context takes a new
 * scene. The report `view3d` says what there is. One finger turns it, two move and zoom it; `fit()`,
 * `cover()` and the zoom are as on the plan, the tools wait. `set3dMargin({ top, bottom })` keeps it
 * clear of what stands over it.
 *
 * **The selection.** `select({ collection, id })`, `selectRow(path, { look })`, `clearSelection()`;
 * `pickElement(target)`, a click on it in another view (null: on nothing). `setHighlight(target)`
 * marks an element for a moment, `setFocus(target)` is the one the frontend's own form is about,
 * `setFindingMarkers(paths)` puts a "!" on rows with problems.
 *
 * **Its issues.** What is wrong on the plan though no edit was refused: the report `problems`, and
 * the form's own findings on its rows (`planFindings`, from the form's list of issues).
 * `planIssues({ problems, findings, scopePath, readRepeatable, draft })` puts them together as the
 * list's `items` and the `markers` for `setFindingMarkers`. An item pressed: `selectRow`, whose
 * `look: true` also brings it close.
 *
 * **How it looks.** `setTheme(theme)` (`DEFAULT_PLAN_THEME`), `setLayers(layers)`,
 * `setPresentation(presentation)`, `setLabelSettings(settings)`, `setOptions(options)`. The layers
 * start as `DEFAULT_PLAN_LAYERS`; `planShowItems({ layers, below, inEntry })` words them as switches
 * for a menu, and `planHidesSome(items)` says whether to mark its button.
 *
 * **One panel, as on a phone.** With `onePanel: true` the tools and what is selected share one place:
 * a floor's room is selected only by a tap, and a drawing tool gives way to what it drew.
 * The report `panel` is what to say and offer there; `runAction(id)` does one of its actions, or
 * answers false for the frontend's own: 'open' (a room), 'details' (the fields) and 'remove'.
 * `stepBack()` is its × and a phone's back button, false when there is nothing to put away. When
 * `lengthField` tells of a field that isn't shown over its length, `typedLength()` is what surrounds
 * it, `{ title, was, unit, apply, swap, next }`: the texts of its buttons, which are `applyTyped()`,
 * `swapTyped()` and `lengthFieldKey('Tab')`; what is typed shows on the length's own pill too.
 * `cover(bottom)`: a sheet or a keyboard covers that many screen pixels of the plan; what is
 * selected stays in sight above it, and what is typed is looked at closely there, the next length
 * too.
 *
 * **What it is told.** `showIssues(issues)`: what the controller's `reportIssues` gives, or an undo
 * refused; `showHint(key, params)`: a hint in the status line, until the next press. While a plan
 * question is asked: `openQuestion()`, `frameQuestion(inset)` (its card's height), `closeQuestion()`,
 * with the controller's `showQuestion(question.focus)` and `clearQuestion()`: what it is about.
 *
 * **The pointer and the keys.** A pointer is `{ pointerId, pointerType, button, x, y, shiftKey,
 * altKey }`, in screen pixels from the canvas's top left. `pointerDown(pointer)` answers 'pan' when
 * the press moves the view (the page should stay still), 'press' when the plan took it otherwise,
 * null when it didn't; then `pointerMove`, `pointerUp`, or `pointerCancel(pointer)` for one lost
 * (none given: all of them); `pointerLeave()`, `doubleClick()`; `wheelZoom({ x, y }, deltaY)`;
 * `dragKey(event)`, `escapeKey({ dismisses })`, true when the plan took the key.
 *
 * **Fingers.** Give each finger as a pointer of its own, with `pointerType: 'touch'` and its own
 * `pointerId`; the plan does the rest. A tap selects what is under the finger, or the nearest
 * element a fingertip around, and two taps open its row; a drag moves what is already selected, or
 * draws with a drawing tool, and any other drag moves the view; two fingers move and zoom it. While
 * a length is typed a drag moves the view too, unless it starts on a split's mark or on an end of
 * what is drawn.
 *
 * **Its screen.** What a frontend's class gives:
 * - `ctx`, a 2D context, and `canvas`, what it draws on, with the bitmap's `width` and `height`;
 *   `setSize(width, height, pixelRatio)` sets them, from the box on screen;
 * - `setCursor(name)`, `holdPointer(id)` and `releasePointer(id)`: a CSS cursor name, and a drag's
 *   pointer kept until its release; they may do nothing on a touch screen;
 * - `nextFrame(callback)`, `cancelFrame(id)` and `lessMotion()`: frames for a drag and for a view
 *   that glides (`callback` gets the time in milliseconds), and whether it moves at once instead;
 * - `nextStep(callback)`, if a drag's next step is not to wait for `nextFrame`, as it does without
 *   it: where a step takes longer than a frame. `cancelFrame` gets what it returns too.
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
export { DEFAULT_PLAN_LAYERS, planHidesSome, planShowItems } from './plan-show-items.js';
export { planFindings } from './plan-findings.js';
export { planIssues } from './plan-issues.js';
export { planScene } from './view-3d/plan-scene.js';
