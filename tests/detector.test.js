import assert from 'node:assert/strict';
import test from 'node:test';
import { detectQuiz } from '../src/quiz/detector.js';

test('reconnaît un en-tête anime et extrait le contexte', () => {
  const result = detectQuiz('🔲 *Naruto*\n**Qui est le père de Naruto ?**');
  assert.deepEqual(result, {
    type: 'anime_manga',
    question: 'Qui est le père de Naruto ?',
    anime: 'Naruto',
  });
});

test('reconnaît un en-tête japonais', () => {
  const result = detectQuiz('🎯 質問 22\nQui a tué le clan Uchiha ?');
  assert.equal(result.type, 'anime_manga');
  assert.equal(result.question, 'Qui a tué le clan Uchiha ?');
});

test('reconnaît les en-têtes 🅀 et ❒', () => {
  const square = detectQuiz('🅀22\nQuel est le vrai nom de Luffy ?');
  assert.equal(square.type, 'anime_manga');
  assert.equal(square.question, 'Quel est le vrai nom de Luffy ?');

  const bracket = detectQuiz('❒ One Piece #22\nQui est le capitaine ?');
  assert.equal(bracket.type, 'anime_manga');
  assert.equal(bracket.question, 'Qui est le capitaine ?');
});

test('reconnaît les principales numérotations', () => {
  const samples = [
    '1- Qui est le père de Luffy ?',
    '1. Qui est le père de Luffy ?',
    '1) Qui est le père de Luffy ?',
    'Q1. Qui est le père de Luffy ?',
    'Question 1 : Qui est le père de Luffy ?',
    '№1 Qui est le père de Luffy ?',
    'N°1 Qui est le père de Luffy ?',
    '**2.** Quel est le nom du bateau de Luffy ?',
    '❓ 3) Qui est le frère de Luffy ?',
  ];

  for (const sample of samples) {
    const result = detectQuiz(sample);
    assert.ok(result, `format non reconnu : ${sample}`);
    assert.equal(result.type, 'general_knowledge');
    assert.ok(result.question.length > 0);
    assert.ok(!result.question.includes('**'));
    assert.ok(!result.question.startsWith('❓'));
  }
});

test('nettoie les guillemets et décorations initiales du texte de question', () => {
  const result = detectQuiz('1. « Qui est le père de Luffy ?');
  assert.equal(result.question, 'Qui est le père de Luffy ?');
});

test('accepte un format générique décoré contenant un signe de question', () => {
  const result = detectQuiz('**Qui est le capitaine de l’équipage ?**');
  assert.equal(result.type, 'general_knowledge');
  assert.equal(result.question, 'Qui est le capitaine de l’équipage ?');
});

test('accepte un format générique décoré contenant un mot interrogatif', () => {
  const result = detectQuiz('❓ Quel est le vrai nom de Luffy');
  assert.equal(result.type, 'general_knowledge');
  assert.equal(result.question, 'Quel est le vrai nom de Luffy');
});

test('rejette un texte ordinaire et les messages non textuels', () => {
  assert.equal(detectQuiz('Qui est le père de Luffy ?'), null);
  assert.equal(detectQuiz('Bonjour tout le monde'), null);
  assert.equal(detectQuiz(''), null);
  assert.equal(detectQuiz(null), null);
  assert.equal(detectQuiz(42), null);
});

test('reconnaît les en-têtes et numérotations décorés supplémentaires', () => {
  const samples = [
    ['*Naruto 12☜*\nQui est le père de Naruto ?', 'anime_manga'],
    ['🪻 *Q3. Quel est le vrai nom de Luffy ?*', 'general_knowledge'],
    ['_*#3• Quelle est la prime de Luffy ?*_', 'general_knowledge'],
    ['Frage 3: Wer ist der Kapitän?', 'general_knowledge'],
    ['Question_3: Qui est le capitaine ?', 'general_knowledge'],
    ['`Q4.` Qui est le frère de Luffy ?', 'general_knowledge'],
  ];

  for (const [sample, type] of samples) {
    const result = detectQuiz(sample);
    assert.ok(result, `format non reconnu : ${sample}`);
    assert.equal(result.type, type);
    assert.ok(result.question.length > 0);
  }
});

test('rejette le motif large sans contenu interrogatif', () => {
  assert.equal(detectQuiz('_*#3• Naruto Uzumaki*_'), null);
});

test('rejette un en-tête sans question', () => {
  assert.equal(detectQuiz('🔲 *Naruto*'), null);
  assert.equal(detectQuiz('🎯 質問 22'), null);
});
