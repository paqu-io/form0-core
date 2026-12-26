// The eight ways to lay a plan on the page. `flipped`: a mirror, which turns an outline's order round.

const TURNS = {
  asDrawn: { to: ({ x, y }) => [x, y], back: ({ x, y }) => [x, y] },
  mirrored: { flipped: true, to: ({ x, y }, w) => [w - x, y], back: ({ x, y }, w) => [w - x, y] },
  upsideDown: {
    flipped: true,
    to: ({ x, y }, w, h) => [x, h - y],
    back: ({ x, y }, w, h) => [x, h - y],
  },
  half: { to: ({ x, y }, w, h) => [w - x, h - y], back: ({ x, y }, w, h) => [w - x, h - y] },
  quarter: { to: ({ x, y }, w, h) => [h - y, x], back: ({ x, y }, w, h) => [y, h - x] },
  threeQuarters: { to: ({ x, y }, w) => [y, w - x], back: ({ x, y }, w) => [w - y, x] },
  diagonal: { flipped: true, to: ({ x, y }) => [y, x], back: ({ x, y }) => [y, x] },
  otherDiagonal: {
    flipped: true,
    to: ({ x, y }, w, h) => [h - y, w - x],
    back: ({ x, y }, w, h) => [w - y, h - x],
  },
};

const point = ([x, y]) => ({ x: +x.toFixed(9), y: +y.toFixed(9) });

/** `to`: a place as drawn, on the page; `back`: a place on the page, as drawn. */
export function planTurn({ turn = 'asDrawn', width, height } = {}) {
  const { to, back, flipped = false } = TURNS[turn];
  return {
    flipped,
    to: (place) => point(to(place, width, height)),
    back: (place) => point(back(place, width, height)),
  };
}
