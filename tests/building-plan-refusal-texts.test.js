import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import {
  ENGLISH_ONLY_FILES,
  ENGLISH_ONLY_MESSAGES,
  REFUSAL_TEXTS,
} from '../src/building-plan/refusal-texts.js';
import { buildingPlanTranslator } from '../src/building-plan/presentation.js';
import { REFUSAL_PART_WORDS } from '../src/building-plan/refusal-words.js';

// The refusals unit (aligned 2026-12-16): every sentence core's plan code can show a person (a
// refusal, a problem, a note) has fr, it and es, keyed by its English with {placeholders} as the
// questions' are (G33); integrator errors (a malformed snapshot or record, an unknown operation,
// an editor scope) stay English, like a TypeError, and are listed. A new sentence is one or the
// other: this test reads every string in `src/building-plan/`.

const LANGUAGES = ['fr', 'it', 'es'];
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const ROOT = fileURLToPath(new URL('../src/building-plan/', import.meta.url));
// The tables themselves, and the question builders (their own test, G33).
const TABLES = /(^|\/)(presentation[^/]*|question[^/]*|refusal-texts[^/]*)\.js$/;
// The canvas's and the panels' own texts, for the people using a plan: English until the
// localization phase gives them their catalog (form0-react's analyses/localization.md). Not
// `ENGLISH_ONLY_FILES`, whose sentences stay English.
const NOT_YET_TRANSLATED = ['canvas/plan-text.js'];
// A sentence: a capital or a part first, a stop last ("{opening} crosses this wall edit. …").
const SENTENCE = /^[A-Z{][^]*[.!?]$/;

function sources() {
  const files = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.js')) files.push(relative(ROOT, path));
    }
  })(ROOT);
  return files.filter((file) => !TABLES.test(file));
}

/** Each string of a file: literals, and template literals as written (`${…}` for each part). */
function strings(file) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  const found = [];
  (function visit(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Literal' && typeof node.value === 'string')
      found.push({ value: node.value, built: false });
    if (node.type === 'TemplateLiteral')
      found.push({
        value: node.quasis.map((quasi) => quasi.value.cooked).join('${…}'),
        built: node.expressions.length > 0,
      });
    for (const child of Object.values(node))
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child.type === 'string') visit(child);
  })(acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' }));
  return found;
}

const translators = LANGUAGES.map((language) => buildingPlanTranslator(language));
const translated = (text) => translators.every((t) => t(text) !== text);

test('every refusal sentence has fr, it and es, each with the same placeholders', () => {
  const english = Object.keys(REFUSAL_TEXTS.fr).sort();
  assert.ok(english.length > 100, 'the table holds the refusals’ sentences');
  for (const language of LANGUAGES) {
    assert.deepEqual(Object.keys(REFUSAL_TEXTS[language]).sort(), english, language);
    for (const key of english) {
      const text = REFUSAL_TEXTS[language][key];
      assert.ok(text.trim(), `${language}: ${key}`);
      assert.deepEqual(placeholders(text), placeholders(key), `${language}: ${key}`);
    }
  }
});

test('every sentence in the plan code is translated or English only, written out whole', () => {
  const missing = [];
  for (const file of sources()) {
    if (ENGLISH_ONLY_FILES.includes(file) || NOT_YET_TRANSLATED.includes(file)) continue;
    for (const { value, built } of strings(file)) {
      if (!SENTENCE.test(value.trim()) || !value.includes(' ')) continue;
      // A sentence built at run time could not be checked, nor translated.
      if (built) missing.push(`${file}: built at run time: ${value}`);
      else if (!ENGLISH_ONLY_MESSAGES.includes(value) && !translated(value))
        missing.push(`${file}: ${value}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the words a refusal names its parts with have fr, it and es', () => {
  for (const word of REFUSAL_PART_WORDS)
    assert.ok(translated(word), `${word}: in the plan's translations`);
});

test('the refusal table holds no sentence the code never says, and no English-only one', () => {
  const said = new Set(sources().flatMap((file) => strings(file).map(({ value }) => value)));
  assert.deepEqual(
    Object.keys(REFUSAL_TEXTS.fr).filter((key) => !said.has(key)),
    [],
    'every key is in the code'
  );
  assert.deepEqual(
    ENGLISH_ONLY_MESSAGES.filter((message) => Object.hasOwn(REFUSAL_TEXTS.fr, message)),
    []
  );
  assert.deepEqual(
    ENGLISH_ONLY_MESSAGES.filter((message) => !said.has(message)),
    [],
    'every English-only message is in the code'
  );
});
