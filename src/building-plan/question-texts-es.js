/** The plan questions' sentences in Spanish (G33), keyed by their English (`question-texts.js`). */
export const QUESTION_TEXTS_ES = Object.freeze({
  // Shared by every question.
  'Keep the previous layout': 'Mantener la disposición anterior',
  Cancel: 'Cancelar',
  empty: 'vacío',
  '{label}: {value}': '{label}: {value}',
  'Beam {label}': 'Viga {label}',
  'A beam': 'Una viga',
  'A door': 'Una puerta',
  'A window': 'Una ventana',
  'A wall': 'Un muro',
  'This wall': 'Este muro',
  'Wall {label}': 'El muro {label}',
  'Room {number}': 'Habitación {number}',
  '{name} (room {number})': '{name} (habitación {number})',
  'a room': 'una habitación',
  'the floor': 'la planta',
  'the outside': 'el exterior',
  'another source': 'otra fuente',
  'portion {number}': 'parte {number}',
  "{field} on {room}'s side": '{field} del lado de {room}',
  '{field} on the outside': '{field} del lado exterior',
  '{name} no longer in the plan': '{name} ya no forma parte del plano',
  '{name} is no longer part of the plan': '{name} ya no forma parte del plano',

  // Walls removed by an edit.
  '1 record in {field}': '1 registro en {field}',
  '{count} records in {field}': '{count} registros en {field}',
  '{name} removed, with its answers': '{name} eliminado, con sus respuestas',
  '{name} removed, with its record': '{name} eliminado, con su registro',
  '{name} removed, with its {count} records': '{name} eliminado, con sus {count} registros',
  '{name} removed, with its {value}': '{name} eliminado, con su valor {value}',
  '{names} removed, with their answers': '{names} eliminados, con sus respuestas',
  'After this edit, {name} is no longer part of the plan. Its own answers go with it: {answers}.':
    'Tras este cambio, {name} ya no forma parte del plano. Sus respuestas se eliminan con el muro: {answers}.',
  '{name} inside {covering}': '{name} dentro de {covering}',
  'other walls': 'otros muros',
  'After this edit, {name} lies inside {covering} and is no longer a wall of its own. Its own answers go with it: {answers}.':
    'Tras este cambio, {name} queda dentro de {covering} y ya no es un muro propio. Sus respuestas se eliminan con el muro: {answers}.',
  'Walls no longer in the plan': 'Muros que ya no forman parte del plano',
  'Walls inside other walls': 'Muros dentro de otros muros',
  'Walls removed by this edit': 'Muros eliminados por este cambio',
  'After this edit, these walls are no longer part of the plan. Their own answers go with them: {list}.':
    'Tras este cambio, estos muros ya no forman parte del plano. Sus respuestas se eliminan con ellos: {list}.',
  'After this edit, these walls lie inside other walls and are no longer walls of their own. Their own answers go with them: {list}.':
    'Tras este cambio, estos muros quedan dentro de otros muros y ya no son muros propios. Sus respuestas se eliminan con ellos: {list}.',
  'After this edit, {fates}. Their own answers go with them: {list}.':
    'Tras este cambio, {fates}. Sus respuestas se eliminan con ellos: {list}.',
  '{name} lies inside {covering}': '{name} queda dentro de {covering}',

  // Choose one value: a shared wall, or a rejoin.
  'Shared wall: choose one value': 'Muro compartido: elige un valor',
  'Rejoin: choose one value': 'Reunir: elige un valor',
  'Shared wall: choose whose values apply': 'Muro compartido: elige qué valores se aplican',
  'Rejoin: choose which values to keep': 'Reunir: elige qué valores conservar',
  '{subject} is shared by {rooms}, which give different values for {field}. Choose the one that applies to this wall; you can still change it on the wall later.':
    '{subject} está compartido por {rooms}, que dan valores distintos para {field}. Elige el que se aplica a este muro; podrás cambiarlo en el muro más adelante.',
  '{names} have different values for {field}. Choose the one the rejoined wall keeps; you can still change it on the wall later.':
    '{names} tienen valores distintos para {field}. Elige el que conserva el muro reunido; podrás cambiarlo en el muro más adelante.',
  '{subject} is shared by {rooms}, which give different values: {differences}. Choose whose values apply to this wall; you can still change each one on the wall later.':
    '{subject} está compartido por {rooms}, que dan valores distintos: {differences}. Elige qué valores se aplican a este muro; podrás cambiar cada uno en el muro más adelante.',
  '{names} have different values: {differences}. Choose which values the rejoined wall keeps; you can still change each one on the wall later.':
    '{names} tienen valores distintos: {differences}. Elige qué valores conserva el muro reunido; podrás cambiar cada uno en el muro más adelante.',
  "{name}'s values": 'Valores de {name}',
  'Cancel edit': 'Cancelar el cambio',
  'Cancel rejoin': 'No reunir',

  // Review wall changes.
  'Review wall changes': 'Revisar los cambios de los muros',
  '{label} (part of {from})': '{label} (parte de {from})',
  '{name} is now an interior wall: its {field} is shown at the interior default, {after}. It was {before}.':
    '{name} es ahora un muro interior: {field} pasa al valor predeterminado de los muros interiores, {after}. Antes: {before}.',
  '{name} is now an exterior wall: its {field} is shown at the exterior default, {after}. It was {before}.':
    '{name} es ahora un muro exterior: {field} pasa al valor predeterminado de los muros exteriores, {after}. Antes: {before}.',
  "{name}'s {field} is shown at the new default, {after}. It was {before}.":
    'En {name}, {field} pasa al nuevo valor predeterminado, {after}. Antes: {before}.',
  'The {field} of {name} is shown at the new default, {after}. It was {before}.':
    'En {name}, {field} pasa al nuevo valor predeterminado, {after}. Antes: {before}.',
  'These values are shown at their new defaults: {walls}.':
    'Nuevos valores predeterminados mostrados: {walls}.',
  '{name}, now interior: {values}': '{name}, ahora interior: {values}',
  '{name}, now exterior: {values}': '{name}, ahora exterior: {values}',
  '{field} {after} (was {before})': '{field} {after} (antes: {before})',
  'This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.':
    'Esta división copia las respuestas personalizadas y los registros en las partes resultantes. Confirma que la copia es adecuada.',
  '{value}, interior default': '{value}, valor interior predeterminado',
  '{value}, exterior default': '{value}, valor exterior predeterminado',
  '{value}, new default': '{value}, nuevo valor predeterminado',
  'New defaults, as shown': 'Nuevos valores predeterminados, como se muestra',
  '{value}, as before': '{value}, como antes',
  'Previous values': 'Valores anteriores',
  '{choice} and copy answers': '{choice} y copiar las respuestas',
  '{choice}, and copy answers': '{choice}, y copiar las respuestas',
  'Copy answers': 'Copiar las respuestas',
  'Cancel operation': 'Cancelar la operación',

  // Bands with values of their own.
  'Bands with values of their own': 'Bandas con valores propios',
  "{wall}'s {band}": '{band} de {wall}',
  'underside {value}': 'cara inferior {value}',
  'depth {value}': 'canto {value}',
  'width {value}': 'anchura {value}',
  '{band} has values of its own ({values}). Remove it?':
    '{band} tiene valores propios ({values}). ¿Eliminar de todos modos?',
  'These bands have values of their own: {list}. Remove them?':
    'Estas bandas tienen valores propios: {list}. ¿Eliminar de todos modos?',
  'Remove it': 'Eliminar',
  'Remove them': 'Eliminar',
  "Keep this wall's band": 'Mantener la banda de este muro',
  "Keep those walls' bands": 'Mantener las bandas de esos muros',

  // Openings in the way.
  'Openings in the way': 'Aberturas en conflicto',
  'This edit runs {bands} into 1 opening: {openings}.':
    'Este cambio lleva {bands} dentro de 1 abertura: {openings}.',
  'This edit runs {bands} into {count} openings: {openings}.':
    'Este cambio lleva {bands} dentro de {count} aberturas: {openings}.',
  '{count} more': '{count} más',
  '{names} would keep no height: fitting leaves it as it is.':
    '{names} se quedaría sin altura: el ajuste la deja como está.',
  '{names} would keep no height: fitting leaves them as they are.':
    '{names} se quedarían sin altura: el ajuste las deja como están.',
  'Fit the openings': 'Ajustar las aberturas',
  "Keep them, I'll fix them": 'Mantenerlas, las corregiré yo',
  'Cut the band': 'Cortar la banda',

  // The door cut.
  'Openings no longer in the plan': 'Aberturas que ya no forman parte del plano',
  'After this edit, {wall} is no longer part of the plan, and {name} with it.':
    'Tras este cambio, {wall} ya no forma parte del plano, y {name} tampoco.',
  'After this edit, {wall} ends before {name}, so {name} is no longer part of the plan.':
    'Tras este cambio, {wall} termina antes de {name}, así que {name} ya no forma parte del plano.',
  'After this edit, {name} no longer fits on {wall}, so {name} is no longer part of the plan.':
    'Tras este cambio, {name} ya no cabe en {wall}, así que {name} ya no forma parte del plano.',
  'After this edit, {clauses}, so {names} are no longer part of the plan.':
    'Tras este cambio, {clauses}, así que {names} ya no forman parte del plano.',
  '{wall} ends before {names}': '{wall} termina antes de {names}',
  '{name} no longer fits on {wall}': '{name} ya no cabe en {wall}',
  '{names} no longer fit on {wall}': '{names} ya no caben en {wall}',
  '{name} removed': '{name} eliminada',
  '{names} removed': '{names} eliminadas',
});
