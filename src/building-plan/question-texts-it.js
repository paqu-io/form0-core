/** The plan questions' sentences in Italian (G33), keyed by their English (`question-texts.js`). */
export const QUESTION_TEXTS_IT = Object.freeze({
  // Shared by every question.
  'Keep the previous layout': 'Mantieni la disposizione precedente',
  Cancel: 'Annulla',
  empty: 'vuoto',
  '{label}: {value}': '{label}: {value}',
  'Beam {label}': 'Trave {label}',
  'A beam': 'Una trave',
  'A door': 'Una porta',
  'A window': 'Una finestra',
  'A wall': 'Una parete',
  'This wall': 'Questa parete',
  'Wall {label}': 'La parete {label}',
  'Room {number}': 'Stanza {number}',
  '{name} (room {number})': '{name} (stanza {number})',
  'a room': 'una stanza',
  'the floor': 'il piano',
  'the outside': 'l’esterno',
  'another source': 'un’altra fonte',
  'portion {number}': 'porzione {number}',
  "{field} on {room}'s side": '{field} sul lato di {room}',
  '{field} on the outside': '{field} sul lato esterno',
  '{name} no longer in the plan': '{name} non fa più parte della pianta',
  '{name} is no longer part of the plan': '{name} non fa più parte della pianta',

  // Walls removed by an edit.
  '1 record in {field}': '1 record in {field}',
  '{count} records in {field}': '{count} record in {field}',
  '{name} removed, with its answers': '{name} rimossa, con le sue risposte',
  '{name} removed, with its record': '{name} rimossa, con il suo record',
  '{name} removed, with its {count} records': '{name} rimossa, con i suoi {count} record',
  '{name} removed, with its {value}': '{name} rimossa, con il suo valore {value}',
  '{names} removed, with their answers': '{names} rimosse, con le loro risposte',
  'After this edit, {name} is no longer part of the plan. Its own answers go with it: {answers}.':
    'Dopo questa modifica, {name} non fa più parte della pianta. Le sue risposte vengono rimosse con la parete: {answers}.',
  '{name} inside {covering}': '{name} dentro {covering}',
  'other walls': 'altre pareti',
  'After this edit, {name} lies inside {covering} and is no longer a wall of its own. Its own answers go with it: {answers}.':
    'Dopo questa modifica, {name} si trova dentro {covering} e non è più una parete a sé. Le sue risposte vengono rimosse con la parete: {answers}.',
  'Walls no longer in the plan': 'Pareti che non fanno più parte della pianta',
  'Walls inside other walls': 'Pareti dentro altre pareti',
  'Walls removed by this edit': 'Pareti rimosse da questa modifica',
  'After this edit, these walls are no longer part of the plan. Their own answers go with them: {list}.':
    'Dopo questa modifica, queste pareti non fanno più parte della pianta. Le loro risposte vengono rimosse con esse: {list}.',
  'After this edit, these walls lie inside other walls and are no longer walls of their own. Their own answers go with them: {list}.':
    'Dopo questa modifica, queste pareti si trovano dentro altre pareti e non sono più pareti a sé. Le loro risposte vengono rimosse con esse: {list}.',
  'After this edit, {fates}. Their own answers go with them: {list}.':
    'Dopo questa modifica, {fates}. Le loro risposte vengono rimosse con esse: {list}.',
  '{name} lies inside {covering}': '{name} si trova dentro {covering}',

  // Choose one value: a shared wall, or a rejoin.
  'Shared wall: choose one value': 'Parete condivisa: scegli un valore',
  'Rejoin: choose one value': 'Riunisci: scegli un valore',
  'Shared wall: choose whose values apply': 'Parete condivisa: scegli quali valori applicare',
  'Rejoin: choose which values to keep': 'Riunisci: scegli quali valori mantenere',
  '{subject} is shared by {rooms}, which give different values for {field}. Choose the one that applies to this wall; you can still change it on the wall later.':
    '{subject} è condivisa da {rooms}, che danno valori diversi per {field}. Scegli quello che vale per questa parete; potrai comunque modificarlo sulla parete in seguito.',
  '{names} have different values for {field}. Choose the one the rejoined wall keeps; you can still change it on the wall later.':
    '{names} hanno valori diversi per {field}. Scegli quello che mantiene la parete riunita; potrai comunque modificarlo sulla parete in seguito.',
  '{subject} is shared by {rooms}, which give different values: {differences}. Choose whose values apply to this wall; you can still change each one on the wall later.':
    '{subject} è condivisa da {rooms}, che danno valori diversi: {differences}. Scegli quali valori valgono per questa parete; potrai comunque modificarli uno per uno sulla parete in seguito.',
  '{names} have different values: {differences}. Choose which values the rejoined wall keeps; you can still change each one on the wall later.':
    '{names} hanno valori diversi: {differences}. Scegli quali valori mantiene la parete riunita; potrai comunque modificarli uno per uno sulla parete in seguito.',
  "{name}'s values": 'Valori di {name}',
  'Cancel edit': 'Annulla la modifica',
  'Cancel rejoin': 'Non riunire',

  // Review wall changes.
  'Review wall changes': 'Verifica le modifiche alle pareti',
  '{label} (part of {from})': '{label} (parte di {from})',
  '{name} is now an interior wall: its {field} is shown at the interior default, {after}. It was {before}.':
    '{name} è ora una parete interna: {field} passa al valore predefinito delle pareti interne, {after}. Prima: {before}.',
  '{name} is now an exterior wall: its {field} is shown at the exterior default, {after}. It was {before}.':
    '{name} è ora una parete esterna: {field} passa al valore predefinito delle pareti esterne, {after}. Prima: {before}.',
  "{name}'s {field} is shown at the new default, {after}. It was {before}.":
    'Su {name}, {field} passa al nuovo valore predefinito, {after}. Prima: {before}.',
  'The {field} of {name} is shown at the new default, {after}. It was {before}.':
    'Su {name}, {field} passa al nuovo valore predefinito, {after}. Prima: {before}.',
  'These values are shown at their new defaults: {walls}.':
    'Nuovi valori predefiniti mostrati: {walls}.',
  '{name}, now interior: {values}': '{name}, ora interna: {values}',
  '{name}, now exterior: {values}': '{name}, ora esterna: {values}',
  '{field} {after} (was {before})': '{field} {after} (prima: {before})',
  'This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.':
    'Questa divisione copia le risposte personalizzate e i record nelle parti risultanti. Conferma che la copia sia appropriata.',
  '{value}, interior default': '{value}, valore interno predefinito',
  '{value}, exterior default': '{value}, valore esterno predefinito',
  '{value}, new default': '{value}, nuovo valore predefinito',
  'New defaults, as shown': 'Nuovi valori predefiniti, come mostrato',
  '{value}, as before': '{value}, come prima',
  'Previous values': 'Valori precedenti',
  '{choice} and copy answers': '{choice} e copia le risposte',
  '{choice}, and copy answers': '{choice}, e copia le risposte',
  'Copy answers': 'Copia le risposte',
  'Cancel operation': 'Annulla l’operazione',

  // Bands with values of their own.
  'Bands with values of their own': 'Fasce con valori propri',
  "{wall}'s {band}": '{band} di {wall}',
  'underside {value}': 'intradosso {value}',
  'depth {value}': 'altezza {value}',
  'width {value}': 'larghezza {value}',
  '{band} has values of its own ({values}). Remove it?':
    '{band} ha valori propri ({values}). Rimuovere comunque?',
  'These bands have values of their own: {list}. Remove them?':
    'Queste fasce hanno valori propri: {list}. Rimuovere comunque?',
  'Remove it': 'Rimuovi',
  'Remove them': 'Rimuovi',
  "Keep this wall's band": 'Mantieni la fascia di questa parete',
  "Keep those walls' bands": 'Mantieni le fasce di quelle pareti',

  // Openings in the way.
  'Openings in the way': 'Aperture in conflitto',
  'This edit runs {bands} into 1 opening: {openings}.':
    'Questa modifica porta {bands} dentro 1 apertura: {openings}.',
  'This edit runs {bands} into {count} openings: {openings}.':
    'Questa modifica porta {bands} dentro {count} aperture: {openings}.',
  '{count} more': 'altre {count}',
  '{names} would keep no height: fitting leaves it as it is.':
    '{names} non avrebbe più altezza: l’adattamento la lascia com’è.',
  '{names} would keep no height: fitting leaves them as they are.':
    '{names} non avrebbero più altezza: l’adattamento le lascia come sono.',
  'Fit the openings': 'Adatta le aperture',
  "Keep them, I'll fix them": 'Mantienile, le correggerò io',
  'Cut the band': 'Taglia la fascia',

  // The door cut.
  'Openings no longer in the plan': 'Aperture che non fanno più parte della pianta',
  'After this edit, {wall} is no longer part of the plan, and {name} with it.':
    'Dopo questa modifica, {wall} non fa più parte della pianta, e nemmeno {name}.',
  'After this edit, {wall} ends before {name}, so {name} is no longer part of the plan.':
    'Dopo questa modifica, {wall} finisce prima di {name}, quindi {name} non fa più parte della pianta.',
  'After this edit, {name} no longer fits on {wall}, so {name} is no longer part of the plan.':
    'Dopo questa modifica, {name} non sta più su {wall}, quindi {name} non fa più parte della pianta.',
  'After this edit, {clauses}, so {names} are no longer part of the plan.':
    'Dopo questa modifica, {clauses}, quindi {names} non fanno più parte della pianta.',
  '{wall} ends before {names}': '{wall} finisce prima di {names}',
  '{name} no longer fits on {wall}': '{name} non sta più su {wall}',
  '{names} no longer fit on {wall}': '{names} non stanno più su {wall}',
  '{name} removed': '{name} rimossa',
  '{names} removed': '{names} rimosse',
});
