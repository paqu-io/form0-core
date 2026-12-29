// The refusals' sentences in Spanish (`refusal-texts.js`), grouped by the file that says
// them; parts ({opening}, {room}, a value) are worded by `refusal-words.js`.
export const REFUSAL_TEXTS_ES = Object.freeze({
  // The words parts fall back on.
  'This portion': 'Esta parte',
  'The next portion': 'La parte siguiente',
  unknown: 'desconocido',
  // beam-contents.js
  'Beam {name} would leave its room.': 'La viga {name} saldría de su habitación.',
  'Beam {name} would be too short.': 'La viga {name} sería demasiado corta.',
  // column-lengths.js
  'That column is not in this room.': 'Ese pilar no está en esta habitación.',
  "A turned column's lengths can't be typed.":
    'Las longitudes de un pilar girado no se pueden introducir.',
  'These two ends have no length between them.':
    'Estos dos extremos no tienen ninguna longitud entre ellos.',
  "The wall doesn't move: keep it and type the column's side.":
    'El muro no se mueve: mantenlo e introduce el lado del pilar.',
  'This side stands on a wall: keep it and type the other side.':
    'Este lado se apoya en un muro: mantenlo e introduce el otro lado.',
  'A column needs a width and a depth.': 'Un pilar necesita una anchura y una profundidad.',
  // column-resize.js
  'Give the column a width and a depth, and say which corner stays.':
    'Da al pilar una anchura y una profundidad, e indica qué esquina se queda fija.',
  "A turned column can't be resized by its corners.":
    'Un pilar girado no se puede redimensionar desde sus esquinas.',
  // corner-edits.js
  'This edit would move a pinned wall. Unpin it or choose another corner.':
    'Este cambio movería un muro fijado. Desfíjalo o elige otra esquina.',
  // derive/boundary-edits.js
  'The edited extent is outside its room edge.':
    'La parte modificada se sale del borde de su habitación.',
  // derive/boundary-rebuild.js
  'This edit would break the room outline. Try a smaller move.':
    'Este cambio rompería el contorno de la habitación. Prueba un movimiento más pequeño.',
  // derive/corner-commands.js
  'This corner would collapse a wall. Try a smaller move.':
    'Esta esquina haría desaparecer un muro. Prueba un movimiento más pequeño.',
  '{opening} crosses this wall edit. Move it or split a different portion.':
    '{opening} cruza este cambio del muro. Muévela o divide otra parte.',
  // derive/corner-stations.js
  'This corner would pass another corner of its wall. Try a smaller move.':
    'Esta esquina sobrepasaría otra esquina de su muro. Prueba un movimiento más pequeño.',
  // derive/cut-commands.js
  'This cut crosses {opening}. Choose an opening edge or another position.':
    'Esta división cruza {opening}. Elige un borde de la abertura u otra posición.',
  'Choose one straight wall portion to split.': 'Elige una sola parte recta de muro para dividir.',
  'Choose an interior position on this wall portion.':
    'Elige una posición interior en esta parte del muro.',
  'This position is already a portion boundary. Choose an interior position.':
    'Esta posición ya es un límite entre partes. Elige una posición interior.',
  // derive/cut-rejoin.js
  'Align the split portions on the same straight line before rejoining.':
    'Alinea las partes divididas en la misma recta antes de reunirlas.',
  "These portions no longer meet, so they can't be rejoined.":
    'Estas partes ya no se tocan, así que no se pueden reunir.',
  "Another wall ends between these portions, so they can't be rejoined.":
    'Entre estas partes termina otra pared, así que no se pueden reunir.',
  "These portions face different rooms, so they can't be rejoined.":
    'Estas partes dan a habitaciones distintas, así que no se pueden reunir.',
  '{first} and {second} have different thicknesses ({firstThickness} and {secondThickness}). Set the same thickness on both, then rejoin.':
    '{first} y {second} tienen espesores distintos ({firstThickness} y {secondThickness}). Pon el mismo espesor en ambas y luego reúnelas.',
  '{first} and {second} have different custom records. Make them the same on both, then rejoin.':
    '{first} y {second} tienen registros personalizados distintos. Hazlos iguales en ambas y luego reúnelas.',
  'These portions have different values of their own. Make them the same on both, then rejoin.':
    'Estas partes tienen valores propios distintos. Hazlos iguales en ambas y luego reúnelas.',
  // derive/face-contacts.js
  "This wall can't meet all its new neighbours at their shared wall thickness. Try a different distance.":
    'Este muro no puede encontrarse con todos sus nuevos vecinos al espesor de su muro compartido. Prueba otra distancia.',
  // derive/face-plans.js
  'Resize the host wall of an internal partition directly.':
    'Redimensiona directamente el muro que sostiene este tabique interior.',
  'Choose one straight wall to edit.': 'Elige un solo muro recto para modificar.',
  // derive/facing-wall-overlaps.js
  '{wall} would overlap {other} by {depth}. Choose a thinner wall or move the rooms apart.':
    '{wall} se solaparía con {other} en {depth}. Elige un muro más delgado o separa las habitaciones.',
  '{wall} would overlap {other} by {depth}. Move it at least {depth} further away, or close enough to share the wall.':
    '{wall} se solaparía con {other} en {depth}. Aléjalo al menos {depth}, o acércalo lo suficiente para compartir el muro.',
  // derive/partition-bend.js
  'Choose where the wall bends.': 'Elige dónde se dobla el muro.',
  'Move this portion back in line with the wall before bending it here.':
    'Vuelve a alinear esta parte con el muro antes de doblarla aquí.',
  'Keep some wall on both sides of the bend.': 'Deja algo de muro a ambos lados del doblez.',
  // derive/partition-commands.js
  'Draw at least two distinct wall points.': 'Dibuja al menos dos puntos de muro distintos.',
  "A room's boundary walls follow its outline. Reshape or remove the room instead.":
    'Los muros del contorno de una habitación siguen su forma. Cambia en su lugar la forma de la habitación, o elimínala.',
  // derive/partition-portions.js
  'Choose one straight portion of the free wall to move.':
    'Elige una sola parte recta del muro libre para mover.',
  'Keep this split portion parallel while moving it. Rejoin it to reshape the whole free wall.':
    'Mantén esta parte dividida paralela mientras la mueves. Reúnela para cambiar la forma de todo el muro libre.',
  'Move this split portion sideways, not along its length. Rejoin it to move or reshape the whole free wall.':
    'Mueve esta parte dividida de lado, no a lo largo. Reúnela para mover o cambiar la forma de todo el muro libre.',
  "This edit removes the free wall's return that holds {opening}.":
    'Este cambio elimina el retorno del muro libre que contiene {opening}.',
  'This return has values of its own. Reset them before straightening the free wall.':
    'Este retorno tiene valores propios. Restablécelos antes de enderezar el muro libre.',
  'Rejoin the splits on this return before moving the portions next to it.':
    'Reúne las divisiones de este retorno antes de mover las partes contiguas.',
  'Keep this return parallel while moving it.': 'Mantén este retorno paralelo mientras lo mueves.',
  'A portion next to this return runs nearly along it. Move that portion instead.':
    'Una parte contigua a este retorno va casi a lo largo de él. Mueve esa parte en su lugar.',
  'This would shorten a portion next to the return to nothing. Move the return less far.':
    'Esto reduciría a nada una parte contigua al retorno. Mueve el retorno menos lejos.',
  // derive/partition-thickness.js
  'Type a thickness above zero, or leave it empty.':
    'Introduce un espesor mayor que cero, o déjalo vacío.',
  // derive/room-resizes.js
  "This room isn't a rectangle: drag one of its walls instead.":
    'Esta habitación no es un rectángulo: arrastra en su lugar uno de sus muros.',
  // derive/room-scaling.js
  '{opening} no longer fits its wall. Move it first.':
    '{opening} ya no cabe en su muro. Muévela primero.',
  // derive/seating.js
  'This room cannot meet all of its neighbours at their shared wall thickness. Attach it to fewer rooms or adjust its size.':
    'Esta habitación no puede encontrarse con todos sus vecinos al espesor de su muro compartido. Únela a menos habitaciones o ajusta su tamaño.',
  // derive/self-facing-walls.js
  'The wall would leave a gap too narrow for a wall against another wall of {room}. Edit the portion next to it first.':
    'El muro dejaría un hueco demasiado estrecho para un muro contra otro muro de {room}. Modifica primero la parte contigua.',
  // derive/stretch-ends.js
  'This edit would collapse a wall. Try a smaller move.':
    'Este cambio haría desaparecer un muro. Prueba un movimiento más pequeño.',
  // derive/subject-divisions.js
  'The wall divides where the rooms meet, across {opening}. Move it or adjust the room.':
    'El muro se divide donde se encuentran las habitaciones, a través de {opening}. Muévela o ajusta la habitación.',
  'This edit removes the part of the wall that holds {opening}.':
    'Este cambio elimina la parte del muro que contiene {opening}.',
  '{wall} has answers or records of its own that this edit would remove. Reset or remove them in its entry first.':
    '{wall} tiene respuestas o registros propios que este cambio eliminaría. Restablécelos o elimínalos primero en su ficha.',
  // derive/value-choices.js
  'Choose which values apply to this wall; the joining walls give different values.':
    'Elige qué valores se aplican a este muro; los muros que se unen dan valores distintos.',
  'Wall {label} of {room} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'El muro {label} de {room} tiene su propio espesor ({own}), pero el muro al que se une mide {joins}. Pon el mismo espesor en ambos muros o restablece uno, y vuelve a intentarlo.',
  'Wall {label} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'El muro {label} tiene su propio espesor ({own}), pero el muro al que se une mide {joins}. Pon el mismo espesor en ambos muros o restablece uno, y vuelve a intentarlo.',
  'A wall of {room} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Un muro de {room} tiene su propio espesor ({own}), pero el muro al que se une mide {joins}. Pon el mismo espesor en ambos muros o restablece uno, y vuelve a intentarlo.',
  'A wall has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Un muro tiene su propio espesor ({own}), pero el muro al que se une mide {joins}. Pon el mismo espesor en ambos muros o restablece uno, y vuelve a intentarlo.',
  // derive/wall-beam-ends.js
  '{beam} would be too short.': '{beam} sería demasiado corta.',
  // draw-commands.js
  'Give its first end and the way it goes.': 'Indica su primer extremo y su dirección.',
  'Give its two ends apart.': 'Indica dos extremos distintos.',
  'Type a length above zero.': 'Introduce una longitud mayor que cero.',
  'Give the way it goes: its two ends are one point.':
    'Indica su dirección: sus dos extremos son un mismo punto.',
  'That room is not on this floor.': 'Esa habitación no está en esta planta.',
  'Give the beam a width and a depth.': 'Da a la viga una anchura y un canto.',
  // editor.js
  'Save or cancel the open entry of this door or window, then repeat this move.':
    'Guarda o cancela la ficha abierta de esta puerta o ventana y luego repite este movimiento.',
  'Save or cancel the open entry of this wall, then repeat this edit.':
    'Guarda o cancela la ficha abierta de este muro y luego repite este cambio.',
  // footprints.js
  'The wall would run into {room}. Try a smaller drag, or edit the portion next to it first.':
    'El muro invadiría {room}. Prueba un movimiento más pequeño, o modifica primero la parte contigua.',
  // geometry.js
  'The room has collapsed.': 'La habitación ya no tiene superficie.',
  'A room edge has collapsed.': 'Un lado de la habitación ya no tiene longitud.',
  'The room boundary intersects itself.': 'El contorno de la habitación se cruza consigo mismo.',
  "This edit would make the room's walls cross. Try a smaller move.":
    'Este cambio haría que los muros de la habitación se cruzaran. Prueba un movimiento más pequeño.',
  'This edit would collapse the room. Try a smaller move.':
    'Este cambio haría desaparecer la habitación. Prueba un movimiento más pequeño.',
  'This edit would turn the room inside out. Try a smaller move.':
    'Este cambio daría la vuelta a la habitación. Prueba un movimiento más pequeño.',
  "This corner would make the room's walls cross. Try a smaller move.":
    'Esta esquina haría que los muros de la habitación se cruzaran. Prueba un movimiento más pequeño.',
  'This corner would collapse the room. Try a smaller move.':
    'Esta esquina haría desaparecer la habitación. Prueba un movimiento más pequeño.',
  'This corner would turn the room inside out. Try a smaller move.':
    'Esta esquina daría la vuelta a la habitación. Prueba un movimiento más pequeño.',
  // inheritance.js
  'Choose one value for this shared property; applicable defaults disagree.':
    'Elige un valor para esta propiedad compartida; los valores predeterminados aplicables no coinciden.',
  // length-commands.js
  'Type a length of zero or more, and say which end stays.':
    'Introduce una longitud de cero o más, e indica qué extremo se queda fijo.',
  'These two ends are not on one side of the room.':
    'Estos dos extremos no están en un mismo lado de la habitación.',
  "A split point doesn't move: keep it and type the other end.":
    'Un punto de división no se mueve: mantenlo e introduce el otro extremo.',
  "This portion's own length can't be typed: its split point doesn't move.":
    'La longitud propia de esta parte no se puede introducir: su punto de división no se mueve.',
  "The shared wall ends at this corner, so it doesn't move: keep it and type the other end.":
    'El muro compartido termina en esta esquina, así que no se mueve: mantenla e introduce el otro extremo.',
  "This length can't be reached by moving this end: keep it and type the other end.":
    'Esta longitud no se puede alcanzar moviendo este extremo: mantenlo e introduce el otro extremo.',
  'An opening needs a width.': 'Una abertura necesita una anchura.',
  "This corner can't move along its side: keep it instead.":
    'Esta esquina no puede moverse a lo largo de su lado: mantenla fija en su lugar.',
  "This corner's wall can't move: keep it instead.":
    'El muro de esta esquina no puede moverse: mantén fija la esquina en su lugar.',
  // linear-length-commands.js
  'That free wall or beam is not in this room.':
    'Ese muro libre o viga no está en esta habitación.',
  "A free wall that bends or is split can't have its lengths typed.":
    'Las longitudes de un muro libre doblado o dividido no se pueden introducir.',
  "The wall doesn't move: keep it and type the other end.":
    'El muro no se mueve: mantenlo e introduce el otro extremo.',
  // slope-commands.js, linear-length-commands.js (D11)
  'Type one value: a length, a run, a rise or an angle.':
    'Introduce un solo valor: una longitud, una proyección en x o en y, o un ángulo.',
  'Type a run or rise of zero or more, or an angle from 0° to 90°, and say which end stays.':
    'Introduce una proyección en x o en y de cero o más, o un ángulo de 0° a 90°, e indica qué extremo se queda fijo.',
  "A run, rise or angle is typed between a side's two corners, or a free wall's or beam's two ends.":
    'Las proyecciones en x y en y y el ángulo se introducen en un lado entero, de un extremo al otro, o entre los dos extremos de un muro libre o de una viga.',
  'This runs along x or y: type its length.': 'Es paralelo a x o a y: introduce su longitud.',
  'Both ends rest on walls, so neither can move.':
    'Los dos extremos se apoyan en muros: ninguno puede moverse.',
  'This end rests on a wall: keep it and type the other end.':
    'Este extremo se apoya en un muro: mantenlo e introduce el otro extremo.',
  // model.js
  "A wall's sizes must be above zero.": 'Las medidas de un muro deben ser mayores que cero.',
  '{opening} does not fit on its host wall. Move it or change the wall edit.':
    '{opening} no cabe en su muro. Muévela o modifica el muro de otra forma.',
  "The opening's sill and height must fit within its wall's height.":
    'El antepecho y la altura de la abertura deben caber en la altura de su muro.',
  'Two openings overlap on this wall.': 'Dos aberturas se solapan en este muro.',
  '{beam} does not fit on its wall. Shorten or move it.':
    '{beam} no cabe en su muro. Acórtala o muévela.',
  'Columns and beams must stay inside their room, with sizes above zero.':
    'Los pilares y las vigas deben quedarse dentro de su habitación, con medidas mayores que cero.',
  'The rooms would overlap.': 'Las habitaciones se solaparían.',
  // opening-edits.js
  '{opening} does not fit. Move it or shorten it.': '{opening} no cabe. Muévela o acórtala.',
  '{opening} does not fit. Move it or reduce its width.':
    '{opening} no cabe. Muévela o reduce su anchura.',
  'The opening does not fit. Move it or change the wall edit.':
    'La abertura no cabe. Muévela o modifica el muro de otra forma.',
  'Move the opening before changing this boundary.':
    'Mueve la abertura antes de cambiar este límite.',
  'The affected openings changed. Review this edit again.':
    'Las aberturas afectadas han cambiado. Revisa de nuevo este cambio.',
  'This edit cuts through {opening}. Keep the previous layout, or confirm this position and remove the opening.':
    'Este cambio corta {opening}. Mantén la disposición anterior, o confirma esta posición y elimina la abertura.',
  'This edit cuts through {openings}. Keep the previous layout, or confirm this position and remove these openings.':
    'Este cambio corta {openings}. Mantén la disposición anterior, o confirma esta posición y elimina estas aberturas.',
  // opening-operations.js
  'The ring beam spans its whole wall.': 'El zuncho perimetral cubre todo su muro.',
  'The lintel band spans its whole wall.': 'La banda de dinteles cubre todo su muro.',
  'The sill band spans its whole wall.': 'La banda de alféizares cubre todo su muro.',
  '{beam} would stand above its wall.': '{beam} sobresaldría por encima de su muro.',
  '{beam} would go below the floor.': '{beam} quedaría por debajo del suelo.',
  "The ring beam's top is its wall's top: change its depth instead.":
    'La cara superior del zuncho perimetral es la parte superior de su muro: cambia en su lugar su canto.',
  // plan-problems.js
  "{band}'s top ({top}) is above its wall's height ({height}).":
    'La cara superior de {band} ({top}) supera la altura de su muro ({height}).',
  "{band}'s underside ({underside}) is below the floor.":
    'La cara inferior de {band} ({underside}) está por debajo del suelo.',
  "{opening}'s head ({head}) is above {band}'s underside ({underside}).":
    'La parte superior de {opening} ({head}) está por encima de la cara inferior de {band} ({underside}).',
  "{opening}'s sill ({sill}) is below {band}'s top ({top}).":
    'El antepecho de {opening} ({sill}) está por debajo de la cara superior de {band} ({top}).',
  "{lower}'s top ({top}) is above {upper}'s underside ({underside}).":
    'La cara superior de {lower} ({top}) está por encima de la cara inferior de {upper} ({underside}).',
  // property-edits.js
  'This wall has no outside surface: other walls cover it.':
    'Este muro no tiene cara exterior: otros muros la cubren.',
  // room-contents.js
  'Column {name} would leave its room.': 'El pilar {name} saldría de su habitación.',
  'Column {name} would overlap column {other}.':
    'El pilar {name} se solaparía con el pilar {other}.',
  'Column {name} would overlap another column.': 'El pilar {name} se solaparía con otro pilar.',
  'Column {name} would overlap {opening}.': 'El pilar {name} se solaparía con {opening}.',
  'Column {name} would overlap an opening.': 'El pilar {name} se solaparía con una abertura.',
  'Wall {name} would leave its room.': 'El muro {name} saldría de su habitación.',
  'A wall would leave its room.': 'Un muro saldría de su habitación.',
  'Wall {name} would be too short.': 'El muro {name} sería demasiado corto.',
  'A wall would be too short.': 'Un muro sería demasiado corto.',
  // session.js
  'This building plan is read-only.': 'Este plano es de solo lectura.',
  'The plan changed after this preview. Try the edit again.':
    'El plano ha cambiado después de esta vista previa. Vuelve a intentar el cambio.',
  'Save or cancel the entry open inside this one first.':
    'Guarda o cancela primero la ficha abierta dentro de esta.',
  'A later edit depends on this entry. Undo it before cancelling.':
    'Un cambio posterior depende de esta ficha. Deshazlo primero.',
  // wall-beam-placement.js
  '{mover} would run into {other}.': '{mover} chocaría con {other}.',
  // wall-merge.js
  'These walls have different answers. Make them the same, then join them.':
    'Estos muros tienen respuestas distintas. Hazlas iguales y luego une los muros.',
  'These walls have entries of their own. Remove them or make them the same, then join them.':
    'Estos muros tienen fichas propias. Elimínalas o hazlas iguales y luego une los muros.',
  'These walls take their values from different places. Make them the same, then join them.':
    'Estos muros toman sus valores de fuentes distintas. Hazlas iguales y luego une los muros.',
  'Choose one value, then join the walls.': 'Elige un valor y luego une los muros.',
  // wall-sides.js
  'This side of the wall has different answers. Make them the same first.':
    'Esta cara del muro tiene respuestas distintas. Hazlas iguales primero.',
  'This side of the wall has entries of its own. Remove them or make them the same, then join it.':
    'Esta cara del muro tiene fichas propias. Elimínalas o hazlas iguales y luego únela.',
});
