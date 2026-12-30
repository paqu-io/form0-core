import { BUILDING_PLAN_MEASURES } from '../schema/building-plan-measures.js';
import { createFieldTagPresentation } from './field-tag.js';
import { buildingPlanDisplayUnit, convertBuildingPlanValue } from './display-units.js';
import { planText } from './canvas/plan-text.js';
import { feetExample, measureText, readMeasure, readsInFeet } from './field-text.js';
import { BAND_TEXTS } from './presentation-band-texts.js';
import { TAG_TEXTS } from './presentation-tag-texts.js';
import { QUESTION_TEXTS } from './question-texts.js';
import { REFUSAL_TEXTS } from './refusal-texts.js';
import {
  buildingPlanLengthStep,
  formatBuildingPlanLength,
  parseBuildingPlanLength,
} from './length-text.js';

/** Presentation only: canonical schemas, answer labels and metre values are never mutated. */
const TRANSLATIONS = {
  fr: {
    Name: 'Nom',
    Floors: 'Niveaux',
    Rooms: 'Pièces',
    Walls: 'Murs',
    'Physical walls': 'Murs physiques',
    'Wall sides': 'Faces de mur',
    Columns: 'Poteaux',
    Beams: 'Poutres',
    Objects: 'Objets',
    Doors: 'Portes',
    Windows: 'Fenêtres',
    'System fields': 'Champs système',
    'Story elevation': 'Altitude du niveau',
    'Structural clear height': 'Hauteur libre sous structure',
    'Upper floor number': 'Numéro de l’étage',
    'Basement floor number': 'Numéro du sous-sol',
    'Interior predominant wall thickness': 'Épaisseur prédominante des murs intérieurs',
    'Exterior predominant wall thickness': 'Épaisseur prédominante des murs extérieurs',
    'Interior plaster thickness': 'Épaisseur de l’enduit intérieur',
    'Exterior plaster thickness': 'Épaisseur de l’enduit extérieur',
    'Default status of interior plaster': 'État par défaut de l’enduit intérieur',
    'Default status of exterior plaster': 'État par défaut de l’enduit extérieur',
    Plaster: 'Enduit',
    'Plaster thickness': 'Épaisseur de l’enduit',
    Plastered: 'Enduit présent',
    'Not plastered': 'Sans enduit',
    'All the interior walls are plastered': 'Toutes les faces intérieures sont enduites',
    'No interior wall is plastered': 'Aucune face intérieure n’est enduite',
    'All the exterior walls are plastered': 'Toutes les faces extérieures sont enduites',
    'No exterior wall is plastered': 'Aucune face extérieure n’est enduite',
    'Land survey': 'Terrain',
    'Basement floor': 'Sous-sol',
    'Ground floor': 'Rez-de-chaussée',
    'Upper floor': 'Étage',
    Roof: 'Toiture',
    Mezzanine: 'Mezzanine',
    Other: 'Autre',
    Bedroom: 'Chambre',
    Kitchen: 'Cuisine',
    'Living Room': 'Séjour',
    Height: 'Hauteur',
    Thickness: 'Épaisseur',
    Length: 'Longueur',
    Area: 'Surface',
    Perimeter: 'Périmètre',
    Width: 'Largeur',
    Depth: 'Profondeur',
    'Measured across the beam, in the direction of the wall thickness.':
      'Mesurée en travers de la poutre, dans le sens de l’épaisseur du mur.',
    'Vertical dimension of the beam.': 'Dimension verticale de la poutre.',
    'Wall label': 'Repère du mur',
    Label: 'Repère',
    'Distance from wall start': 'Distance depuis le début du mur',
    'Sill height': 'Hauteur d’allège',
    // Door swing (2026-12-17).
    'Hinge side': 'Côté des charnières',
    Left: 'Gauche',
    Right: 'Droite',
    Opens: 'S’ouvre',
    'Into this room': 'Vers cette pièce',
    'Away from this room': 'Hors de cette pièce',
    // Windows (2026-12-17).
    Type: 'Type',
    'Single casement': 'Un vantail',
    'Double casement': 'Deux vantaux',
    'Seen from this room, facing the wall.': 'Vu depuis cette pièce, face au mur.',
    'Underside from floor': 'Sous-face depuis le sol',
    'Measured from the finished floor to the underside of the beam.':
      'Mesurée du sol fini à la sous-face de la poutre.',
    "From the wall's left end, seen from this room.":
      'Depuis l’extrémité gauche du mur, vue depuis cette pièce.',
    'Along the wall.': 'Le long du mur.',
    'Beams carried by this wall.': 'Poutres portées par ce mur.',
    'Split distance': 'Distance de division',
    "Measured from the finished floor of the building's ground floor. Ground floor is 0; levels above are positive and levels below are negative.":
      'Mesurée depuis le sol fini du rez-de-chaussée du bâtiment. Le rez-de-chaussée est à 0 ; les niveaux supérieurs sont positifs et les niveaux inférieurs négatifs.',
    'Measured from the finished floor to the underside of the floor or roof structure above. Ignore any suspended or false ceiling.':
      'Mesurée du sol fini à la sous-face de la structure du plancher ou de la toiture au-dessus. Ne pas tenir compte des faux plafonds.',
    'Room purpose or designation.': 'Usage ou désignation de la pièce.',
    'Identifier displayed on the canvas pin.': 'Identifiant affiché sur le repère du plan.',
    'Identifier linking to the canvas segment.': 'Identifiant du segment sur le plan.',
    'Automatically calculated from endpoints.': 'Calculée automatiquement à partir des extrémités.',
    'Inside the walls; columns not subtracted.': 'À l’intérieur des murs ; poteaux non déduits.',
    'Along the inside of the walls.': 'Le long de la face intérieure des murs.',
    "Along this room's side.": 'Du côté de cette pièce.',
    'Label shown on the canvas when selecting a wall.':
      'Repère affiché sur le plan à la sélection du mur.',
  },
  it: {
    Name: 'Nome',
    Floors: 'Piani',
    Rooms: 'Locali',
    Walls: 'Pareti',
    'Physical walls': 'Pareti fisiche',
    'Wall sides': 'Facce della parete',
    Columns: 'Pilastri',
    Beams: 'Travi',
    Objects: 'Oggetti',
    Doors: 'Porte',
    Windows: 'Finestre',
    'System fields': 'Campi di sistema',
    'Story elevation': 'Quota del piano',
    'Structural clear height': 'Altezza libera strutturale',
    'Upper floor number': 'Numero del piano superiore',
    'Basement floor number': 'Numero del piano interrato',
    'Interior predominant wall thickness': 'Spessore prevalente delle pareti interne',
    'Exterior predominant wall thickness': 'Spessore prevalente delle pareti esterne',
    'Interior plaster thickness': 'Spessore dell’intonaco interno',
    'Exterior plaster thickness': 'Spessore dell’intonaco esterno',
    'Default status of interior plaster': 'Stato predefinito dell’intonaco interno',
    'Default status of exterior plaster': 'Stato predefinito dell’intonaco esterno',
    Plaster: 'Intonaco',
    'Plaster thickness': 'Spessore dell’intonaco',
    Plastered: 'Intonacato',
    'Not plastered': 'Non intonacato',
    'All the interior walls are plastered': 'Tutte le facce interne sono intonacate',
    'No interior wall is plastered': 'Nessuna faccia interna è intonacata',
    'All the exterior walls are plastered': 'Tutte le facce esterne sono intonacate',
    'No exterior wall is plastered': 'Nessuna faccia esterna è intonacata',
    'Land survey': 'Rilievo del terreno',
    'Basement floor': 'Piano interrato',
    'Ground floor': 'Piano terra',
    'Upper floor': 'Piano superiore',
    Roof: 'Copertura',
    Mezzanine: 'Soppalco',
    Other: 'Altro',
    Bedroom: 'Camera da letto',
    Kitchen: 'Cucina',
    'Living Room': 'Soggiorno',
    Height: 'Altezza',
    Thickness: 'Spessore',
    Length: 'Lunghezza',
    Area: 'Superficie',
    Perimeter: 'Perimetro',
    Width: 'Larghezza',
    Depth: 'Profondità',
    'Measured across the beam, in the direction of the wall thickness.':
      'Misurata trasversalmente alla trave, nella direzione dello spessore del muro.',
    'Vertical dimension of the beam.': 'Dimensione verticale della trave.',
    'Wall label': 'Etichetta parete',
    Label: 'Etichetta',
    'Distance from wall start': 'Distanza dall’inizio della parete',
    'Sill height': 'Altezza davanzale',
    // Door swing (2026-12-17).
    'Hinge side': 'Lato cerniere',
    Left: 'Sinistra',
    Right: 'Destra',
    Opens: 'Si apre',
    'Into this room': 'Verso questo locale',
    'Away from this room': 'Fuori da questo locale',
    // Windows (2026-12-17).
    Type: 'Tipo',
    'Single casement': 'Un’anta',
    'Double casement': 'Due ante',
    'Seen from this room, facing the wall.': 'Visto da questo locale, di fronte alla parete.',
    'Underside from floor': 'Intradosso dal pavimento',
    'Measured from the finished floor to the underside of the beam.':
      'Misurata dal pavimento finito all’intradosso della trave.',
    "From the wall's left end, seen from this room.":
      'Dall’estremità sinistra della parete, vista da questo locale.',
    'Along the wall.': 'Lungo la parete.',
    'Beams carried by this wall.': 'Travi portate da questa parete.',
    'Split distance': 'Distanza di divisione',
    "Measured from the finished floor of the building's ground floor. Ground floor is 0; levels above are positive and levels below are negative.":
      'Misurata dal pavimento finito del piano terra dell’edificio. Il piano terra è a 0; i livelli superiori sono positivi e quelli inferiori negativi.',
    'Measured from the finished floor to the underside of the floor or roof structure above. Ignore any suspended or false ceiling.':
      'Misurata dal pavimento finito all’intradosso della struttura del solaio o della copertura sovrastante. Non considerare eventuali controsoffitti.',
    'Room purpose or designation.': 'Destinazione o denominazione del locale.',
    'Identifier displayed on the canvas pin.':
      'Identificativo mostrato sul segnaposto della pianta.',
    'Identifier linking to the canvas segment.': 'Identificativo del segmento sulla pianta.',
    'Automatically calculated from endpoints.': 'Calcolata automaticamente dagli estremi.',
    'Inside the walls; columns not subtracted.':
      'All’interno delle pareti; pilastri non sottratti.',
    'Along the inside of the walls.': 'Lungo il lato interno delle pareti.',
    "Along this room's side.": 'Dal lato di questo locale.',
    'Label shown on the canvas when selecting a wall.':
      'Etichetta mostrata sulla pianta selezionando una parete.',
  },
  es: {
    Name: 'Nombre',
    Floors: 'Plantas',
    Rooms: 'Habitaciones',
    Walls: 'Muros',
    'Physical walls': 'Muros físicos',
    'Wall sides': 'Caras del muro',
    Columns: 'Pilares',
    Beams: 'Vigas',
    Objects: 'Objetos',
    Doors: 'Puertas',
    Windows: 'Ventanas',
    'System fields': 'Campos del sistema',
    'Story elevation': 'Cota de la planta',
    'Structural clear height': 'Altura libre estructural',
    'Upper floor number': 'Número de planta superior',
    'Basement floor number': 'Número de sótano',
    'Interior predominant wall thickness': 'Espesor predominante de muros interiores',
    'Exterior predominant wall thickness': 'Espesor predominante de muros exteriores',
    'Interior plaster thickness': 'Espesor del enlucido interior',
    'Exterior plaster thickness': 'Espesor del revestimiento exterior',
    'Default status of interior plaster': 'Estado predeterminado del enlucido interior',
    'Default status of exterior plaster': 'Estado predeterminado del revestimiento exterior',
    Plaster: 'Enlucido',
    'Plaster thickness': 'Espesor del enlucido',
    Plastered: 'Con enlucido',
    'Not plastered': 'Sin enlucido',
    'All the interior walls are plastered': 'Todas las caras interiores están enlucidas',
    'No interior wall is plastered': 'Ninguna cara interior está enlucida',
    'All the exterior walls are plastered': 'Todas las caras exteriores están revestidas',
    'No exterior wall is plastered': 'Ninguna cara exterior está revestida',
    'Land survey': 'Levantamiento del terreno',
    'Basement floor': 'Sótano',
    'Ground floor': 'Planta baja',
    'Upper floor': 'Planta superior',
    Roof: 'Cubierta',
    Mezzanine: 'Entreplanta',
    Other: 'Otro',
    Bedroom: 'Dormitorio',
    Kitchen: 'Cocina',
    'Living Room': 'Sala de estar',
    Height: 'Altura',
    Thickness: 'Espesor',
    Length: 'Longitud',
    Area: 'Superficie',
    Perimeter: 'Perímetro',
    Width: 'Anchura',
    Depth: 'Profundidad',
    'Measured across the beam, in the direction of the wall thickness.':
      'Medida transversalmente a la viga, en la dirección del espesor del muro.',
    'Vertical dimension of the beam.': 'Dimensión vertical de la viga.',
    'Wall label': 'Etiqueta del muro',
    Label: 'Etiqueta',
    'Distance from wall start': 'Distancia desde el inicio del muro',
    'Sill height': 'Altura del antepecho',
    // Door swing (2026-12-17).
    'Hinge side': 'Lado de las bisagras',
    Left: 'Izquierda',
    Right: 'Derecha',
    Opens: 'Abre',
    'Into this room': 'Hacia esta habitación',
    'Away from this room': 'Fuera de esta habitación',
    // Windows (2026-12-17).
    Type: 'Tipo',
    'Single casement': 'Una hoja',
    'Double casement': 'Dos hojas',
    'Seen from this room, facing the wall.': 'Visto desde esta habitación, frente al muro.',
    'Underside from floor': 'Cara inferior desde el suelo',
    'Measured from the finished floor to the underside of the beam.':
      'Medida desde el suelo terminado hasta la cara inferior de la viga.',
    "From the wall's left end, seen from this room.":
      'Desde el extremo izquierdo del muro, visto desde esta habitación.',
    'Along the wall.': 'A lo largo del muro.',
    'Beams carried by this wall.': 'Vigas soportadas por este muro.',
    'Split distance': 'Distancia de división',
    "Measured from the finished floor of the building's ground floor. Ground floor is 0; levels above are positive and levels below are negative.":
      'Medida desde el suelo terminado de la planta baja del edificio. La planta baja está a 0; los niveles superiores son positivos y los inferiores negativos.',
    'Measured from the finished floor to the underside of the floor or roof structure above. Ignore any suspended or false ceiling.':
      'Medida desde el suelo terminado hasta la cara inferior de la estructura del forjado o cubierta superior. No tener en cuenta los falsos techos.',
    'Room purpose or designation.': 'Uso o denominación de la habitación.',
    'Identifier displayed on the canvas pin.': 'Identificador mostrado en el marcador del plano.',
    'Identifier linking to the canvas segment.': 'Identificador del segmento en el plano.',
    'Automatically calculated from endpoints.':
      'Calculada automáticamente a partir de los extremos.',
    'Inside the walls; columns not subtracted.': 'Dentro de los muros; pilares no descontados.',
    'Along the inside of the walls.': 'A lo largo de la cara interior de los muros.',
    "Along this room's side.": 'Por el lado de esta habitación.',
    'Label shown on the canvas when selecting a wall.':
      'Etiqueta mostrada en el plano al seleccionar un muro.',
  },
};

export function normalizeBuildingPlanLocale(locale = 'en') {
  const language = String(locale).toLowerCase().split(/[-_]/)[0];
  return ['en', 'fr', 'it', 'es'].includes(language) ? language : 'en';
}

/**
 * The plan's words in a language: field labels, band and tag texts, the questions' sentences
 * (G33) and the refusals', each keyed by its English; English, or a text none of them knows, as
 * it is.
 * @param {string} [locale]
 * @returns {(text: string) => string}
 */
export function buildingPlanTranslator(locale = 'en') {
  const language = normalizeBuildingPlanLocale(locale);
  return (text) =>
    TRANSLATIONS[language]?.[text] ||
    BAND_TEXTS[language]?.[text] ||
    TAG_TEXTS[language]?.[text] ||
    QUESTION_TEXTS[language]?.[text] ||
    REFUSAL_TEXTS[language]?.[text] ||
    text;
}

export function createBuildingPlanPresentation({
  metadata = [],
  measurementSystem = 'si',
  locale = 'en',
} = {}) {
  if (!['si', 'imperial'].includes(measurementSystem))
    throw new TypeError('measurement_system must be si or imperial');
  const language = normalizeBuildingPlanLocale(locale);
  const entries = new Map();
  for (const meta of metadata) {
    for (const node of meta.repeatables || []) {
      entries.set(node.preferredKey, { field: { label: node.fieldLabel || node.nodeKey }, node });
      for (const entry of node.fields || [])
        if (entry.binding?.system) entries.set(entry.dataName, entry);
    }
    // A wall face's copy of a system field (an opening's, in `face_doors` and `face_windows`)
    // presents as the field it copies: the same unit, label and conversion.
    for (const node of meta.repeatables || [])
      for (const entry of node.fields || [])
        if (
          entry.binding?.role === 'projection' &&
          entries.get(entry.binding.sourceDataName)?.binding?.system
        )
          entries.set(entry.dataName, entry);
  }
  const t = buildingPlanTranslator(language);
  const managed = (field) => entries.get(field.data_name) || entries.get(field.key);
  const unitFor = (kind = 'length') => buildingPlanDisplayUnit(measurementSystem, kind).unit;
  const factorFor = (kind) => buildingPlanDisplayUnit(measurementSystem, kind).factor;
  const kindFor = (field) => {
    const entry = managed(field);
    if (!entry || field.type !== 'NumericField') return null;
    return BUILDING_PLAN_MEASURES[entry.originalDataName] || null;
  };
  const convert = convertBuildingPlanValue;
  // Stored values keep their precision; a field only writes what is typed (`fromDisplay`).
  const toDisplay = (field, value) => {
    const kind = kindFor(field);
    if (!kind) return value;
    const shown = convert(value, factorFor(kind));
    return typeof shown === 'number' && Number.isFinite(shown)
      ? Number(shown.toFixed(buildingPlanDisplayUnit(measurementSystem, kind).decimals))
      : shown;
  };
  const fromDisplay = (field, value) => {
    const entry = managed(field);
    if (!entry) return value;
    if (kindFor(field)) return convert(value, 1 / factorFor(kindFor(field)));
    if (value && ['SingleChoiceField', 'MultiChoiceField'].includes(field.type)) {
      const key = field.type === 'SingleChoiceField' ? 'choice' : 'choices';
      return {
        ...value,
        [key]: (value[key] || []).map((selected) => {
          const canonical = entry.field.choices?.find((choice) => choice.value === selected.value);
          return canonical ? { ...selected, label: canonical.label } : selected;
        }),
      };
    }
    return value;
  };
  const present = (field) => {
    const entry = managed(field);
    const systemSection = field.type === 'Section' && /^~bp_.*_system_/.test(field.key || '');
    if (!entry && !systemSection) return field;
    const kind = kindFor(field);
    const label = field.label?.replace(/\s*[[(](?:m|mm|m²)[\])]$/, '') || '';
    return {
      ...field,
      label: kind ? `${t(label)} [${unitFor(kind)}]` : t(field.label),
      description: t(field.description),
      ...(field.choices
        ? { choices: field.choices.map((choice) => ({ ...choice, label: t(choice.label) })) }
        : {}),
    };
  };
  return {
    locale: language,
    measurementSystem,
    field: present,
    // A plain number in the field's unit, as an application's own field component is given it.
    toDisplay,
    fromDisplay,
    // The plan's own number fields (2026-12-30, `field-text.js`): what one measures, null for any
    // other field; its text at rest and what a text stands for, in metres; whether that text is
    // feet and inches, which no number box takes, and what to say of one that can't be read.
    measureOf: kindFor,
    readsFeet: (field) => readsInFeet(kindFor(field), measurementSystem),
    fieldText: (field, value) => measureText(value, kindFor(field), measurementSystem),
    readField: (field, text) => readMeasure(text, kindFor(field), measurementSystem),
    unreadField: (field) =>
      planText('plan.status.lengthInvalid', { example: feetExample(kindFor(field)) }),
    unitFor,
    toDisplayLength: (value) => convert(value, factorFor('length')),
    fromDisplayLength: (value) => convert(value, 1 / factorFor('length')),
    // A length typed on the canvas, to metres (step 4, T11).
    parseLength: (text) => parseBuildingPlanLength(text, { measurementSystem, locale }),
    // A length as the canvas shows it, and the step a drag lands on (4c).
    formatLength: (metres, options = {}) =>
      formatBuildingPlanLength(metres, { measurementSystem, locale, ...options }),
    lengthStep: buildingPlanLengthStep(measurementSystem),
    // A field's tag, source and Shared wall note (G35, `field-tag.js`).
    ...createFieldTagPresentation(t),
    t,
  };
}
