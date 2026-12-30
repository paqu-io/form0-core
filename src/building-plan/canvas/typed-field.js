/**
 * The length being typed on the plan, whichever way: a length's own (`length-typing.js`), Split's
 * distance (`split-typing.js`) or one of what is drawn (`draw-typing.js`). A plan question open on
 * the canvas sets it aside: the answer comes first, the plan shows its lengths as after a drag, and
 * the field is back, as it was typed, if the previous layout is kept (found 2026-12-30: the field
 * stayed over the question's plan, on top of what it names).
 */

/** What is being typed now, or null: nothing, or a question open on the canvas. */
export const typedNow = (canvas) =>
  canvas.questionView ? null : canvas.lengthEdit || canvas.splitEdit || canvas.drawEdit || null;

/**
 * Tells the frontend's field what to show and where (screen pixels from the canvas's top left),
 * when that changed; null for no field.
 * @param {object} canvas
 * @param {object | null} detail
 */
export function tellTypedField(canvas, detail) {
  const shown = canvas.questionView ? null : detail;
  const signature = JSON.stringify(shown);
  if (signature === canvas.lengthEditReported) return;
  canvas.lengthEditReported = signature;
  canvas.tell('lengthField', shown);
}
