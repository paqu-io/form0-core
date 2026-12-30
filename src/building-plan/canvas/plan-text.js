/**
 * The building plan's texts in one place, for the web and mobile, keyed the way the localization
 * phase will key its catalog (form0-react's analyses/localization.md). English only for now; texts
 * that existed before this work are still where they were. `{alt}`, `{shift}`, `{enter}`, `{tab}`
 * and `{esc}` mark keys, shown as key caps.
 */
const TEXT = {
  'plan.zoom.panHint': 'Pan: Shift-drag or the middle mouse button',
  'plan.zoom.fit': 'Fit plan',
  'plan.zoom.fitFront': 'Fit view',
  // The Plan | Front | 3D switch in the floor row (A2; 3D, 2026-12-24): Front works in a room's, a
  // wall's and an element's entry (A3, A4), 3D wherever the canvas shows a room.
  'plan.view.label': 'View',
  'plan.view.plan': 'Plan',
  'plan.view.front': 'Front',
  'plan.view.frontHint': 'The wall seen from inside its room, heights from the floor',
  'plan.view.frontUnavailable':
    "Front: open a room's or a wall's entry, or one of its doors, windows or beams",
  'plan.view.threeD': '3D',
  'plan.view.threeDHint': 'Walls, openings and beams at their heights',
  'plan.view.threeDNoRooms': '3D: there are no rooms here yet',
  'plan.view.threeDUnsupported': "3D isn't available in this browser",
  // Front and 3D edit nothing (A3): the tool rail stays, disabled.
  'plan.view.toolsInFront': 'Switch to Plan to edit',
  // The front view (A2): its wall line, "W1 · 1 of 1", and a wall of unknown height.
  'plan.front.label': 'Front view of {wall}',
  'plan.front.position': '{index} of {total}',
  'plan.front.previous': 'Previous wall',
  'plan.front.next': 'Next wall',
  'plan.front.heightUnknown': 'Height unknown',
  // An element's entry (A4) whose element Front can't draw.
  'plan.front.notDrawn': "{name} isn't drawn until its height is known",
  // The 3D view (2026-12-24): what is said while it loads, if it can't start, and once for all the
  // doors, windows and beams without a height.
  'plan.view3d.label': '3D view',
  'plan.view3d.loading': 'Loading 3D…',
  'plan.view3d.failed':
    "3D couldn't start in this browser. Switch to Plan, then back to 3D to try again.",
  'plan.view3d.failedHere': "3D couldn't start. Press 3D to try again.",
  'plan.view3d.heightUnknown': '{name} · height unknown',
  'plan.view3d.notDrawnSome': "{names} aren't drawn until their heights are known",
  'plan.view3d.notDrawnMany':
    "{count} doors, windows or beams aren't drawn until their heights are known",
  // Floors that can't be placed in the building.
  'plan.view3d.noLevel': "{name} isn't shown until its story elevation is known",
  'plan.view3d.noLevelSome': "{names} aren't shown until their story elevations are known",
  'plan.view3d.noLevelMany': "{count} floors aren't shown until their story elevations are known",
  'plan.view3d.noLevelOwn': 'Floors below show once this floor has its story elevation',
  // The mini-map in Front (2026-11-26).
  'plan.front.map': 'Where {wall} is seen from',
  // A canvas that edits nothing, said first in its status line (2026-11-26): an element's entry,
  // or a read-only record.
  'plan.viewOnly': 'View only',
  'plan.readOnly': 'Read only',
  // A selected door's two buttons (door swing, control (a), 2026-12-17), Alt+Shift+H and F.
  'plan.door.flipHinge': 'Flip hinge side',
  'plan.door.flipSwing': 'Flip the side it opens to',
  // Windows (2026-12-17): a double casement's ⇄, disabled.
  'plan.window.doubleHinge': 'A double casement hinges on both sides',
  'plan.floor.add': 'Add floor',
  'plan.floor.none': 'No floors yet',
  // Over the empty canvas until the plan has a floor.
  'plan.floor.addFirst': 'Add a floor to enable the canvas tools',
  'plan.floor.tabs': 'Floors',
  // The floor drawn under the one shown (F2), named after the floor tabs.
  'plan.floor.below': '{floor} below',
  // "Show" in the floor row (step 2): the plan's read-only layers.
  'plan.show.button': 'Show',
  'plan.show.title': 'Show on the plan',
  'plan.show.title3d': 'Show in 3D',
  'plan.show.someOff': 'some hidden',
  'plan.show.lengths': 'Lengths',
  'plan.show.lengthsHint': 'Of the selected room, to the bare wall face',
  'plan.show.lengthsHintEntry': 'Of this room, to the bare wall face',
  'plan.show.plaster': 'Plaster',
  'plan.show.plasterHint': 'On plastered wall faces, to scale',
  'plan.show.floorBelow': 'Floor below',
  'plan.show.floorBelowHint': '{floor}, and the pulls to it',
  'plan.show.floorBelowNone': 'No floor below this one',
  // Beams and bands (D1b): bands off by default; a selected wall shows its own either way.
  'plan.show.beams': 'Beams',
  'plan.show.beamsHint': 'Room beams and beams added to walls',
  'plan.show.bands': 'Bands',
  'plan.show.bandsHint': "Every wall's ring beam, lintel and sill bands",
  'plan.show.front': 'Front always shows bands, beams and lengths',
  'plan.show.threeD': '3D always shows bands and beams',
  // In 3D on the plan page the floors below are the one choice (3D-6, 2026-12-24).
  'plan.show.floorsBelow': 'Floors below',
  'plan.show.floorsBelowHint': '{floor} and any under it',
  'plan.show.always3d': 'Always shown in 3D',
  'plan.show.never3d': 'Not shown in 3D',
  // A selected wall beam or band's name and height (D1c): "Lintel band · 2.45 m from floor".
  'plan.beam.height': '{name} · {height} from floor',
  // With the selected wall's name (step 2, S6): its face's plaster and the face across.
  'plan.plaster.label': 'plaster: {faces}',
  'plan.plaster.none': 'none',
  'plan.plaster.inside': '{value} (int.)',
  'plan.plaster.outside': '{value} (ext.)',
  'plan.plaster.thisSide': '{value} (this side)',
  'plan.plaster.otherSide': '{value} (other side)',
  'plan.history.undo': 'Undo',
  'plan.history.redo': 'Redo',
  'plan.status.select': 'Drag a corner to reshape · {alt} moves it freely · {shift}-drag pans',
  'plan.status.view': 'Double-click an element to open it · {shift}-drag pans',
  // Front in a room's entry (A3): it edits nothing and steps through the room's walls. Short
  // enough for one line in an entry's panel (two would reach the mini-map); the zoom pill says
  // how to pan.
  'plan.status.frontSteps': 'Double-click an element to open it · {alt}{shift}←/→ next wall',
  'plan.status.split': 'Click a wall to place a split · double-click splits at once',
  // Split's mark placed, its distance typed (step 4, 4e).
  'plan.status.splitTyping': '{enter} splits · {tab} measures from the other end · {esc} cancels',
  // The room tool (4g-1): a drag draws, as before; a click starts a room typed by its lengths.
  'plan.status.room': 'Drag to draw a room · or click its first corner, then type its width',
  // A room drawn by typing (4g-1): the field on its width, or on its depth.
  'plan.status.roomTypingWidth': '{enter} draws · {tab} the depth · {esc} cancels',
  'plan.status.roomTypingDepth': '{enter} draws · {tab} the width · {esc} cancels',
  // The Wall and Beam tools (4g-2): a drag draws, as before; a click starts one typed by its
  // length; while it is typed, the keys.
  'plan.status.wall': 'Drag to draw a free wall · or click its first end, then type its length',
  'plan.status.beam': 'Drag to draw a beam · or click its first end, then type its length',
  'plan.status.lineTyping': '{enter} draws · {esc} cancels',
  'plan.status.rejoin': 'Click an editing node to rejoin aligned portions',
  'plan.status.pin': 'Click a wall to pin or unpin it, then go back to Select',
  // The 3D view (2026-12-24), with a mouse and on a touch screen.
  'plan.status.view3d': 'Drag to turn · {shift}-drag pans · the wheel zooms',
  'plan.status.view3dTouch': 'One finger turns · two fingers pan and zoom',
  // A double-click on what the entry can't open (2026-11-26): where it opens instead.
  'plan.status.openElsewhere': "{name} belongs to {owner}: open it from {owner}'s entry",
  // While a drag shows lengths (step 3): their unit, and which of them the drag changes.
  'plan.status.lengths.m': 'Lengths in metres · the highlighted ones are changing',
  'plan.status.lengths.ft': 'Lengths in feet and inches · the highlighted ones are changing',
  // A column's corner dragged (4f-2), or a column, room beam, free wall or room moved (SM4): its
  // lengths' unit and the keys that change the drag.
  'plan.status.dragKeys.m': 'Lengths in metres · {shift} one direction · {alt} no snapping',
  'plan.status.dragKeys.ft':
    'Lengths in feet and inches · {shift} one direction · {alt} no snapping',
  // A free wall's or a room beam's end dragged, or drawn by a drag (2026-12-29).
  'plan.status.endKeys.m': 'Lengths in metres · {shift} horizontal or vertical · {alt} no snapping',
  'plan.status.endKeys.ft':
    'Lengths in feet and inches · {shift} horizontal or vertical · {alt} no snapping',
  // Such a move that shows no lengths (a room moved on its floor, SM4): its keys on their own.
  'plan.status.moveKeys': '{shift} one direction · {alt} no snapping',
  // After the hint while a room's lengths show (step 2, S9), or are hidden zoomed out (S12).
  'plan.status.lengthsNote.m': 'lengths in metres',
  'plan.status.lengthsNote.ft': 'lengths in feet and inches',
  'plan.status.lengthsHidden': 'zoom in to see the lengths',
  // Other rooms an edit made in one room changed (2026-12-29, `also-changes.js`), after the hint.
  'plan.status.alsoChanges.one': '{room} changes too',
  'plan.status.alsoChanges.another': 'another {room} changes too',
  'plan.status.alsoChanges.two': '{first} and {second} change too',
  'plan.status.alsoChanges.other': '{count} other rooms change too',
  // While a length is typed (step 4, 4a): the keys, as key caps; the arrow at the end that moves
  // keeps it instead, when the other end can move; what a length looks like, when what is typed
  // isn't one.
  'plan.status.lengthTyping': '{enter} applies · {tab} next length · {esc} cancels',
  'plan.status.lengthTypingSwap':
    '{enter} applies · {tab} next length · {esc} cancels · click the arrow to keep that end',
  'plan.status.lengthInvalid': 'Not a length: type it like {example}',
  // A diagonal's length, run, rise and angle (D11): the tag over the field, and an angle
  // mistyped.
  'plan.length.length': 'Length',
  'plan.length.run': 'Run · x',
  'plan.length.rise': 'Rise · y',
  'plan.length.angle': 'Angle · from x',
  'plan.status.angleInvalid': 'Not an angle: type it like {example}',
  // A length that can't be typed, in the plan's tooltip on its value (4d-4), and why
  // (`length-reasons.js`, 2026-12-29).
  'plan.length.readOnly': "Can't be typed: this length follows from the rest of the plan",
  'plan.length.split': "Can't be typed: it ends at a split point, which stays where it is",
  'plan.length.pinned': "Can't be typed: the walls at both its ends are pinned",
  'plan.length.bend': "Can't be typed: a shared wall ends at both its corners, so they stay",
  'plan.length.pinnedBend':
    "Can't be typed: the wall at one end is pinned, and a shared wall ends at the other",
  'plan.length.resting': "Can't be typed: both its ends rest on a wall or a beam",
  'plan.length.standing': "Can't be typed: there is a wall on both sides",
  'plan.length.bent': "Can't be typed: this free wall bends or is split",
  'plan.length.beam': "Can't be typed here: type the beam's distance and length in its fields",
  'plan.length.band': "Can't be typed here: this band is as long as its wall",
  // A pinned wall's badge on the canvas (step 3).
  'plan.wall.pinned': 'Pinned: stays in place while you edit other walls',
  // A refused edit in the status line (1e): "1 of 2" steps through several messages.
  'plan.message.position': '{index} of {total}',
  'plan.message.next': 'Next message',
  'plan.message.dismiss': 'Dismiss',
  // The plan's validation findings in the floor row (1e).
  'plan.issues.one': '{count} issue',
  'plan.issues.other': '{count} issues',
  'plan.issues.list': 'Issues',
  'plan.issues.open': 'Double-click to open',
  // A phone's list: a tap shows the element, the arrow beside it opens its entry.
  'plan.issues.openRow': 'Open {name}',
  // Problems to fix in the plan before saving its floor (bands 4a): the tag after their names.
  'plan.problem.tag': 'Plan',
  'plan.problem.pair': '{first} and {second}',
  // On the canvas, by a free wall's row side: a free wall stands in its room, so both sides face
  // it. The fields' tags and sources are core's words (`presentation.fieldTag`, G35).
  'plan.side.this': 'This side',
  // Select, then add (3b): the commands, what they need, and where nothing fits.
  'plan.tool.door': 'Add door',
  'plan.tool.window': 'Add window',
  'plan.tool.column': 'Add column',
  'plan.add.doorNeedsWall': 'Select a wall to add a door',
  'plan.add.windowNeedsWall': 'Select a wall to add a window',
  'plan.add.noRoomDoor': 'No room for a door on this wall',
  'plan.add.noRoomWindow': 'No room for a window on this wall',
  'plan.add.noRoomColumn': 'No room for a column here',
  // A phone's panel under the plan (2026-12-26): what it offers (`actions.js`)…
  'plan.action.select': 'Select',
  'plan.action.room': 'Room',
  'plan.action.wall': 'Wall',
  'plan.action.column': 'Column',
  'plan.action.beam': 'Beam',
  'plan.action.details': 'Details',
  'plan.action.open': 'Open',
  'plan.action.remove': 'Remove',
  'plan.action.door': 'Door',
  'plan.action.window': 'Window',
  'plan.action.split': 'Split',
  'plan.action.rejoin': 'Rejoin',
  'plan.action.pin': 'Pin',
  'plan.action.unpin': 'Unpin',
  'plan.action.flipHinge': 'Flip hinge',
  'plan.action.flipSwing': 'Flip side',
  // … what it says of what is selected or open (`summary.js`)…
  'plan.summary.rooms': 'Room',
  'plan.summary.walls': 'Wall',
  'plan.summary.doors': 'Door',
  'plan.summary.windows': 'Window',
  'plan.summary.columns': 'Column',
  'plan.summary.beams': 'Beam',
  'plan.summary.wallBeams': 'Beam',
  'plan.summary.cut': 'Split point',
  'plan.summary.roomCount.one': '{count} room',
  'plan.summary.roomCount.other': '{count} rooms',
  'plan.summary.noRooms': 'No rooms yet',
  'plan.summary.around': '{length} around',
  'plan.summary.thick': '{length} thick',
  'plan.summary.high': '{length} high',
  'plan.summary.sill': 'sill {length}',
  'plan.summary.underside': 'underside {length}',
  'plan.summary.in': 'in {wall}',
  // … and what a finger does now, by the tool.
  'plan.touch.floor': 'tap a room',
  'plan.touch.floorEmpty': 'draw the first one with Room',
  'plan.touch.room': 'tap a wall, a door or a length',
  'plan.touch.roomLocked': 'tap a wall or a door',
  'plan.touch.front': 'swipe for the next wall',
  'plan.touch.view3d': 'drag to turn, pinch to zoom',
  'plan.touch.draw-room': 'Drag to draw · or tap a corner, then type',
  'plan.touch.draw-wall': 'Drag to draw · or tap its first end, then type',
  'plan.touch.draw-beam': 'Drag to draw · or tap its first end, then type',
  'plan.touch.split': 'Tap a wall where it splits',
  'plan.touch.rejoin': 'Tap a split point to rejoin its wall',
  'plan.touch.pin': 'Tap a wall to pin or unpin it',
  // Around the field a length is typed in, over a phone's keyboard (`typed-length.js`).
  'plan.typed.was': 'was {value}',
  'plan.typed.apply': 'Apply',
  'plan.typed.draw': 'Draw',
  'plan.typed.otherEnd': 'Move the other end',
  'plan.typed.next': 'Next length',
  'plan.typed.split': 'Split {wall}',
  'plan.typed.splitOf': 'from one end, of {length}',
  'plan.typed.fromOtherEnd': 'From the other end',
  'plan.typed.width': 'Width',
  'plan.typed.depth': 'Depth',
  'plan.typed.length': 'Length',
  'plan.typed.turn': 'Turn',
  // The sheet with the fields, pulled up over the plan, and the panel's ×.
  'plan.sheet.raise': 'Show the fields',
  'plan.sheet.lower': 'Back to the plan',
  'plan.sheet.close': 'Close',
  // The plan in a phone's form: a picture that opens the editor.
  'plan.still.open': 'The plan of {floor}: open it',
  // A plan saved by a newer version of the app (step 6, 2, unit 7): shown in the canvas's place
  // and in the dialog the record opens with; the record opens read-only.
  'plan.version.newer':
    'This building plan was saved with a newer version of the app. Update the app to see or change it.',
  'plan.version.numbers': 'Plan version {version}; this app reads version {supported}.',
  'plan.version.readOnly': 'This record opens read-only',
};

/**
 * @param {keyof typeof TEXT} key
 * @param {Record<string, string | number>} [params]
 */
export function planText(key, params = {}) {
  return String(TEXT[key] ?? key).replace(/\{(\w+)\}/g, (match, name) =>
    name in params ? String(params[name]) : match
  );
}

/**
 * A text split around its `{placeholders}`, for texts that show keys as key caps:
 * [{ text: 'Drag a corner to reshape · ' }, { key: 'alt' }, { text: ' moves it freely' }, …].
 * @param {keyof typeof TEXT} key
 * @returns {Array<{ text: string } | { key: string }>}
 */
export function planTextParts(key) {
  return String(TEXT[key] ?? key)
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((part) => {
      const match = /^\{(\w+)\}$/.exec(part);
      return match ? { key: match[1] } : { text: part };
    });
}
