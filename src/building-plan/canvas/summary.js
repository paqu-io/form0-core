/**
 * What a frontend's panel says of the plan (a phone's, under the plan): the name of the element
 * selected, or of the room or floor open, with its main measures, and what a finger does now. The
 * measures are the model's, in the plan's units and language.
 */
import { alsoChanges } from './also-changes.js';
import { buildingPlanDecimalSign } from '../length-text.js';
import { buildingPlanDisplayUnit, convertBuildingPlanValue } from '../display-units.js';
import { buildingPlanRoomMeasures } from '../record-measures.js';
import { formatLength } from './draw/dimensions.js';
import { planText } from './plan-text.js';
import { shownEntry } from './selected.js';
import { view3dNote } from './view-3d/view-3d-note.js';
import { data3d } from './view-3d/view-3d-place.js';

const TOOL_NAMES = {
  'draw-room': 'plan.action.room',
  'draw-wall': 'plan.action.wall',
  'draw-beam': 'plan.action.beam',
  split: 'plan.action.split',
  rejoin: 'plan.action.rejoin',
  pin: 'plan.action.pin',
};

/** Its texts for one view: lengths and areas as the plan writes them, nothing for one unknown. */
function wording(view) {
  const { presentation } = view;
  const length = (metres) =>
    Number.isFinite(metres) ? formatLength(metres, presentation, { unit: true }) : null;
  const said = (key, name, value) => (value == null ? null : planText(key, { [name]: value }));
  return {
    length,
    said,
    size: (width, height) =>
      Number.isFinite(width) && Number.isFinite(height)
        ? `${formatLength(width, presentation)} × ${length(height)}`
        : length(width),
    area(squareMetres) {
      if (!Number.isFinite(squareMetres)) return null;
      const { unit, factor } = buildingPlanDisplayUnit(
        presentation?.measurementSystem || 'si',
        'area'
      );
      const value = convertBuildingPlanValue(squareMetres, factor).toFixed(1);
      return `${value.replace('.', buildingPlanDecimalSign(presentation?.locale))} ${unit}`;
    },
  };
}

/** The floor shown, as core's model has it. */
const floorOf = (view) => view.controller?.getActiveFloorModel?.() || null;

const measuresOf = (floor, roomId) => {
  const room = floor?.rooms.find((entry) => entry.id === roomId);
  return room ? buildingPlanRoomMeasures(floor, room) : null;
};

const roomCount = (count) =>
  planText(count === 1 ? 'plan.summary.roomCount.one' : 'plan.summary.roomCount.other', {
    count: String(count),
  });

/** What is said of each kind of element, `entry` as the canvas shows it. */
const FACTS = {
  rooms: (view, entry, { area, length, said }) => {
    const measures = measuresOf(floorOf(view), entry.id);
    return [
      area(measures?.area),
      said('plan.summary.around', 'length', length(measures?.perimeter)),
    ];
  },
  walls: (view, entry, { length, said }) => [
    length(measuresOf(floorOf(view), entry.roomId)?.faces.get(entry.id)),
    said('plan.summary.thick', 'length', length(entry.thickness)),
    said('plan.summary.high', 'length', length(entry.height)),
  ],
  doors: (view, entry, words) => [words.size(entry.width, entry.height), inWall(view, entry)],
  windows: (view, entry, words) => [
    words.size(entry.width, entry.height),
    words.said('plan.summary.sill', 'length', words.length(entry.distanceFromFloor)),
    inWall(view, entry),
  ],
  columns: (view, entry, { size, length, said }) => [
    size(entry.width, entry.height),
    said('plan.summary.high', 'length', length(entry.vertical)),
  ],
  beams: (view, entry, { size, length }) => [length(entry.length), size(entry.width, entry.height)],
  wallBeams: (view, entry, { size, length, said }) => [
    size(entry.width, entry.depth),
    said('plan.summary.underside', 'length', length(entry.underside)),
    inWall(view, entry),
  ],
};

function inWall(view, entry) {
  const wall = shownEntry(view, { collection: 'walls', id: entry.wallId });
  return wall?.displayLabel ? planText('plan.summary.in', { wall: wall.displayLabel }) : null;
}

/** The element selected, but for the room open itself, which stands for nothing selected. */
export function selectedInside(view) {
  const { selection } = view;
  const entry = shownEntry(view, selection);
  if (!entry || (selection.collection === 'rooms' && view.controller?.scope?.roomId)) return null;
  return { collection: selection.collection, entry };
}

/**
 * The element an entry of its own is about (`setFocus`), as the canvas shows it: the panel is about
 * that one, whatever is selected. Null for a room's or a floor's.
 */
export function entryElement(view) {
  const { focus } = view;
  if (!focus || focus.collection === 'rooms') return null;
  const entry = shownEntry(view, focus);
  return entry ? { collection: focus.collection, entry } : null;
}

/** What a finger does now, a key of `planText`, or null. */
function touchHint(view, selected) {
  if (view.mode !== 'select') return `plan.touch.${view.mode}`;
  if (view.view3dShown()) return selected ? null : 'plan.touch.view3d';
  if (view.frontShown()) return selected ? null : 'plan.touch.front';
  if (selected || (view.readOnly && !view.lockedSelection)) return null;
  const { roomId, floorId } = view.controller?.scope || {};
  if (roomId) return view.readOnly ? 'plan.touch.roomLocked' : 'plan.touch.room';
  if (!floorId) return null;
  return view.rooms.length ? 'plan.touch.floor' : view.readOnly ? null : 'plan.touch.floorEmpty';
}

/**
 * What the panel says now.
 * @param {object} view the plan's view
 * @returns {{ title: string, facts: string[], hint: string | null }}
 */
export function planSummary(view) {
  const words = wording(view);
  // In 3D nothing shows what is selected on the plan; and it says what it leaves out.
  const in3d = view.view3dShown();
  const selected = entryElement(view) || (in3d ? null : selectedInside(view));
  const hintKey = touchHint(view, selected);
  const leftOut = in3d ? view3dNote(data3d(view)) : null;
  const others = in3d || view.frontShown() ? null : alsoChanges(view);
  const summary = (title, facts) => ({
    title: title || '',
    facts: facts.filter(Boolean),
    hint:
      leftOut || (others && planText(others.key, others.params)) || (hintKey && planText(hintKey)),
  });
  if (TOOL_NAMES[view.mode]) return summary(planText(TOOL_NAMES[view.mode]), []);
  if (selected?.collection === 'cuts') return summary(planText('plan.summary.cut'), []);
  if (selected)
    return summary(
      selected.entry.displayLabel || planText(`plan.summary.${selected.collection}`),
      FACTS[selected.collection]?.(view, selected.entry, words) || []
    );
  const floor = floorOf(view);
  const { roomId } = view.controller?.scope || {};
  if (roomId) {
    const room = shownEntry(view, { collection: 'rooms', id: roomId });
    return summary(room?.displayLabel || planText('plan.summary.rooms'), [
      words.area(measuresOf(floor, roomId)?.area),
    ]);
  }
  const rooms = floor?.rooms || [];
  const total = rooms.reduce((sum, room) => sum + measuresOf(floor, room.id).area, 0);
  return summary(view.controller?.getActiveFloor()?.label, [
    rooms.length ? roomCount(rooms.length) : planText('plan.summary.noRooms'),
    rooms.length ? words.area(total) : null,
  ]);
}
