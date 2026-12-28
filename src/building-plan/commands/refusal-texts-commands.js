/**
 * What a command refuses by itself, in French, Italian and Spanish: merged with the other refusals
 * (`refusal-texts.js`), keyed by the English sentence.
 */
export const COMMAND_REFUSAL_TEXTS = Object.freeze({
  fr: {
    'There is no command {command}.': 'La commande {command} n’existe pas.',
    'This command needs {argument}.': 'Cette commande a besoin de {argument}.',
    'This command does not take {argument}.': 'Cette commande n’accepte pas {argument}.',
    '{argument} must be an id.': '{argument} doit être un identifiant.',
    '{argument} must be a number of metres, or a length with its unit (4.2 m, 12 ft 6 in).':
      '{argument} doit être un nombre de mètres, ou une longueur avec son unité (4,2 m, 12 ft 6 in).',
    '{argument} must be a point: its x and y in metres, or with their unit.':
      '{argument} doit être un point : x et y en mètres, ou avec leur unité.',
    '{argument} must be three corners or more, each with its x and y in metres, or with their unit.':
      '{argument} doit donner au moins trois coins, chacun avec x et y en mètres, ou avec leur unité.',
    'This command needs one of these, and only one: {arguments}.':
      'Cette commande a besoin d’un seul de ces arguments : {arguments}.',
    '{argument} must be a rectangle: its x, y, width and height in metres, or with their unit.':
      '{argument} doit être un rectangle : x, y, width et height en mètres, ou avec leur unité.',
    '{argument} must be yes or no.': '{argument} doit être oui ou non.',
    '{argument} must be text.': '{argument} doit être un texte.',
    '{argument} must give each answer by the name of its field.':
      '{argument} doit donner chaque réponse par le nom de son champ.',
    '{argument} must be one of these: {choices}.':
      '{argument} doit être l’une de ces valeurs : {choices}.',
    '{argument} must be more than {limit}.': '{argument} doit être supérieur à {limit}.',
    '{argument} must be at least {limit}.': '{argument} doit être au moins {limit}.',
    'There is no field {field} to set here.': 'Il n’y a pas de champ {field} à remplir ici.',
    'There is nothing to draw on this floor yet: add a room.':
      'Il n’y a encore rien à dessiner à cet étage : ajoutez une pièce.',
    'There is no list {list} here.': 'Il n’y a pas de liste {list} ici.',
    '{value} is not an answer for {field}.': '{value} n’est pas une réponse pour {field}.',
    'Nothing in the plan has the id {id}.': 'Aucun élément du plan n’a l’identifiant {id}.',
    'This command does not work on {element}.': 'Cette commande ne s’applique pas à {element}.',
    'The plan has several floors: say which one.': 'Le plan a plusieurs étages : dites lequel.',
    'The plan has no floor yet: add one first.':
      'Le plan n’a pas encore d’étage : ajoutez-en un d’abord.',
    'This is open in the form: save or cancel it first.':
      'Ceci est ouvert dans le formulaire : enregistrez-le ou annulez-le d’abord.',
    'Answer the open question first.': 'Répondez d’abord à la question ouverte.',
    'This question is no longer open.': 'Cette question n’est plus ouverte.',
    'Answer with one of these: {choices}.': 'Répondez par l’un de ces choix : {choices}.',
    'This question also needs a text.': 'Cette question demande aussi un texte.',
    '{field} depends on the room it is seen from: say which room.':
      '{field} dépend de la pièce d’où on le voit : dites laquelle.',
    '{element} is not on a wall of this room.': '{element} n’est pas sur un mur de cette pièce.',
    '{element} is a free wall, inside its room: it has ends, not corners.':
      '{element} est un mur libre, dans sa pièce : il a des extrémités, pas des angles.',
    '{element} is a wall of its room: its ends are corners of the room.':
      '{element} est un mur de sa pièce : ses extrémités sont des angles de la pièce.',
    'There is no corner at this end of {element}: only another wall that meets it.':
      'Il n’y a pas d’angle à cette extrémité de {element} : seulement un autre mur qui le rejoint.',
    '{element} is a free wall, inside its room: it is moved along x and y.':
      '{element} est un mur libre, dans sa pièce : il se déplace selon x et y.',
    '{element} is a wall of its room: it is moved out of the room or into it.':
      '{element} est un mur de sa pièce : il se déplace vers l’extérieur ou l’intérieur de la pièce.',
    'These two are not on the same wall.': 'Ces deux éléments ne sont pas sur le même mur.',
    'The distance of {element} is from a wall of its room: give the wall’s id.':
      'La distance de {element} part d’un mur de sa pièce : donnez l’identifiant du mur.',
    '{element} has a start and an end: name one of those.':
      '{element} a un début et une fin : indiquez l’un des deux (start, end).',
    '{element} has a left and a right end, seen from its room: name one of those.':
      '{element} a une extrémité gauche et une droite, vues de sa pièce : indiquez l’une des deux (left, right).',
    '{element} is not in the room this wall is seen from.':
      '{element} n’est pas dans la pièce d’où ce mur est vu.',
    '{element} moves by a distance along x and y: give by instead of to.':
      '{element} se déplace d’une distance selon x et y : donnez by au lieu de to.',
    '{field} does not apply here: the form does not show it.':
      '{field} ne s’applique pas ici : le formulaire ne l’affiche pas.',
    '{field} can only be read here.': '{field} est ici en lecture seule.',
    '{field} follows no other answer, so it can’t be reset.':
      '{field} ne suit aucune autre réponse et ne peut donc pas être réinitialisé.',
    'This is too close to another room: leave space for the wall between them.':
      'C’est trop près d’une autre pièce : laissez la place du mur entre les deux.',
    'This wall is only a part of its side of the room: a length can be set for the whole side.':
      'Ce mur n’est qu’une partie de son côté de la pièce : la longueur se donne pour le côté entier.',
  },
  it: {
    'There is no command {command}.': 'Il comando {command} non esiste.',
    'This command needs {argument}.': 'A questo comando serve {argument}.',
    'This command does not take {argument}.': 'Questo comando non accetta {argument}.',
    '{argument} must be an id.': '{argument} deve essere un identificativo.',
    '{argument} must be a number of metres, or a length with its unit (4.2 m, 12 ft 6 in).':
      '{argument} deve essere un numero di metri, o una lunghezza con la sua unità (4,2 m, 12 ft 6 in).',
    '{argument} must be a point: its x and y in metres, or with their unit.':
      '{argument} deve essere un punto: x e y in metri, o con la loro unità.',
    '{argument} must be three corners or more, each with its x and y in metres, or with their unit.':
      '{argument} deve dare almeno tre angoli, ciascuno con x e y in metri, o con la loro unità.',
    'This command needs one of these, and only one: {arguments}.':
      'A questo comando serve uno solo di questi argomenti: {arguments}.',
    '{argument} must be a rectangle: its x, y, width and height in metres, or with their unit.':
      '{argument} deve essere un rettangolo: x, y, width e height in metri, o con la loro unità.',
    '{argument} must be yes or no.': '{argument} deve essere sì o no.',
    '{argument} must be text.': '{argument} deve essere un testo.',
    '{argument} must give each answer by the name of its field.':
      '{argument} deve dare ogni risposta con il nome del suo campo.',
    '{argument} must be one of these: {choices}.':
      '{argument} deve essere uno di questi valori: {choices}.',
    '{argument} must be more than {limit}.': '{argument} deve essere maggiore di {limit}.',
    '{argument} must be at least {limit}.': '{argument} deve essere almeno {limit}.',
    'There is no field {field} to set here.': 'Qui non c’è un campo {field} da compilare.',
    'There is nothing to draw on this floor yet: add a room.':
      'Su questo piano non c’è ancora nulla da disegnare: aggiungi una stanza.',
    'There is no list {list} here.': 'Qui non c’è un elenco {list}.',
    '{value} is not an answer for {field}.': '{value} non è una risposta per {field}.',
    'Nothing in the plan has the id {id}.':
      'Nessun elemento della pianta ha l’identificativo {id}.',
    'This command does not work on {element}.': 'Questo comando non si applica a {element}.',
    'The plan has several floors: say which one.': 'La pianta ha più piani: indica quale.',
    'The plan has no floor yet: add one first.':
      'La pianta non ha ancora un piano: aggiungine prima uno.',
    'This is open in the form: save or cancel it first.':
      'Questo è aperto nel modulo: prima salvalo o annullalo.',
    'Answer the open question first.': 'Rispondi prima alla domanda aperta.',
    'This question is no longer open.': 'Questa domanda non è più aperta.',
    'Answer with one of these: {choices}.': 'Rispondi con una di queste scelte: {choices}.',
    'This question also needs a text.': 'Questa domanda richiede anche un testo.',
    '{field} depends on the room it is seen from: say which room.':
      '{field} dipende dalla stanza da cui si guarda: indica quale.',
    '{element} is not on a wall of this room.': '{element} non è su una parete di questa stanza.',
    '{element} is a free wall, inside its room: it has ends, not corners.':
      '{element} è una parete libera, dentro la sua stanza: ha estremità, non angoli.',
    '{element} is a wall of its room: its ends are corners of the room.':
      '{element} è una parete della sua stanza: le sue estremità sono angoli della stanza.',
    'There is no corner at this end of {element}: only another wall that meets it.':
      'Non c’è un angolo a questa estremità di {element}: solo un’altra parete che la incontra.',
    '{element} is a free wall, inside its room: it is moved along x and y.':
      '{element} è una parete libera, dentro la sua stanza: si sposta lungo x e y.',
    '{element} is a wall of its room: it is moved out of the room or into it.':
      '{element} è una parete della sua stanza: si sposta verso l’esterno o l’interno della stanza.',
    'These two are not on the same wall.': 'Questi due elementi non sono sulla stessa parete.',
    'The distance of {element} is from a wall of its room: give the wall’s id.':
      'La distanza di {element} è da una parete della sua stanza: dai l’identificativo della parete.',
    '{element} has a start and an end: name one of those.':
      '{element} ha un inizio e una fine: indica uno dei due (start, end).',
    '{element} has a left and a right end, seen from its room: name one of those.':
      '{element} ha un’estremità sinistra e una destra, viste dalla sua stanza: indica una delle due (left, right).',
    '{element} is not in the room this wall is seen from.':
      '{element} non è nella stanza da cui si vede questa parete.',
    '{element} moves by a distance along x and y: give by instead of to.':
      '{element} si sposta di una distanza lungo x e y: usa by invece di to.',
    '{field} does not apply here: the form does not show it.':
      '{field} non si applica qui: il modulo non lo mostra.',
    '{field} can only be read here.': '{field} qui è in sola lettura.',
    '{field} follows no other answer, so it can’t be reset.':
      '{field} non segue nessun’altra risposta, quindi non può essere ripristinato.',
    'This is too close to another room: leave space for the wall between them.':
      'È troppo vicino a un’altra stanza: lascia lo spazio del muro tra le due.',
    'This wall is only a part of its side of the room: a length can be set for the whole side.':
      'Questo muro è solo una parte del suo lato della stanza: la lunghezza si imposta per tutto il lato.',
  },
  es: {
    'There is no command {command}.': 'No existe el comando {command}.',
    'This command needs {argument}.': 'Este comando necesita {argument}.',
    'This command does not take {argument}.': 'Este comando no acepta {argument}.',
    '{argument} must be an id.': '{argument} debe ser un identificador.',
    '{argument} must be a number of metres, or a length with its unit (4.2 m, 12 ft 6 in).':
      '{argument} debe ser un número de metros, o una longitud con su unidad (4,2 m, 12 ft 6 in).',
    '{argument} must be a point: its x and y in metres, or with their unit.':
      '{argument} debe ser un punto: x e y en metros, o con su unidad.',
    '{argument} must be three corners or more, each with its x and y in metres, or with their unit.':
      '{argument} debe dar al menos tres esquinas, cada una con x e y en metros, o con su unidad.',
    'This command needs one of these, and only one: {arguments}.':
      'Este comando necesita uno solo de estos argumentos: {arguments}.',
    '{argument} must be a rectangle: its x, y, width and height in metres, or with their unit.':
      '{argument} debe ser un rectángulo: x, y, width y height en metros, o con su unidad.',
    '{argument} must be yes or no.': '{argument} debe ser sí o no.',
    '{argument} must be text.': '{argument} debe ser un texto.',
    '{argument} must give each answer by the name of its field.':
      '{argument} debe dar cada respuesta por el nombre de su campo.',
    '{argument} must be one of these: {choices}.':
      '{argument} debe ser uno de estos valores: {choices}.',
    '{argument} must be more than {limit}.': '{argument} debe ser mayor que {limit}.',
    '{argument} must be at least {limit}.': '{argument} debe ser al menos {limit}.',
    'There is no field {field} to set here.': 'Aquí no hay un campo {field} que rellenar.',
    'There is nothing to draw on this floor yet: add a room.':
      'En esta planta todavía no hay nada que dibujar: añade una habitación.',
    'There is no list {list} here.': 'Aquí no hay una lista {list}.',
    '{value} is not an answer for {field}.': '{value} no es una respuesta para {field}.',
    'Nothing in the plan has the id {id}.':
      'Ningún elemento del plano tiene el identificador {id}.',
    'This command does not work on {element}.': 'Este comando no se aplica a {element}.',
    'The plan has several floors: say which one.': 'El plano tiene varias plantas: indica cuál.',
    'The plan has no floor yet: add one first.':
      'El plano aún no tiene ninguna planta: añade una primero.',
    'This is open in the form: save or cancel it first.':
      'Esto está abierto en el formulario: guárdalo o cancélalo primero.',
    'Answer the open question first.': 'Responde primero a la pregunta abierta.',
    'This question is no longer open.': 'Esta pregunta ya no está abierta.',
    'Answer with one of these: {choices}.': 'Responde con una de estas opciones: {choices}.',
    'This question also needs a text.': 'Esta pregunta también necesita un texto.',
    '{field} depends on the room it is seen from: say which room.':
      '{field} depende de la habitación desde la que se ve: indica cuál.',
    '{element} is not on a wall of this room.': '{element} no está en un muro de esta habitación.',
    '{element} is a free wall, inside its room: it has ends, not corners.':
      '{element} es un muro libre, dentro de su habitación: tiene extremos, no esquinas.',
    '{element} is a wall of its room: its ends are corners of the room.':
      '{element} es un muro de su habitación: sus extremos son esquinas de la habitación.',
    'There is no corner at this end of {element}: only another wall that meets it.':
      'No hay una esquina en este extremo de {element}: solo otro muro que se une a él.',
    '{element} is a free wall, inside its room: it is moved along x and y.':
      '{element} es un muro libre, dentro de su habitación: se mueve a lo largo de x e y.',
    '{element} is a wall of its room: it is moved out of the room or into it.':
      '{element} es un muro de su habitación: se mueve hacia fuera o hacia dentro de la habitación.',
    'These two are not on the same wall.': 'Estos dos elementos no están en el mismo muro.',
    'The distance of {element} is from a wall of its room: give the wall’s id.':
      'La distancia de {element} es desde un muro de su habitación: da el identificador del muro.',
    '{element} has a start and an end: name one of those.':
      '{element} tiene un inicio y un final: indica uno de los dos (start, end).',
    '{element} has a left and a right end, seen from its room: name one of those.':
      '{element} tiene un extremo izquierdo y uno derecho, vistos desde su habitación: indica uno de los dos (left, right).',
    '{element} is not in the room this wall is seen from.':
      '{element} no está en la habitación desde la que se ve este muro.',
    '{element} moves by a distance along x and y: give by instead of to.':
      '{element} se mueve una distancia a lo largo de x e y: usa by en lugar de to.',
    '{field} does not apply here: the form does not show it.':
      '{field} no se aplica aquí: el formulario no lo muestra.',
    '{field} can only be read here.': '{field} es aquí de solo lectura.',
    '{field} follows no other answer, so it can’t be reset.':
      '{field} no sigue ninguna otra respuesta, así que no se puede restablecer.',
    'This is too close to another room: leave space for the wall between them.':
      'Está demasiado cerca de otra habitación: deja sitio para el muro entre las dos.',
    'This wall is only a part of its side of the room: a length can be set for the whole side.':
      'Este muro es solo una parte de su lado de la habitación: la longitud se indica para todo el lado.',
  },
});
