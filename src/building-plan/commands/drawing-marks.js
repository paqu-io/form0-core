/**
 * The marks of a drawing: one for each thing in it, in the order given, written where there is room.
 * @param {object} grid `createTextGrid`'s
 * @param {{ kind: string, id: string }[]} entries what is drawn; one can be there twice
 * @param {(entry: { kind: string, id: string }) => { mark: string, name: string, title: string }}
 *   labelOf `title`: its name with its mark
 */
export function createDrawingMarks(grid, entries, labelOf) {
  const marks = new Map();
  for (const { kind, id } of entries)
    if (!marks.has(id)) marks.set(id, { kind, id, ...labelOf({ kind, id }) });
  const written = new Set();
  const listed = (isWritten) =>
    [...marks.values()]
      .filter(({ id }) => written.has(id) === isWritten)
      .map(({ mark, name, kind, id }) => ({ mark, name, kind, id }));
  return {
    /**
     * @param {string} id
     * @param {(length: number, isNamed: boolean) => { column: number, line: number }[]} candidatesOf
     * @param {{ over?: string, named?: boolean }} [options] `over`: its own characters that the mark
     *   can stand on; `named`: with its name, if there is room
     */
    write(id, candidatesOf, { over, named = false } = {}) {
      if (written.has(id)) return;
      const { mark, name, title } = marks.get(id);
      const write = (text, isNamed) =>
        grid.write(text, candidatesOf(text.length, isNamed), { over, owner: id });
      if ((named && name && write(title, true)) || write(mark, false)) written.add(id);
    },
    /** `unmarked`: those with no room for their mark, if any. */
    all: () => ({
      marks: listed(true),
      ...(written.size < marks.size ? { unmarked: listed(false) } : {}),
    }),
  };
}
