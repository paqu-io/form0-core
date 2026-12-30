/** The plan questions' sentences in French (G33), keyed by their English (`question-texts.js`). */
export const QUESTION_TEXTS_FR = Object.freeze({
  // Shared by every question.
  'Keep the previous layout': 'Garder la disposition précédente',
  Cancel: 'Annuler',
  empty: 'vide',
  '{label}: {value}': '{label} : {value}',
  'Beam {label}': 'Poutre {label}',
  'A beam': 'Une poutre',
  'A door': 'Une porte',
  'A window': 'Une fenêtre',
  'A wall': 'Un mur',
  'This wall': 'Ce mur',
  'Wall {label}': 'Le mur {label}',
  'Room {number}': 'Pièce {number}',
  '{name} (room {number})': '{name} (pièce {number})',
  'a room': 'une pièce',
  'the floor': 'le niveau',
  'the outside': 'l’extérieur',
  'another source': 'une autre source',
  'portion {number}': 'partie {number}',
  "{field} on {room}'s side": '{field} côté {room}',
  '{field} on the outside': '{field} côté extérieur',
  '{name} no longer in the plan': '{name} ne fait plus partie du plan',
  '{name} is no longer part of the plan': '{name} ne fait plus partie du plan',

  // Walls removed by an edit.
  '1 record in {field}': '1 enregistrement dans {field}',
  '{count} records in {field}': '{count} enregistrements dans {field}',
  '{name} removed, with its answers': '{name} supprimé, avec ses réponses',
  '{name} removed, with its record': '{name} supprimé, avec son enregistrement',
  '{name} removed, with its {count} records': '{name} supprimé, avec ses {count} enregistrements',
  '{name} removed, with its {value}': '{name} supprimé, avec sa valeur {value}',
  '{names} removed, with their answers': '{names} supprimés, avec leurs réponses',
  'After this edit, {name} is no longer part of the plan. Its own answers go with it: {answers}.':
    'Après cette modification, {name} ne fait plus partie du plan. Ses réponses sont supprimées avec le mur : {answers}.',
  '{name} inside {covering}': '{name} dans {covering}',
  'other walls': 'd’autres murs',
  'After this edit, {name} lies inside {covering} and is no longer a wall of its own. Its own answers go with it: {answers}.':
    'Après cette modification, {name} se trouve dans {covering} et n’est plus un mur à part entière. Ses réponses sont supprimées avec le mur : {answers}.',
  'Walls no longer in the plan': 'Murs qui ne font plus partie du plan',
  'Walls inside other walls': 'Murs dans d’autres murs',
  'Walls removed by this edit': 'Murs supprimés par cette modification',
  'After this edit, these walls are no longer part of the plan. Their own answers go with them: {list}.':
    'Après cette modification, ces murs ne font plus partie du plan. Leurs réponses sont supprimées avec eux : {list}.',
  'After this edit, these walls lie inside other walls and are no longer walls of their own. Their own answers go with them: {list}.':
    'Après cette modification, ces murs se trouvent dans d’autres murs et ne sont plus des murs à part entière. Leurs réponses sont supprimées avec eux : {list}.',
  'After this edit, {fates}. Their own answers go with them: {list}.':
    'Après cette modification, {fates}. Leurs réponses sont supprimées avec eux : {list}.',
  '{name} lies inside {covering}': '{name} se trouve dans {covering}',

  // Choose one value: a shared wall, or a rejoin.
  'Shared wall: choose one value': 'Mur partagé : choisir une valeur',
  'Rejoin: choose one value': 'Réunir : choisir une valeur',
  'Shared wall: choose whose values apply': 'Mur partagé : choisir les valeurs à appliquer',
  'Rejoin: choose which values to keep': 'Réunir : choisir les valeurs à garder',
  '{subject} is shared by {rooms}, which give different values for {field}. Choose the one that applies to this wall; you can still change it on the wall later.':
    '{subject} est partagé par {rooms}, qui donnent des valeurs différentes pour {field}. Choisissez celle qui s’applique à ce mur ; vous pourrez toujours la modifier sur le mur plus tard.',
  '{names} have different values for {field}. Choose the one the rejoined wall keeps; you can still change it on the wall later.':
    '{names} ont des valeurs différentes pour {field}. Choisissez celle que garde le mur réuni ; vous pourrez toujours la modifier sur le mur plus tard.',
  '{subject} is shared by {rooms}, which give different values: {differences}. Choose whose values apply to this wall; you can still change each one on the wall later.':
    '{subject} est partagé par {rooms}, qui donnent des valeurs différentes : {differences}. Choisissez les valeurs qui s’appliquent à ce mur ; vous pourrez toujours modifier chacune d’elles sur le mur plus tard.',
  '{names} have different values: {differences}. Choose which values the rejoined wall keeps; you can still change each one on the wall later.':
    '{names} ont des valeurs différentes : {differences}. Choisissez les valeurs que garde le mur réuni ; vous pourrez toujours modifier chacune d’elles sur le mur plus tard.',
  "{name}'s values": 'Valeurs de {name}',
  'Cancel edit': 'Annuler la modification',
  'Cancel rejoin': 'Ne pas réunir',

  // Review wall changes.
  'Review wall changes': 'Vérifier les changements des murs',
  '{label} (part of {from})': '{label} (partie de {from})',
  '{name} is now an interior wall: its {field} is shown at the interior default, {after}. It was {before}.':
    '{name} est maintenant un mur intérieur : {field} prend la valeur par défaut des murs intérieurs, {after}. Avant : {before}.',
  '{name} is now an exterior wall: its {field} is shown at the exterior default, {after}. It was {before}.':
    '{name} est maintenant un mur extérieur : {field} prend la valeur par défaut des murs extérieurs, {after}. Avant : {before}.',
  "{name}'s {field} is shown at the new default, {after}. It was {before}.":
    'Sur {name}, {field} prend la nouvelle valeur par défaut, {after}. Avant : {before}.',
  'The {field} of {name} is shown at the new default, {after}. It was {before}.':
    'Sur {name}, {field} prend la nouvelle valeur par défaut, {after}. Avant : {before}.',
  'These values are shown at their new defaults: {walls}.':
    'Nouvelles valeurs par défaut affichées : {walls}.',
  '{name}, now interior: {values}': '{name}, désormais intérieur : {values}',
  '{name}, now exterior: {values}': '{name}, désormais extérieur : {values}',
  '{field} {after} (was {before})': '{field} {after} (avant : {before})',
  'This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.':
    'Cette division copie les réponses personnalisées et les enregistrements sur les parties obtenues. Confirmez que la copie est appropriée.',
  '{value}, interior default': '{value}, valeur intérieure par défaut',
  '{value}, exterior default': '{value}, valeur extérieure par défaut',
  '{value}, new default': '{value}, nouvelle valeur par défaut',
  'New defaults, as shown': 'Nouvelles valeurs par défaut, comme affiché',
  '{value}, as before': '{value}, comme avant',
  'Previous values': 'Valeurs précédentes',
  '{choice} and copy answers': '{choice} et copier les réponses',
  '{choice}, and copy answers': '{choice}, et copier les réponses',
  'Copy answers': 'Copier les réponses',
  'Cancel operation': 'Annuler l’opération',

  // Bands with values of their own.
  'Bands with values of their own': 'Bandeaux avec leurs propres valeurs',
  "{wall}'s {band}": '{band} de {wall}',
  'underside {value}': 'sous-face {value}',
  'depth {value}': 'hauteur {value}',
  'width {value}': 'largeur {value}',
  '{band} has values of its own ({values}). Remove it?':
    '{band} a ses propres valeurs ({values}). Le supprimer quand même ?',
  'These bands have values of their own: {list}. Remove them?':
    'Ces bandeaux ont leurs propres valeurs : {list}. Les supprimer quand même ?',
  'Remove it': 'Le supprimer',
  'Remove them': 'Les supprimer',
  "Keep this wall's band": 'Garder le bandeau de ce mur',
  "Keep those walls' bands": 'Garder les bandeaux de ces murs',

  // Openings in the way.
  'Openings in the way': 'Ouvertures en conflit',
  'This edit runs {bands} into 1 opening: {openings}.':
    'Cette modification fait passer {bands} dans 1 ouverture : {openings}.',
  'This edit runs {bands} into {count} openings: {openings}.':
    'Cette modification fait passer {bands} dans {count} ouvertures : {openings}.',
  '{count} more': '{count} autres',
  '{names} would keep no height: fitting leaves it as it is.':
    '{names} n’aurait plus de hauteur : l’ajustement la laisse telle quelle.',
  '{names} would keep no height: fitting leaves them as they are.':
    '{names} n’auraient plus de hauteur : l’ajustement les laisse telles quelles.',
  'Fit the openings': 'Ajuster les ouvertures',
  "Keep them, I'll fix them": 'Les garder, je les corrigerai',
  'Cut the band': 'Couper le bandeau',

  // The door cut.
  'Openings no longer in the plan': 'Ouvertures qui ne font plus partie du plan',
  'After this edit, {wall} is no longer part of the plan, and {name} with it.':
    'Après cette modification, {wall} ne fait plus partie du plan, et {name} non plus.',
  'After this edit, {wall} ends before {name}, so {name} is no longer part of the plan.':
    'Après cette modification, {wall} se termine avant {name}, donc {name} ne fait plus partie du plan.',
  'After this edit, {name} no longer fits on {wall}, so {name} is no longer part of the plan.':
    'Après cette modification, {name} ne tient plus sur {wall}, donc {name} ne fait plus partie du plan.',
  'After this edit, {clauses}, so {names} are no longer part of the plan.':
    'Après cette modification, {clauses}, donc {names} ne font plus partie du plan.',
  '{wall} ends before {names}': '{wall} se termine avant {names}',
  '{name} no longer fits on {wall}': '{name} ne tient plus sur {wall}',
  '{names} no longer fit on {wall}': '{names} ne tiennent plus sur {wall}',
  '{name} removed': '{name} supprimée',
  '{names} removed': '{names} supprimées',
});
