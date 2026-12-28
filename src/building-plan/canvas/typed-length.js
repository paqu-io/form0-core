/**
 * What a frontend shows around the field a length is typed in, when the field isn't over the length
 * itself (a phone's, over its keyboard): what is typed, what it was, and the buttons that stand for
 * the keys. The value, its status and its place are the `lengthField` report's.
 */
import { applyDraw, cancelDraw, turnDraw } from './draw-typing.js';
import { formatLength } from './draw/dimensions.js';
import { applyLengthEdit, cancelLengthEdit, swapLengthEnd } from './length-typing.js';
import { planText } from './plan-text.js';
import { applySplit } from './split-typing.js';

// A drawn room's other side.
const SWAPS = { width: 'plan.typed.depth', depth: 'plan.typed.width' };

/**
 * @param {object} view the plan's view
 * @returns {{ title: string, was: string | null, unit: string, apply: string,
 *   swap: { label: string, disabled: boolean } | null, next: string | null } | null} null while no
 *   length is typed; `unit` empty when what is typed carries its own
 */
export function typedLength(view) {
  const { lengthEdit, splitEdit, drawEdit, presentation } = view;
  const unit = presentation?.measurementSystem === 'imperial' ? '' : 'm';
  if (lengthEdit) {
    const { measure, initial, canSwap } = lengthEdit;
    const own = measure === 'angle' ? '' : unit;
    return {
      title: planText(`plan.length.${measure}`),
      was: planText('plan.typed.was', { value: `${initial}${own && ` ${own}`}` }),
      unit: own,
      apply: planText('plan.typed.apply'),
      swap: { label: planText('plan.typed.otherEnd'), disabled: !canSwap },
      next: planText('plan.typed.next'),
    };
  }
  if (splitEdit) {
    const { label = '' } = splitEdit.target;
    return {
      title: planText('plan.typed.split', { wall: label }).trim(),
      was: planText('plan.typed.splitOf', {
        length: formatLength(splitEdit.target.length, presentation, { unit: true }),
      }),
      unit,
      apply: planText('plan.action.split'),
      swap: { label: planText('plan.typed.fromOtherEnd'), disabled: false },
      next: null,
    };
  }
  if (!drawEdit) return null;
  const { axis } = drawEdit;
  return {
    title: planText(`plan.typed.${axis || 'length'}`),
    was: null,
    unit,
    apply: planText('plan.typed.draw'),
    swap: {
      label: planText(SWAPS[axis] || 'plan.typed.turn'),
      disabled: false,
    },
    next: null,
  };
}

/**
 * The button beside the field: the other end of a length moves instead, a split's distance is taken
 * from the wall's other end, a drawn room's other side is typed, or a drawn wall or beam turns.
 */
export function swapTyped(view) {
  if (view.lengthEdit) swapLengthEnd(view);
  else if (view.drawEdit && !view.drawEdit.axis) turnDraw(view);
  else view.lengthFieldKey('Tab');
}

/** What was typed applied: once it is done, true; false while it stays open. */
export async function applyTyped(view) {
  if (view.lengthEdit) await applyLengthEdit(view);
  else if (view.splitEdit) await applySplit(view);
  else await applyDraw(view);
  return !typedLength(view);
}

/** What is typed given up, with the tool it came from. */
export function cancelTyped(view) {
  if (view.lengthEdit) cancelLengthEdit(view);
  else if (view.drawEdit) cancelDraw(view);
  else view.setTool('select');
}
