/**
 * Where a beam's or a band's name stands on Front: at its usual place, or, where something else on
 * the wall crosses it there, on a stretch of the beam that is clear. In px.
 */

const EDGE = 6; // px from the stretch's end to the name
const ABOVE = 8; // px the letters reach over the line they stand on, and under it
const BELOW = 2;

/** The stretches of a box, left to right, that none of the others reaches into at the name's height. */
function clearStretches(box, y, others) {
  const end = box.x + box.w;
  const inWay = others
    .filter((o) => o.x < end && o.x + o.w > box.x && o.y < y + BELOW && o.y + o.h > y - ABOVE)
    .sort((a, b) => a.x - b.x);
  const clear = [];
  let from = box.x;
  for (const other of inWay) {
    if (other.x > from) clear.push([from, other.x]);
    from = Math.max(from, other.x + other.w);
  }
  if (from < end) clear.push([from, end]);
  return clear;
}

/**
 * @param {{ x: number, y: number, w: number, h: number }} box the beam's
 * @param {{ width: number, atEnd: boolean }} name `atEnd`: at the right end, else in the middle
 * @param {Array<{ x: number, y: number, w: number, h: number }>} others what else is on the wall
 */
export function beamName(box, { width, atEnd }, others) {
  const y = box.y + box.h / 2 + 3.5;
  const on = ([from, to]) =>
    atEnd ? { x: to - EDGE, y, anchor: 'end' } : { x: (from + to) / 2, y, anchor: 'middle' };
  const usual = on([box.x, box.x + box.w]);
  const left = atEnd ? usual.x - width : usual.x - width / 2;
  const clear = clearStretches(box, y, others);
  if (clear.some(([from, to]) => from <= left && to >= left + width)) return usual;
  const wide = clear.filter(([from, to]) => to - from >= width + 2 * EDGE);
  // None is wide enough: crossed, but where it is looked for.
  if (!wide.length) return usual;
  // A band's as near its right end as it goes; a beam's on its widest stretch.
  return on(atEnd ? wide.at(-1) : wide.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a)));
}
