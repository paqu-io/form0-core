/**
 * Front's moves: the wall going to a new place on the screen (another layout, back to the fit), and
 * the next wall sliding in as this one slides out. At once where the screen asks for less motion.
 */
import { VIEW_MOTION_MS } from '../view-motion.js';

const SLIDE_MS = 240;

/** Ends the move that runs: everything is where it was going. */
export function settleFront(view) {
  const { motion } = view.front;
  if (!motion) return;
  view.front.motion = null;
  view.cancelFrame(motion.frame);
  motion.done();
}

/** Runs a move: `step` gets its share, eased, a frame at a time; `done` ends it. */
function runFront(view, ms, step, done) {
  if (view.lessMotion()) {
    done();
    view.render();
    return;
  }
  const motion = { frame: null, start: null, done };
  const tick = (time) => {
    motion.start ??= time;
    const share = Math.min(1, Math.max(0, (time - motion.start) / ms));
    if (share === 1) settleFront(view);
    else {
      step(1 - (1 - share) ** 3);
      motion.frame = view.nextFrame(tick);
    }
    view.render();
  };
  view.front.motion = motion;
  motion.frame = view.nextFrame(tick);
}

/** The wall goes from where it was drawn last to where it stands after `change`. */
export function glideFront(view, change) {
  settleFront(view);
  const { front } = view;
  const from = front.place;
  change();
  if (!from) return view.render();
  front.glide = { from, share: 0 };
  const step = (share) => {
    front.glide.share = share;
  };
  runFront(view, VIEW_MOTION_MS, step, () => {
    front.glide = null;
  });
}

/**
 * The wall slides out and its neighbour in, from wherever a finger has it; `by` 0, it comes back.
 * @param {() => void} arrived shows the neighbour
 */
export function slideFront(view, by, arrived = () => {}) {
  settleFront(view);
  const { front } = view;
  const from = front.slide;
  const to = -by * view.getViewSize().width;
  // Back already, or no size yet to slide across.
  if (from === to) return arrived();
  const step = (share) => {
    front.slide = from + (to - from) * share;
  };
  runFront(view, SLIDE_MS, step, () => {
    front.slide = 0;
    arrived();
  });
}
