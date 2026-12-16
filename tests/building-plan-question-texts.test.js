import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { QUESTION_TEXTS } from '../src/building-plan/question-texts.js';
import { BAND_TEXTS } from '../src/building-plan/presentation-band-texts.js';
import { BAND_KINDS } from '../src/schema/building-plan-floors.js';
import {
  bandClashCase,
  bandRemovalCase,
  buttons,
  openingCutCase,
  removedWallCase,
  reviewCase,
  sharedValueCase,
} from './helpers/question-cases.js';

// G33 (aligned 2026-12-16): every plan question (titles, messages, buttons) in the plan's
// language. The builders say whole sentences, keyed by their English with {placeholders}, so each
// language keeps its own grammar; values as the fields show them, with the locale's decimal sign;
// names in the plan's language ("Poutre B#1", "Pièce 1"). Each question is asked here once in
// another language; `building-plan-question-units.test.js` asks them in imperial.

const LANGUAGES = ['fr', 'it', 'es'];
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test('every question sentence has fr, it and es, each with the same placeholders', () => {
  const english = Object.keys(QUESTION_TEXTS.fr).sort();
  assert.ok(english.length > 50, 'the table holds the questions’ sentences');
  for (const language of LANGUAGES) {
    assert.deepEqual(Object.keys(QUESTION_TEXTS[language]).sort(), english, language);
    for (const key of english) {
      const text = QUESTION_TEXTS[language][key];
      assert.ok(text.trim(), `${language}: ${key}`);
      assert.deepEqual(placeholders(text), placeholders(key), `${language}: ${key}`);
    }
  }
});

const SOURCES = new URL('../src/building-plan/', import.meta.url);
const LITERAL = /\bsay\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g;

test('the builders say only sentences of the table, each written out, and the table holds no other', () => {
  const said = new Set();
  const files = readdirSync(SOURCES).filter(
    (name) => /question/.test(name) && !/question-texts/.test(name)
  );
  for (const name of files) {
    const source = readFileSync(new URL(name, SOURCES), 'utf8');
    const calls = source.match(/\bsay\(/g)?.length || 0;
    const literals = [...source.matchAll(LITERAL)].map((match) => match[2].replace(/\\(.)/g, '$1'));
    // A sentence built at run time could not be checked, nor translated.
    assert.equal(literals.length, calls, `${name}: every say() names its sentence`);
    for (const key of literals) {
      assert.ok(Object.hasOwn(QUESTION_TEXTS.fr, key), `${name}: "${key}" is in the table`);
      said.add(key);
    }
  }
  assert.ok(files.includes('question-words.js'));
  assert.deepEqual(
    Object.keys(QUESTION_TEXTS.fr).filter((key) => !said.has(key)),
    [],
    'no sentence in the table goes unsaid'
  );
});

test('every band value a question names has fr, it and es', () => {
  for (const { title } of BAND_KINDS)
    for (const key of ['underside', 'depth', 'width'])
      for (const language of LANGUAGES)
        assert.ok(BAND_TEXTS[language][`${title} ${key}`], `${language}: ${title} ${key}`);
});

test('walls removed, in French: the wall, its answer by the room’s side, the value with a comma', () => {
  const question = removedWallCase({ locale: 'fr' });
  assert.equal(question.title, 'W3 ne fait plus partie du plan');
  assert.equal(
    question.message,
    'Après cette modification, W3 ne fait plus partie du plan. Ses réponses sont supprimées avec le mur : Épaisseur de l’enduit côté Pièce 1 : 15 mm.'
  );
  assert.deepEqual(buttons(question), [
    ['remove-walls', 'W3 supprimé, avec sa valeur 15 mm'],
    ['cancel', 'Garder la disposition précédente'],
  ]);
});

test('choose one value, in Italian: rooms told apart in Italian, the field and values as shown', () => {
  const question = sharedValueCase({ locale: 'it' }, 'wall_height', [2.6, 3]);
  assert.equal(question.title, 'Parete condivisa: scegli un valore');
  assert.equal(
    question.message,
    'La parete W3 è condivisa da Camera da letto (stanza 1) e Camera da letto (stanza 2), che danno valori diversi per Altezza. Scegli quello che vale per questa parete; potrai comunque modificarlo sulla parete in seguito.'
  );
  assert.deepEqual(buttons(question), [
    ['candidate:0', 'Camera da letto (stanza 1): 2,6 m'],
    ['candidate:1', 'Camera da letto (stanza 2): 3 m'],
    ['cancel', 'Annulla la modifica'],
  ]);
});

test('Review wall changes, in Spanish: one value, and a wall made interior', () => {
  const height = reviewCase({ locale: 'es' }, 'height');
  assert.equal(height.title, 'Revisar los cambios de los muros');
  assert.equal(
    height.message,
    'En North, Altura pasa al nuevo valor predeterminado, 2,7 m. Antes: 3 m.'
  );
  assert.deepEqual(buttons(height), [
    ['apply', '2,7 m, nuevo valor predeterminado'],
    ['preserve', '3 m, como antes'],
    ['cancel', 'Cancelar la operación'],
  ]);
  const exposure = reviewCase({ locale: 'es' }, 'exposure');
  assert.equal(
    exposure.message,
    'W8.1 (parte de W8) es ahora un muro interior: Espesor pasa al valor predeterminado de los muros interiores, 200 mm. Antes: 500 mm.'
  );
  assert.deepEqual(buttons(exposure), [
    ['apply', '200 mm, valor interior predeterminado'],
    ['preserve', '500 mm, como antes'],
    ['cancel', 'Cancelar la operación'],
  ]);
});

test('bands with values of their own, in French: the band by its French name', () => {
  const question = bandRemovalCase({ locale: 'fr' });
  assert.equal(question.title, 'Bandeaux avec leurs propres valeurs');
  assert.equal(
    question.message,
    'Bandeau de linteau de W1 a ses propres valeurs (sous-face 2,6 m). Le supprimer quand même ?'
  );
  assert.deepEqual(buttons(question), [
    ['remove', 'Le supprimer'],
    ['cancel', 'Annuler'],
  ]);
});

test('openings in the way, in Italian', () => {
  const question = bandClashCase({ locale: 'it' });
  assert.equal(question.title, 'Aperture in conflitto');
  assert.equal(
    question.message,
    'Questa modifica porta Fascia architravi dentro 1 apertura: Shared door (W3.1).'
  );
  assert.deepEqual(buttons(question), [
    ['fit', 'Adatta le aperture'],
    ['keep', 'Mantienile, le correggerò io'],
    ['cancel', 'Annulla'],
  ]);
});

test('the door cut, in Spanish: the door by its Spanish name', () => {
  const question = openingCutCase({ locale: 'es' });
  assert.equal(question.title, 'Puerta 1 ya no forma parte del plano');
  assert.equal(
    question.message,
    'Tras este cambio, W7 termina antes de Puerta 1, así que Puerta 1 ya no forma parte del plano.'
  );
  assert.deepEqual(buttons(question), [
    ['remove-openings', 'Puerta 1 eliminada'],
    ['cancel', 'Mantener la disposición anterior'],
  ]);
  assert.deepEqual(
    question.focus.marks.map(({ kind, label, state }) => [kind, label, state]),
    [
      ['door', 'Puerta 1', 'removed'],
      ['wall', 'W7', 'kept'],
    ]
  );
});
