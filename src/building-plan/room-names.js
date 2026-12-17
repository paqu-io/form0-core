/**
 * A room as a refusal or the Shared wall note names it (refusals unit, 2026-12-16): its name as
 * its field shows it (a choice's label in the plan's language, a typed name as typed), told apart
 * by position when another room in `among` has the same name ("Bedroom (room 2)"), else its
 * position ("Room 2"). A part is plain data, so an issue or a field state carries it and the
 * plan's language words it where it leaves core. No imports: the presentation's tag note uses it.
 */

const fill = (text, params) =>
  text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));

/** A room's name as answered, untranslated ("Bedroom"), or null. */
export const roomNameText = (value) =>
  (typeof value === 'string'
    ? value
    : (value?.other?.[0]?.label ?? value?.choice?.[0]?.label ?? value?.choice?.[0]?.value)) || null;

/**
 * @param {object} room
 * @param {object[]} rooms its floor's rooms, for its position
 * @param {object[]} [among] the rooms it is told apart from (its floor's by default)
 * @returns {{ kind: 'room', name: unknown, number: number, repeated: boolean }}
 */
export function roomPart(room, rooms, among = rooms) {
  const name = room?.values?.room_name ?? null;
  const text = roomNameText(name);
  return {
    kind: 'room',
    name,
    number: rooms.findIndex((entry) => entry.id === room?.id) + 1,
    repeated:
      Boolean(text) &&
      among.some(
        (other) => other.id !== room?.id && roomNameText(other.values?.room_name) === text
      ),
  };
}

/**
 * A room part in the plan's language.
 * @param {ReturnType<typeof roomPart>} part
 * @param {(text: string) => string} t the plan's translation
 */
export function sayRoomName(part, t) {
  const raw = part.name;
  const name =
    typeof raw === 'string'
      ? raw
      : (raw?.other?.[0]?.label ??
        (raw?.choice?.[0] ? t(raw.choice[0].label ?? raw.choice[0].value) : undefined));
  if (!name) return fill(t('Room {number}'), { number: part.number });
  return part.repeated ? fill(t('{name} (room {number})'), { name, number: part.number }) : name;
}
