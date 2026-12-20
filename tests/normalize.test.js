import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeQuestion } from '../src/db/normalize.js';

test('normalise la casse, les espaces et les décorations', () => {
  assert.equal(
    normalizeQuestion('  **Qui   est   LUFFY ?**  '),
    'qui est luffy ?',
  );
  assert.equal(normalizeQuestion('❓ « Quel est ton nom ? »'), 'quel est ton nom ?');
  assert.equal(normalizeQuestion('Question #1 :   Test'), 'question 1 : test');
});

test('conserve les accents pour distinguer les questions', () => {
  assert.equal(normalizeQuestion('Où est Éren ?'), 'où est éren ?');
});

test('retourne une chaîne vide pour une entrée invalide', () => {
  assert.equal(normalizeQuestion(null), '');
  assert.equal(normalizeQuestion(undefined), '');
  assert.equal(normalizeQuestion(12), '');
});
