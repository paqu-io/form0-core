// The refusals' sentences in French (`refusal-texts.js`), grouped by the file that says
// them; parts ({opening}, {room}, a value) are worded by `refusal-words.js`.
export const REFUSAL_TEXTS_FR = Object.freeze({
  // The words parts fall back on.
  'This portion': 'Cette partie',
  'The next portion': 'La partie suivante',
  unknown: 'inconnue',
  // beam-contents.js
  'Beam {name} would leave its room.': 'La poutre {name} sortirait de sa pièce.',
  'Beam {name} would be too short.': 'La poutre {name} serait trop courte.',
  // column-lengths.js
  'That column is not in this room.': 'Ce poteau n’est pas dans cette pièce.',
  "A turned column's lengths can't be typed.":
    'Les longueurs d’un poteau tourné ne peuvent pas être saisies.',
  'These two ends have no length between them.':
    'Ces deux extrémités n’ont aucune longueur entre elles.',
  "The wall doesn't move: keep it and type the column's side.":
    'Le mur ne bouge pas : gardez-le et saisissez le côté du poteau.',
  'This side stands on a wall: keep it and type the other side.':
    'Ce côté repose sur un mur : gardez-le et saisissez l’autre côté.',
  'A column needs a width and a depth.': 'Un poteau a besoin d’une largeur et d’une profondeur.',
  // column-resize.js
  'Give the column a width and a depth, and say which corner stays.':
    'Donnez au poteau une largeur et une profondeur, et indiquez l’angle qui reste en place.',
  "A turned column can't be resized by its corners.":
    'Un poteau tourné ne peut pas être redimensionné par ses angles.',
  // corner-edits.js
  'This edit would move a pinned wall. Unpin it or choose another corner.':
    'Cette modification déplacerait un mur épinglé. Désépinglez-le ou choisissez un autre angle.',
  // derive/boundary-edits.js
  'The edited extent is outside its room edge.': 'La partie modifiée dépasse le bord de sa pièce.',
  // derive/boundary-rebuild.js
  'This edit would break the room outline. Try a smaller move.':
    'Cette modification casserait le contour de la pièce. Essayez un déplacement plus petit.',
  // derive/corner-commands.js
  'This corner would collapse a wall. Try a smaller move.':
    'Cet angle ferait disparaître un mur. Essayez un déplacement plus petit.',
  '{opening} crosses this wall edit. Move it or split a different portion.':
    '{opening} traverse cette modification du mur. Déplacez-la ou divisez une autre partie.',
  // derive/corner-stations.js
  'This corner would pass another corner of its wall. Try a smaller move.':
    'Cet angle dépasserait un autre angle de son mur. Essayez un déplacement plus petit.',
  // derive/cut-commands.js
  'This cut crosses {opening}. Choose an opening edge or another position.':
    'Cette division traverse {opening}. Choisissez un bord de l’ouverture ou une autre position.',
  'Choose one straight wall portion to split.':
    'Choisissez une seule partie droite de mur à diviser.',
  'Choose an interior position on this wall portion.':
    'Choisissez une position à l’intérieur de cette partie de mur.',
  'This position is already a portion boundary. Choose an interior position.':
    'Cette position est déjà une limite entre deux parties. Choisissez une position intérieure.',
  // derive/cut-rejoin.js
  'Align the split portions on the same straight line before rejoining.':
    'Alignez les parties divisées sur une même droite avant de les réunir.',
  "These portions no longer meet, so they can't be rejoined.":
    'Ces parties ne se touchent plus : elles ne peuvent pas être réunies.',
  "Another wall ends between these portions, so they can't be rejoined.":
    'Un autre mur se termine entre ces parties : elles ne peuvent pas être réunies.',
  "These portions face different rooms, so they can't be rejoined.":
    'Ces parties donnent sur des pièces différentes : elles ne peuvent pas être réunies.',
  '{first} and {second} have different thicknesses ({firstThickness} and {secondThickness}). Set the same thickness on both, then rejoin.':
    '{first} et {second} ont des épaisseurs différentes ({firstThickness} et {secondThickness}). Donnez la même épaisseur aux deux, puis réunissez-les.',
  '{first} and {second} have different custom records. Make them the same on both, then rejoin.':
    '{first} et {second} ont des enregistrements personnalisés différents. Rendez-les identiques sur les deux, puis réunissez-les.',
  'These portions have different values of their own. Make them the same on both, then rejoin.':
    'Ces parties ont des valeurs propres différentes. Rendez-les identiques sur les deux, puis réunissez-les.',
  // derive/face-contacts.js
  "This wall can't meet all its new neighbours at their shared wall thickness. Try a different distance.":
    'Ce mur ne peut pas rejoindre tous ses nouveaux voisins à l’épaisseur de leur mur commun. Essayez une autre distance.',
  // derive/face-plans.js
  'Resize the host wall of an internal partition directly.':
    'Redimensionnez directement le mur qui porte cette cloison intérieure.',
  'Choose one straight wall to edit.': 'Choisissez un seul mur droit à modifier.',
  // derive/facing-wall-overlaps.js
  '{wall} would overlap {other} by {depth}. Choose a thinner wall or move the rooms apart.':
    '{wall} chevaucherait {other} de {depth}. Choisissez un mur plus mince ou éloignez les pièces.',
  '{wall} would overlap {other} by {depth}. Move it at least {depth} further away, or close enough to share the wall.':
    '{wall} chevaucherait {other} de {depth}. Éloignez-le d’au moins {depth}, ou rapprochez-le assez pour partager le mur.',
  // derive/partition-bend.js
  'Choose where the wall bends.': 'Choisissez où le mur se plie.',
  'Move this portion back in line with the wall before bending it here.':
    'Remettez cette partie dans l’alignement du mur avant de la plier ici.',
  'Keep some wall on both sides of the bend.': 'Gardez un peu de mur des deux côtés du pli.',
  // derive/partition-commands.js
  'Draw at least two distinct wall points.': 'Dessinez au moins deux points de mur distincts.',
  "A room's boundary walls follow its outline. Reshape or remove the room instead.":
    'Les murs du contour d’une pièce suivent sa forme. Modifiez plutôt la forme de la pièce, ou supprimez-la.',
  // derive/partition-portions.js
  'Choose one straight portion of the free wall to move.':
    'Choisissez une seule partie droite du mur libre à déplacer.',
  'Keep this split portion parallel while moving it. Rejoin it to reshape the whole free wall.':
    'Gardez cette partie divisée parallèle pendant le déplacement. Réunissez-la pour modifier la forme de tout le mur libre.',
  'Move this split portion sideways, not along its length. Rejoin it to move or reshape the whole free wall.':
    'Déplacez cette partie divisée sur le côté, pas dans sa longueur. Réunissez-la pour déplacer ou modifier la forme de tout le mur libre.',
  "This edit removes the free wall's return that holds {opening}.":
    'Cette modification supprime le retour du mur libre qui porte {opening}.',
  'This return has values of its own. Reset them before straightening the free wall.':
    'Ce retour a ses propres valeurs. Réinitialisez-les avant de redresser le mur libre.',
  'Rejoin the splits on this return before moving the portions next to it.':
    'Réunissez les divisions de ce retour avant de déplacer les parties voisines.',
  'Keep this return parallel while moving it.':
    'Gardez ce retour parallèle pendant le déplacement.',
  'A portion next to this return runs nearly along it. Move that portion instead.':
    'Une partie voisine longe presque ce retour. Déplacez plutôt cette partie.',
  'This would shorten a portion next to the return to nothing. Move the return less far.':
    'Cela réduirait à rien une partie voisine du retour. Déplacez le retour moins loin.',
  // derive/partition-thickness.js
  'Type a thickness above zero, or leave it empty.':
    'Saisissez une épaisseur supérieure à zéro, ou laissez-la vide.',
  // derive/room-resizes.js
  "This room isn't a rectangle: drag one of its walls instead.":
    'Cette pièce n’est pas un rectangle : faites plutôt glisser l’un de ses murs.',
  // derive/room-scaling.js
  '{opening} no longer fits its wall. Move it first.':
    '{opening} ne tient plus dans son mur. Déplacez-la d’abord.',
  // derive/seating.js
  'This room cannot meet all of its neighbours at their shared wall thickness. Attach it to fewer rooms or adjust its size.':
    'Cette pièce ne peut pas rejoindre tous ses voisins à l’épaisseur de leur mur commun. Attachez-la à moins de pièces ou ajustez sa taille.',
  // derive/self-facing-walls.js
  'The wall would leave a gap too narrow for a wall against another wall of {room}. Edit the portion next to it first.':
    'Le mur laisserait un espace trop étroit pour un mur contre un autre mur de {room}. Modifiez d’abord la partie voisine.',
  // derive/stretch-ends.js
  'This edit would collapse a wall. Try a smaller move.':
    'Cette modification ferait disparaître un mur. Essayez un déplacement plus petit.',
  // derive/subject-divisions.js
  'The wall divides where the rooms meet, across {opening}. Move it or adjust the room.':
    'Le mur se divise là où les pièces se rejoignent, en travers de {opening}. Déplacez-la ou ajustez la pièce.',
  'This edit removes the part of the wall that holds {opening}.':
    'Cette modification supprime la partie du mur qui porte {opening}.',
  '{wall} has answers or records of its own that this edit would remove. Reset or remove them in its entry first.':
    '{wall} a ses propres réponses ou enregistrements, que cette modification supprimerait. Réinitialisez-les ou supprimez-les d’abord dans sa fiche.',
  // derive/value-choices.js
  'Choose which values apply to this wall; the joining walls give different values.':
    'Choisissez les valeurs qui s’appliquent à ce mur ; les murs qui se rejoignent donnent des valeurs différentes.',
  'Wall {label} of {room} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Le mur {label} de {room} a sa propre épaisseur ({own}), mais le mur qu’il rejoint fait {joins}. Donnez la même épaisseur aux deux murs ou réinitialisez-en un, puis réessayez.',
  'Wall {label} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Le mur {label} a sa propre épaisseur ({own}), mais le mur qu’il rejoint fait {joins}. Donnez la même épaisseur aux deux murs ou réinitialisez-en un, puis réessayez.',
  'A wall of {room} has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Un mur de {room} a sa propre épaisseur ({own}), mais le mur qu’il rejoint fait {joins}. Donnez la même épaisseur aux deux murs ou réinitialisez-en un, puis réessayez.',
  'A wall has its own thickness ({own}), but the wall it joins is {joins}. Set the same thickness on both walls or reset one, then try again.':
    'Un mur a sa propre épaisseur ({own}), mais le mur qu’il rejoint fait {joins}. Donnez la même épaisseur aux deux murs ou réinitialisez-en un, puis réessayez.',
  // derive/wall-beam-ends.js
  '{beam} would be too short.': '{beam} serait trop courte.',
  // draw-commands.js
  'Give its first end and the way it goes.': 'Indiquez sa première extrémité et sa direction.',
  'Give its two ends apart.': 'Indiquez deux extrémités distinctes.',
  'Type a length above zero.': 'Saisissez une longueur supérieure à zéro.',
  'Give the way it goes: its two ends are one point.':
    'Indiquez sa direction : ses deux extrémités sont un même point.',
  'That room is not on this floor.': 'Cette pièce n’est pas à ce niveau.',
  'Give the beam a width and a depth.': 'Donnez à la poutre une largeur et une hauteur.',
  // editor.js
  'Save or cancel the open entry of this door or window, then repeat this move.':
    'Enregistrez ou annulez la fiche ouverte de cette porte ou fenêtre, puis refaites ce déplacement.',
  'Save or cancel the open entry of this wall, then repeat this edit.':
    'Enregistrez ou annulez la fiche ouverte de ce mur, puis refaites cette modification.',
  // footprints.js
  'The wall would run into {room}. Try a smaller drag, or edit the portion next to it first.':
    'Le mur empiéterait sur {room}. Essayez un déplacement plus petit, ou modifiez d’abord la partie voisine.',
  // geometry.js
  'The room has collapsed.': 'La pièce n’a plus de surface.',
  'A room edge has collapsed.': 'Un côté de la pièce n’a plus de longueur.',
  'The room boundary intersects itself.': 'Le contour de la pièce se croise lui-même.',
  "This edit would make the room's walls cross. Try a smaller move.":
    'Cette modification ferait se croiser les murs de la pièce. Essayez un déplacement plus petit.',
  'This edit would collapse the room. Try a smaller move.':
    'Cette modification ferait disparaître la pièce. Essayez un déplacement plus petit.',
  'This edit would turn the room inside out. Try a smaller move.':
    'Cette modification retournerait la pièce sur elle-même. Essayez un déplacement plus petit.',
  "This corner would make the room's walls cross. Try a smaller move.":
    'Cet angle ferait se croiser les murs de la pièce. Essayez un déplacement plus petit.',
  'This corner would collapse the room. Try a smaller move.':
    'Cet angle ferait disparaître la pièce. Essayez un déplacement plus petit.',
  'This corner would turn the room inside out. Try a smaller move.':
    'Cet angle retournerait la pièce sur elle-même. Essayez un déplacement plus petit.',
  // inheritance.js
  'Choose one value for this shared property; applicable defaults disagree.':
    'Choisissez une valeur pour cette propriété partagée ; les valeurs par défaut qui s’appliquent ne concordent pas.',
  // length-commands.js
  'Type a length of zero or more, and say which end stays.':
    'Saisissez une longueur de zéro ou plus, et indiquez l’extrémité qui reste en place.',
  'These two ends are not on one side of the room.':
    'Ces deux extrémités ne sont pas sur un même côté de la pièce.',
  "A split point doesn't move: keep it and type the other end.":
    'Un point de division ne bouge pas : gardez-le et saisissez l’autre extrémité.',
  "This portion's own length can't be typed: its split point doesn't move.":
    'La longueur propre de cette partie ne peut pas être saisie : son point de division ne bouge pas.',
  "The shared wall ends at this corner, so it doesn't move: keep it and type the other end.":
    'Le mur partagé se termine à cet angle, qui ne bouge donc pas : gardez-le et saisissez l’autre extrémité.',
  "This length can't be reached by moving this end: keep it and type the other end.":
    'Cette longueur ne peut pas être atteinte en déplaçant cette extrémité : gardez-la et saisissez l’autre extrémité.',
  'An opening needs a width.': 'Une ouverture a besoin d’une largeur.',
  "This corner can't move along its side: keep it instead.":
    'Cet angle ne peut pas se déplacer le long de son côté : gardez-le plutôt.',
  "This corner's wall can't move: keep it instead.":
    'Le mur de cet angle ne peut pas bouger : gardez plutôt l’angle.',
  // linear-length-commands.js
  'That free wall or beam is not in this room.':
    'Ce mur libre ou cette poutre n’est pas dans cette pièce.',
  "A free wall that bends or is split can't have its lengths typed.":
    'Les longueurs d’un mur libre plié ou divisé ne peuvent pas être saisies.',
  "The wall doesn't move: keep it and type the other end.":
    'Le mur ne bouge pas : gardez-le et saisissez l’autre extrémité.',
  // slope-commands.js, linear-length-commands.js (D11)
  'Type one value: a length, a run, a rise or an angle.':
    'Saisissez une seule valeur : une longueur, une projection en x ou en y, ou un angle.',
  'Type a run or rise of zero or more, or an angle from 0° to 90°, and say which end stays.':
    'Saisissez une projection en x ou en y de zéro ou plus, ou un angle de 0° à 90°, et indiquez l’extrémité qui reste en place.',
  "A run, rise or angle is typed between a side's two corners, or a free wall's or beam's two ends.":
    'Les projections en x et en y et l’angle se saisissent sur un côté entier, d’un bout à l’autre, ou entre les deux extrémités d’un mur libre ou d’une poutre.',
  'This runs along x or y: type its length.':
    'Il est parallèle à x ou à y : saisissez sa longueur.',
  'Both ends rest on walls, so neither can move.':
    'Les deux extrémités reposent sur des murs : aucune ne peut bouger.',
  'This end rests on a wall: keep it and type the other end.':
    'Cette extrémité repose sur un mur : gardez-la et saisissez l’autre extrémité.',
  // model.js
  "A wall's sizes must be above zero.": 'Les dimensions d’un mur doivent être supérieures à zéro.',
  '{opening} does not fit on its host wall. Move it or change the wall edit.':
    '{opening} ne tient pas dans son mur. Déplacez-la ou changez la modification du mur.',
  "The opening's sill and height must fit within its wall's height.":
    'L’allège et la hauteur de l’ouverture doivent tenir dans la hauteur de son mur.',
  'Two openings overlap on this wall.': 'Deux ouvertures se chevauchent sur ce mur.',
  '{beam} does not fit on its wall. Shorten or move it.':
    '{beam} ne tient pas dans son mur. Raccourcissez-la ou déplacez-la.',
  'Columns and beams must stay inside their room, with sizes above zero.':
    'Les poteaux et les poutres doivent rester dans leur pièce, avec des dimensions supérieures à zéro.',
  'The rooms would overlap.': 'Les pièces se chevaucheraient.',
  // opening-edits.js
  '{opening} does not fit. Move it or shorten it.':
    '{opening} ne tient pas. Déplacez-la ou raccourcissez-la.',
  '{opening} does not fit. Move it or reduce its width.':
    '{opening} ne tient pas. Déplacez-la ou réduisez sa largeur.',
  'The opening does not fit. Move it or change the wall edit.':
    'L’ouverture ne tient pas. Déplacez-la ou changez la modification du mur.',
  'Move the opening before changing this boundary.':
    'Déplacez l’ouverture avant de modifier cette limite.',
  'The affected openings changed. Review this edit again.':
    'Les ouvertures concernées ont changé. Vérifiez à nouveau cette modification.',
  'This edit cuts through {opening}. Keep the previous layout, or confirm this position and remove the opening.':
    'Cette modification coupe {opening}. Gardez la disposition précédente, ou confirmez cette position et supprimez l’ouverture.',
  'This edit cuts through {openings}. Keep the previous layout, or confirm this position and remove these openings.':
    'Cette modification coupe {openings}. Gardez la disposition précédente, ou confirmez cette position et supprimez ces ouvertures.',
  // opening-operations.js
  'The ring beam spans its whole wall.': 'Le chaînage couvre tout son mur.',
  'The lintel band spans its whole wall.': 'Le bandeau de linteau couvre tout son mur.',
  'The sill band spans its whole wall.': 'Le bandeau d’allège couvre tout son mur.',
  '{beam} would stand above its wall.': '{beam} dépasserait le haut de son mur.',
  '{beam} would go below the floor.': '{beam} passerait sous le sol.',
  "The ring beam's top is its wall's top: change its depth instead.":
    'Le dessus du chaînage est le haut de son mur : modifiez plutôt sa hauteur.',
  // plan-problems.js
  "{band}'s top ({top}) is above its wall's height ({height}).":
    'Le dessus de {band} ({top}) dépasse la hauteur de son mur ({height}).',
  "{band}'s underside ({underside}) is below the floor.":
    'La sous-face de {band} ({underside}) est sous le sol.',
  "{opening}'s head ({head}) is above {band}'s underside ({underside}).":
    'Le haut de {opening} ({head}) est au-dessus de la sous-face de {band} ({underside}).',
  "{opening}'s sill ({sill}) is below {band}'s top ({top}).":
    'L’allège de {opening} ({sill}) est sous le dessus de {band} ({top}).',
  "{lower}'s top ({top}) is above {upper}'s underside ({underside}).":
    'Le dessus de {lower} ({top}) est au-dessus de la sous-face de {upper} ({underside}).',
  // property-edits.js
  'This wall has no outside surface: other walls cover it.':
    'Ce mur n’a pas de face extérieure : d’autres murs la couvrent.',
  // room-contents.js
  'Column {name} would leave its room.': 'Le poteau {name} sortirait de sa pièce.',
  'Column {name} would overlap column {other}.':
    'Le poteau {name} chevaucherait le poteau {other}.',
  'Column {name} would overlap another column.': 'Le poteau {name} chevaucherait un autre poteau.',
  'Column {name} would overlap {opening}.': 'Le poteau {name} chevaucherait {opening}.',
  'Column {name} would overlap an opening.': 'Le poteau {name} chevaucherait une ouverture.',
  'Wall {name} would leave its room.': 'Le mur {name} sortirait de sa pièce.',
  'A wall would leave its room.': 'Un mur sortirait de sa pièce.',
  'Wall {name} would be too short.': 'Le mur {name} serait trop court.',
  'A wall would be too short.': 'Un mur serait trop court.',
  // session.js
  'This building plan is read-only.': 'Ce plan est en lecture seule.',
  'The plan changed after this preview. Try the edit again.':
    'Le plan a changé après cet aperçu. Refaites la modification.',
  'Save or cancel the entry open inside this one first.':
    'Enregistrez ou annulez d’abord la fiche ouverte dans celle-ci.',
  'A later edit depends on this entry. Undo it before cancelling.':
    'Une modification ultérieure dépend de cette fiche. Défaites-la d’abord.',
  // wall-beam-placement.js
  '{mover} would run into {other}.': '{mover} heurterait {other}.',
  // wall-merge.js
  'These walls have different answers. Make them the same, then join them.':
    'Ces murs ont des réponses différentes. Harmonisez-les, puis joignez les murs.',
  'These walls have entries of their own. Remove them or make them the same, then join them.':
    'Ces murs ont leurs propres fiches. Supprimez-les ou harmonisez-les, puis joignez les murs.',
  'These walls take their values from different places. Make them the same, then join them.':
    'Ces murs prennent leurs valeurs de sources différentes. Harmonisez-les, puis joignez les murs.',
  'Choose one value, then join the walls.': 'Choisissez une valeur, puis joignez les murs.',
  // wall-sides.js
  'This side of the wall has different answers. Make them the same first.':
    'Cette face du mur a des réponses différentes. Harmonisez-les d’abord.',
  'This side of the wall has entries of its own. Remove them or make them the same, then join it.':
    'Cette face du mur a ses propres fiches. Supprimez-les ou harmonisez-les, puis joignez-la.',
});
