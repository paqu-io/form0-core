// The refusals' sentences in Italian (`refusal-texts.js`), grouped by the file that says
// them; parts ({opening}, {room}, a value) are worded by `refusal-words.js`.
export const REFUSAL_TEXTS_IT = Object.freeze({
  // The words parts fall back on.
  'This portion': 'Questa porzione',
  'The next portion': 'La porzione successiva',
  unknown: 'sconosciuto',
  // beam-contents.js
  'Beam {name} would leave its room.': 'La trave {name} uscirebbe dalla sua stanza.',
  'Beam {name} would be too short.': 'La trave {name} sarebbe troppo corta.',
  // column-lengths.js
  'That column is not in this room.': 'Questo pilastro non è in questa stanza.',
  "A turned column's lengths can't be typed.":
    'Le lunghezze di un pilastro ruotato non si possono inserire.',
  'These two ends have no length between them.':
    'Tra queste due estremità non c’è alcuna lunghezza.',
  "The wall doesn't move: keep it and type the column's side.":
    'La parete non si muove: mantienila e inserisci il lato del pilastro.',
  'This side stands on a wall: keep it and type the other side.':
    'Questo lato poggia su una parete: mantienilo e inserisci l’altro lato.',
  'A column needs a width and a depth.':
    'Un pilastro ha bisogno di una larghezza e di una profondità.',
  // column-resize.js
  'Give the column a width and a depth, and say which corner stays.':
    'Dai al pilastro una larghezza e una profondità, e indica quale angolo resta fermo.',
  "A turned column can't be resized by its corners.":
    'Un pilastro ruotato non si può ridimensionare dai suoi angoli.',
  // corner-edits.js
  'This edit would move a pinned wall. Unpin it or choose another corner.':
    'Questa modifica sposterebbe una parete bloccata. Sbloccala o scegli un altro angolo.',
  // derive/boundary-edits.js
  'The edited extent is outside its room edge.':
    'La parte modificata esce dal bordo della sua stanza.',
  // derive/boundary-rebuild.js
  'This edit would break the room outline. Try a smaller move.':
    'Questa modifica romperebbe il contorno della stanza. Prova uno spostamento più piccolo.',
  // derive/corner-commands.js
  'This corner would collapse a wall. Try a smaller move.':
    'Questo angolo farebbe sparire una parete. Prova uno spostamento più piccolo.',
  '{opening} crosses this wall edit. Move it or split a different portion.':
    '{opening} attraversa questa modifica della parete. Spostala o dividi un’altra porzione.',
  // derive/corner-stations.js
  'This corner would pass another corner of its wall. Try a smaller move.':
    'Questo angolo supererebbe un altro angolo della sua parete. Prova uno spostamento più piccolo.',
  // derive/cut-commands.js
  'This cut crosses {opening}. Choose an opening edge or another position.':
    'Questa divisione attraversa {opening}. Scegli un bordo dell’apertura o un’altra posizione.',
  'Choose one straight wall portion to split.':
    'Scegli una sola porzione dritta di parete da dividere.',
  'Choose an interior position on this wall portion.':
    'Scegli una posizione interna a questa porzione di parete.',
  'This position is already a portion boundary. Choose an interior position.':
    'Questa posizione è già un confine tra porzioni. Scegli una posizione interna.',
  // derive/cut-rejoin.js
  'Align the split portions on the same straight line before rejoining.':
    'Allinea le porzioni divise sulla stessa retta prima di riunirle.',
  "These portions no longer meet, so they can't be rejoined.":
    'Queste porzioni non si toccano più, quindi non si possono riunire.',
  "Another wall ends between these portions, so they can't be rejoined.":
    'Tra queste porzioni finisce un’altra parete, quindi non si possono riunire.',
  "These portions face different rooms, so they can't be rejoined.":
    'Queste porzioni danno su stanze diverse, quindi non si possono riunire.',
  '{first} and {second} have different thicknesses ({firstThickness} and {secondThickness}). Set the same thickness on both, then rejoin.':
    '{first} e {second} hanno spessori diversi ({firstThickness} e {secondThickness}). Imposta lo stesso spessore su entrambe, poi riuniscile.',
  '{first} and {second} have different custom records. Make them the same on both, then rejoin.':
    '{first} e {second} hanno record personalizzati diversi. Rendili uguali su entrambe, poi riuniscile.',
  'These portions have different values of their own. Make them the same on both, then rejoin.':
    'Queste porzioni hanno valori propri diversi. Rendili uguali su entrambe, poi riuniscile.',
  // derive/face-contacts.js
  "This wall can't meet all its new neighbours at their shared wall thickness. Try a different distance.":
    'Questa parete non può raggiungere tutti i suoi nuovi vicini allo spessore della loro parete comune. Prova una distanza diversa.',
  // derive/face-plans.js
  'Resize the host wall of an internal partition directly.':
    'Ridimensiona direttamente la parete che porta questo tramezzo interno.',
  'Choose one straight wall to edit.': 'Scegli una sola parete dritta da modificare.',
  // derive/facing-wall-overlaps.js
  '{wall} would overlap {other} by {depth}. Choose a thinner wall or move the rooms apart.':
    '{wall} si sovrapporrebbe a {other} di {depth}. Scegli una parete più sottile o allontana le stanze.',
  '{wall} would overlap {other} by {depth}. Move it at least {depth} further away, or close enough to share the wall.':
    '{wall} si sovrapporrebbe a {other} di {depth}. Allontanala di almeno {depth}, o avvicinala abbastanza da condividere la parete.',
  // derive/partition-bend.js
  'Choose where the wall bends.': 'Scegli dove si piega la parete.',
  'Move this portion back in line with the wall before bending it here.':
    'Riporta questa porzione in linea con la parete prima di piegarla qui.',
  'Keep some wall on both sides of the bend.':
    'Lascia un po’ di parete su entrambi i lati della piega.',
  // derive/partition-commands.js
  'Draw at least two distinct wall points.': 'Disegna almeno due punti di parete distinti.',
  "A room's boundary walls follow its outline. Reshape or remove the room instead.":
    'Le pareti del contorno di una stanza ne seguono la forma. Modifica invece la forma della stanza, o rimuovila.',
  // derive/partition-portions.js
  'Choose one straight portion of the free wall to move.':
    'Scegli una sola porzione dritta della parete libera da spostare.',
  'Keep this split portion parallel while moving it. Rejoin it to reshape the whole free wall.':
    'Mantieni questa porzione divisa parallela mentre la sposti. Riuniscila per cambiare la forma di tutta la parete libera.',
  'Move this split portion sideways, not along its length. Rejoin it to move or reshape the whole free wall.':
    'Sposta questa porzione divisa di lato, non lungo la sua lunghezza. Riuniscila per spostare o cambiare la forma di tutta la parete libera.',
  "This edit removes the free wall's return that holds {opening}.":
    'Questa modifica rimuove il risvolto della parete libera che contiene {opening}.',
  'This return has values of its own. Reset them before straightening the free wall.':
    'Questo risvolto ha valori propri. Reimpostali prima di raddrizzare la parete libera.',
  'Rejoin the splits on this return before moving the portions next to it.':
    'Riunisci le divisioni di questo risvolto prima di spostare le porzioni accanto.',
  'Keep this return parallel while moving it.':
    'Mantieni questo risvolto parallelo mentre lo sposti.',
  'A portion next to this return runs nearly along it. Move that portion instead.':
    'Una porzione accanto a questo risvolto corre quasi lungo di esso. Sposta invece quella porzione.',
  'This would shorten a portion next to the return to nothing. Move the return less far.':
    'Così una porzione accanto al risvolto si ridurrebbe a niente. Sposta il risvolto meno lontano.',
  // derive/partition-thickness.js
  'Type a thickness above zero, or leave it empty.':
    'Inserisci uno spessore maggiore di zero, o lascialo vuoto.',
  // derive/room-resizes.js
  "This room isn't a rectangle: drag one of its walls instead.":
    'Questa stanza non è un rettangolo: trascina invece una delle sue pareti.',
  // derive/room-scaling.js
  '{opening} no longer fits its wall. Move it first.':
    '{opening} non sta più nella sua parete. Prima spostala.',
  // derive/seating.js
  'This room cannot meet all of its neighbours at their shared wall thickness. Attach it to fewer rooms or adjust its size.':
    'Questa stanza non può raggiungere tutti i suoi vicini allo spessore della loro parete comune. Collegala a meno stanze o regola le sue dimensioni.',
  // derive/self-facing-walls.js
  'The wall would leave a gap too narrow for a wall against another wall of {room}. Edit the portion next to it first.':
    'La parete lascerebbe uno spazio troppo stretto per una parete contro un’altra parete di {room}. Prima modifica la porzione accanto.',
  // derive/stretch-ends.js
  'This edit would collapse a wall. Try a smaller move.':
    'Questa modifica farebbe sparire una parete. Prova uno spostamento più piccolo.',
  // derive/subject-divisions.js
  'The wall divides where the rooms meet, across {opening}. Move it or adjust the room.':
    'La parete si divide dove le stanze si incontrano, attraverso {opening}. Spostala o regola la stanza.',
  'This edit removes the part of the wall that holds {opening}.':
    'Questa modifica rimuove la parte della parete che contiene {opening}.',
  '{wall} has answers or records of its own that this edit would remove. Reset or remove them in its entry first.':
    '{wall} ha risposte o record propri che questa modifica rimuoverebbe. Prima reimpostali o rimuovili nella sua scheda.',
  // derive/value-choices.js
  'Choose which values apply to this wall; the joining walls give different values.':
    'Scegli quali valori si applicano a questa parete; le pareti che si uniscono danno valori diversi.',
  'Wall {label} of {room} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'La parete {label} di {room} ha un proprio spessore ({own}), ma la parete a cui si unisce è di {joins}. Imposta lo stesso spessore su entrambe le pareti o reimpostane una, poi riprova.',
  'Wall {label} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'La parete {label} ha un proprio spessore ({own}), ma la parete a cui si unisce è di {joins}. Imposta lo stesso spessore su entrambe le pareti o reimpostane una, poi riprova.',
  'A wall of {room} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Una parete di {room} ha un proprio spessore ({own}), ma la parete a cui si unisce è di {joins}. Imposta lo stesso spessore su entrambe le pareti o reimpostane una, poi riprova.',
  'A wall has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Una parete ha un proprio spessore ({own}), ma la parete a cui si unisce è di {joins}. Imposta lo stesso spessore su entrambe le pareti o reimpostane una, poi riprova.',
  // derive/wall-beam-ends.js
  '{beam} would be too short.': '{beam} sarebbe troppo corta.',
  // draw-commands.js
  'Give its first end and the way it goes.': 'Indica la prima estremità e la direzione.',
  'Give its two ends apart.': 'Indica due estremità distinte.',
  'Type a length above zero.': 'Inserisci una lunghezza maggiore di zero.',
  'Give the way it goes: its two ends are one point.':
    'Indica la direzione: le due estremità sono lo stesso punto.',
  'That room is not on this floor.': 'Questa stanza non è su questo piano.',
  'Give the beam a width and a depth.': 'Dai alla trave una larghezza e un’altezza.',
  // editor.js
  'Save or cancel the open entry of this door or window, then repeat this move.':
    'Salva o annulla la scheda aperta di questa porta o finestra, poi ripeti lo spostamento.',
  'Save or cancel the open entry of this wall, then repeat this edit.':
    'Salva o annulla la scheda aperta di questa parete, poi ripeti la modifica.',
  // footprints.js
  'The wall would run into {room}. Try a smaller drag, or edit the portion next to it first.':
    'La parete invaderebbe {room}. Prova uno spostamento più piccolo, o prima modifica la porzione accanto.',
  // geometry.js
  'The room has collapsed.': 'La stanza non ha più superficie.',
  'A room edge has collapsed.': 'Un lato della stanza non ha più lunghezza.',
  'The room boundary intersects itself.': 'Il contorno della stanza interseca sé stesso.',
  "This edit would make the room's walls cross. Try a smaller move.":
    'Questa modifica farebbe incrociare le pareti della stanza. Prova uno spostamento più piccolo.',
  'This edit would collapse the room. Try a smaller move.':
    'Questa modifica farebbe sparire la stanza. Prova uno spostamento più piccolo.',
  'This edit would turn the room inside out. Try a smaller move.':
    'Questa modifica rovescerebbe la stanza. Prova uno spostamento più piccolo.',
  "This corner would make the room's walls cross. Try a smaller move.":
    'Questo angolo farebbe incrociare le pareti della stanza. Prova uno spostamento più piccolo.',
  'This corner would collapse the room. Try a smaller move.':
    'Questo angolo farebbe sparire la stanza. Prova uno spostamento più piccolo.',
  'This corner would turn the room inside out. Try a smaller move.':
    'Questo angolo rovescerebbe la stanza. Prova uno spostamento più piccolo.',
  // inheritance.js
  'Choose one value for this shared property; applicable defaults disagree.':
    'Scegli un valore per questa proprietà condivisa; i valori predefiniti applicabili non concordano.',
  // length-commands.js
  'Type a length of zero or more, and say which end stays.':
    'Inserisci una lunghezza pari a zero o maggiore, e indica quale estremità resta ferma.',
  'These two ends are not on one side of the room.':
    'Queste due estremità non sono su uno stesso lato della stanza.',
  "A split point doesn't move: keep it and type the other end.":
    'Un punto di divisione non si sposta: mantienilo e inserisci l’altra estremità.',
  "This portion's own length can't be typed: its split point doesn't move.":
    'La lunghezza propria di questa porzione non si può inserire: il suo punto di divisione non si sposta.',
  "The shared wall ends at this corner, so it doesn't move: keep it and type the other end.":
    'La parete condivisa finisce in questo angolo, che quindi non si sposta: mantienilo e inserisci l’altra estremità.',
  "This length can't be reached by moving this end: keep it and type the other end.":
    'Questa lunghezza non si può raggiungere spostando questa estremità: mantienila e inserisci l’altra estremità.',
  'An opening needs a width.': 'Un’apertura ha bisogno di una larghezza.',
  "This corner can't move along its side: keep it instead.":
    'Questo angolo non può spostarsi lungo il suo lato: mantienilo invece fermo.',
  "This corner's wall can't move: keep it instead.":
    'La parete di questo angolo non può spostarsi: mantieni invece fermo l’angolo.',
  // linear-length-commands.js
  'That free wall or beam is not in this room.':
    'Questa parete libera o trave non è in questa stanza.',
  "A free wall that bends or is split can't have its lengths typed.":
    'Le lunghezze di una parete libera piegata o divisa non si possono inserire.',
  "The wall doesn't move: keep it and type the other end.":
    'La parete non si muove: mantienila e inserisci l’altra estremità.',
  // slope-commands.js, linear-length-commands.js (D11)
  'Type one value: a length, a run, a rise or an angle.':
    'Inserisci un solo valore: una lunghezza, una proiezione in x o in y, o un angolo.',
  'Type a run or rise of zero or more, or an angle from 0° to 90°, and say which end stays.':
    'Inserisci una proiezione in x o in y pari a zero o maggiore, o un angolo da 0° a 90°, e indica quale estremità resta ferma.',
  "A run, rise or angle is typed between a side's two corners, or a free wall's or beam's two ends.":
    'Le proiezioni in x e in y e l’angolo si inseriscono su un lato intero, da un capo all’altro, o tra le due estremità di una parete libera o di una trave.',
  'This runs along x or y: type its length.': 'È parallelo a x o a y: inserisci la sua lunghezza.',
  'Both ends rest on walls, so neither can move.':
    'Entrambe le estremità poggiano su pareti: nessuna può spostarsi.',
  'This end rests on a wall: keep it and type the other end.':
    'Questa estremità poggia su una parete: mantienila e inserisci l’altra estremità.',
  // model.js
  "A wall's sizes must be above zero.":
    'Le dimensioni di una parete devono essere maggiori di zero.',
  '{opening} does not fit on its host wall. Move it or change the wall edit.':
    '{opening} non sta nella sua parete. Spostala o cambia la modifica della parete.',
  "The opening's sill and height must fit within its wall's height.":
    'Il davanzale e l’altezza dell’apertura devono stare nell’altezza della sua parete.',
  'Two openings overlap on this wall.': 'Due aperture si sovrappongono su questa parete.',
  '{beam} does not fit on its wall. Shorten or move it.':
    '{beam} non sta nella sua parete. Accorciala o spostala.',
  'Columns and beams must stay inside their room, with sizes above zero.':
    'Pilastri e travi devono restare nella loro stanza, con dimensioni maggiori di zero.',
  'The rooms would overlap.': 'Le stanze si sovrapporrebbero.',
  // opening-edits.js
  '{opening} does not fit. Move it or shorten it.': '{opening} non ci sta. Spostala o accorciala.',
  '{opening} does not fit. Move it or reduce its width.':
    '{opening} non ci sta. Spostala o riduci la sua larghezza.',
  'The opening does not fit. Move it or change the wall edit.':
    'L’apertura non ci sta. Spostala o cambia la modifica della parete.',
  'Move the opening before changing this boundary.':
    'Sposta l’apertura prima di cambiare questo confine.',
  'The affected openings changed. Review this edit again.':
    'Le aperture interessate sono cambiate. Rivedi di nuovo questa modifica.',
  'This edit cuts through {opening}. Keep the previous layout, or confirm this position and remove the opening.':
    'Questa modifica taglia {opening}. Mantieni la disposizione precedente, o conferma questa posizione e rimuovi l’apertura.',
  'This edit cuts through {openings}. Keep the previous layout, or confirm this position and remove these openings.':
    'Questa modifica taglia {openings}. Mantieni la disposizione precedente, o conferma questa posizione e rimuovi queste aperture.',
  // opening-operations.js
  'The ring beam spans its whole wall.': 'Il cordolo copre tutta la sua parete.',
  'The lintel band spans its whole wall.': 'La fascia architravi copre tutta la sua parete.',
  'The sill band spans its whole wall.': 'La fascia davanzali copre tutta la sua parete.',
  '{beam} would stand above its wall.': '{beam} supererebbe la sommità della sua parete.',
  '{beam} would go below the floor.': '{beam} andrebbe sotto il pavimento.',
  "The ring beam's top is its wall's top: change its depth instead.":
    'L’estradosso del cordolo è la sommità della sua parete: cambia invece la sua altezza.',
  // plan-problems.js
  "{band}'s top ({top}) is above its wall's height ({height}).":
    'L’estradosso di {band} ({top}) supera l’altezza della sua parete ({height}).',
  "{band}'s underside ({underside}) is below the floor.":
    'L’intradosso di {band} ({underside}) è sotto il pavimento.',
  "{opening}'s head ({head}) is above {band}'s underside ({underside}).":
    'La sommità di {opening} ({head}) è sopra l’intradosso di {band} ({underside}).',
  "{opening}'s sill ({sill}) is below {band}'s top ({top}).":
    'Il davanzale di {opening} ({sill}) è sotto l’estradosso di {band} ({top}).',
  "{lower}'s top ({top}) is above {upper}'s underside ({underside}).":
    'L’estradosso di {lower} ({top}) è sopra l’intradosso di {upper} ({underside}).',
  // property-edits.js
  'This wall has no outside surface: other walls cover it.':
    'Questa parete non ha una faccia esterna: la coprono altre pareti.',
  // room-contents.js
  'Column {name} would leave its room.': 'Il pilastro {name} uscirebbe dalla sua stanza.',
  'Column {name} would overlap column {other}.':
    'Il pilastro {name} si sovrapporrebbe al pilastro {other}.',
  'Column {name} would overlap another column.':
    'Il pilastro {name} si sovrapporrebbe a un altro pilastro.',
  'Column {name} would overlap {opening}.': 'Il pilastro {name} si sovrapporrebbe a {opening}.',
  'Column {name} would overlap an opening.': 'Il pilastro {name} si sovrapporrebbe a un’apertura.',
  'Wall {name} would leave its room.': 'La parete {name} uscirebbe dalla sua stanza.',
  'A wall would leave its room.': 'Una parete uscirebbe dalla sua stanza.',
  'Wall {name} would be too short.': 'La parete {name} sarebbe troppo corta.',
  'A wall would be too short.': 'Una parete sarebbe troppo corta.',
  // session.js
  'This building plan is read-only.': 'Questa pianta è di sola lettura.',
  'The plan changed after this preview. Try the edit again.':
    'La pianta è cambiata dopo questa anteprima. Riprova la modifica.',
  'Save or cancel the entry open inside this one first.':
    'Prima salva o annulla la scheda aperta dentro questa.',
  'A later edit depends on this entry. Undo it before cancelling.':
    'Una modifica successiva dipende da questa scheda. Annulla prima quella modifica.',
  // wall-beam-placement.js
  '{mover} would run into {other}.': '{mover} urterebbe {other}.',
  // wall-merge.js
  'These walls have different answers. Make them the same, then join them.':
    'Queste pareti hanno risposte diverse. Rendile uguali, poi unisci le pareti.',
  'These walls have entries of their own. Remove them or make them the same, then join them.':
    'Queste pareti hanno schede proprie. Rimuovile o rendile uguali, poi unisci le pareti.',
  'These walls take their values from different places. Make them the same, then join them.':
    'Queste pareti prendono i valori da fonti diverse. Rendile uguali, poi unisci le pareti.',
  'Choose one value, then join the walls.': 'Scegli un valore, poi unisci le pareti.',
  // wall-sides.js
  'This side of the wall has different answers. Make them the same first.':
    'Questo lato della parete ha risposte diverse. Prima rendile uguali.',
  'This side of the wall has entries of its own. Remove them or make them the same, then join it.':
    'Questo lato della parete ha schede proprie. Rimuovile o rendile uguali, poi uniscilo.',
});
