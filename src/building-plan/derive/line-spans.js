import { SAME, along, pointAt, stationsWithin } from './grid.js';

/**
 * Attach anchors (subject per span) and cut stations to each room line, in the line's own
 * stations (metres from the line start).
 */
export function annotateLines(lines, primary) {
  const anchorsByEdge = new Map();
  for (const anchor of primary.anchors) {
    const key = `${anchor.roomId}:${anchor.edgeId}`;
    if (!anchorsByEdge.has(key)) anchorsByEdge.set(key, []);
    anchorsByEdge.get(key).push(anchor);
  }
  for (const line of lines) {
    line.anchors = [];
    for (const edge of line.edges) {
      const length = edge.to - edge.from;
      for (const anchor of anchorsByEdge.get(`${line.roomId}:${edge.id}`) || [])
        line.anchors.push({
          subjectId: anchor.subjectId,
          faceId: anchor.faceId,
          from: edge.from + anchor.from,
          to: edge.from + (anchor.to ?? length),
        });
    }
    line.anchors.sort((a, b) => a.from - b.from);
  }
  return lines;
}

/** The anchor covering a station interval's midpoint, if any. */
export function anchorAt(line, from, to) {
  const middle = (from + to) / 2;
  return line.anchors.find((anchor) => anchor.from <= middle + SAME && anchor.to >= middle - SAME);
}

/**
 * The subject a contact between facing lines `a` and `b` takes its width from: the anchor of the
 * line whose room id sorts first, else the other's. The derivation and the commands that decide
 * whether a contact forms must read the same one (G24).
 */
export function contactSubjectId(a, onA, b, onB) {
  const anchors = [anchorAt(a, ...onA), anchorAt(b, ...onB)];
  if (b.roomId < a.roomId) anchors.reverse();
  return (anchors[0] ?? anchors[1])?.subjectId ?? null;
}

/**
 * The stretches of a contact between facing lines `a` and `b` over `interval` (stations of `a`),
 * divided wherever either line's anchors end or a cut stands: `{ from, to, onB }`, `onB` the
 * stretch in `b`'s stations. The derivation and the commands judge a contact stretch by stretch.
 */
export function contactStretches(a, b, interval) {
  const fromB = lineStations(b).map((station) => along(a.frame, pointAt(b.frame, station)));
  const stations = stationsWithin([...lineStations(a), ...fromB], ...interval);
  const toB = (station) => along(b.frame, pointAt(a.frame, station));
  return stations.slice(1).map((to, i) => {
    const from = stations[i];
    return { from, to, onB: [toB(from), toB(to)].sort((x, y) => x - y) };
  });
}

/** Every station where a piece may have to end: anchor ends and cuts. */
export function lineStations(line) {
  return [
    ...line.anchors.flatMap((anchor) => [anchor.from, anchor.to]),
    ...line.cuts.map((cut) => cut.station),
  ];
}
