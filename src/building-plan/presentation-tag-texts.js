/**
 * A plan field's tag, source and Shared wall note (G35, 2026-12-15), merged into the plan's
 * translations by `presentation.js`. Keys are the English words (`field-tag.js`). The sources
 * take the "the floor's value" form, short enough for the chip inside a field.
 */
export const TAG_TEXTS = Object.freeze({
  fr: {
    'Room side': 'Côté pièce',
    'Exterior side': 'Côté extérieur',
    'This side': 'Ce côté',
    'Other side': 'Autre côté',
    'Whole wall': 'Mur entier',
    'Shared wall': 'Mur partagé',
    'Floor default': 'Valeur du niveau',
    'Room default': 'Valeur de la pièce',
    'Wall default': 'Valeur du mur',
    'Form default': 'Valeur du formulaire',
    'Inherited: {source}': 'Hérité : {source}',
    Reset: 'Réinitialiser',
    'Reset to inheritance': 'Revenir à la valeur héritée',
    'Shared with {rooms}': 'Partagé avec {rooms}',
    'This wall stands between both rooms, so a value set here applies to {rooms} too.':
      'Ce mur sépare les deux pièces : une valeur saisie ici s’applique aussi à {rooms}.',
    'This wall stands between these rooms, so a value set here applies to {rooms} too.':
      'Ce mur sépare ces pièces : une valeur saisie ici s’applique aussi à {rooms}.',
    '{first} and {last}': '{first} et {last}',
  },
  it: {
    'Room side': 'Lato locale',
    'Exterior side': 'Lato esterno',
    'This side': 'Questo lato',
    'Other side': 'Altro lato',
    'Whole wall': 'Parete intera',
    'Shared wall': 'Parete condivisa',
    'Floor default': 'Valore del piano',
    'Room default': 'Valore del locale',
    'Wall default': 'Valore della parete',
    'Form default': 'Valore del modulo',
    'Inherited: {source}': 'Ereditato: {source}',
    Reset: 'Ripristina',
    'Reset to inheritance': 'Torna al valore ereditato',
    'Shared with {rooms}': 'Condivisa con {rooms}',
    'This wall stands between both rooms, so a value set here applies to {rooms} too.':
      'Questa parete separa i due locali, quindi un valore inserito qui vale anche per {rooms}.',
    'This wall stands between these rooms, so a value set here applies to {rooms} too.':
      'Questa parete separa questi locali, quindi un valore inserito qui vale anche per {rooms}.',
    '{first} and {last}': '{first} e {last}',
  },
  es: {
    'Room side': 'Lado de la habitación',
    'Exterior side': 'Lado exterior',
    'This side': 'Este lado',
    'Other side': 'Otro lado',
    'Whole wall': 'Muro entero',
    'Shared wall': 'Muro compartido',
    'Floor default': 'Valor de la planta',
    'Room default': 'Valor de la habitación',
    'Wall default': 'Valor del muro',
    'Form default': 'Valor del formulario',
    'Inherited: {source}': 'Heredado: {source}',
    Reset: 'Restablecer',
    'Reset to inheritance': 'Volver al valor heredado',
    'Shared with {rooms}': 'Compartido con {rooms}',
    'This wall stands between both rooms, so a value set here applies to {rooms} too.':
      'Este muro separa las dos habitaciones, así que un valor indicado aquí también se aplica a {rooms}.',
    'This wall stands between these rooms, so a value set here applies to {rooms} too.':
      'Este muro separa estas habitaciones, así que un valor indicado aquí también se aplica a {rooms}.',
    '{first} and {last}': '{first} y {last}',
  },
});
