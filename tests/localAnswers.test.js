import assert from 'node:assert/strict';
import test from 'node:test';
import { findLocalAnswer } from '../src/quiz/localAnswers.js';

test('retrouve chaque réponse locale', () => {
  const cases = [
    ['Quel est le fruit de Doru Doru no Mi ?', 'Mr. 3 (Galdino)'],
    ['Bismarck et Geass, quel est le lien ?', 'Lelouch et C.C.'],
    ['Naomi, Light et son identité ?', 'Un faux nom et une fausse adresse'],
    ['Yami descend de qui ?', 'De la famille royale'],
    ['Bucciarati, Diavolo, qui devait le surveiller ?', 'Narancia'],
    ['Shingen, sa prière et Eizen ?', 'Il a invoqué ses ancêtres'],
    ['Momo et l’Acro-soyeuse ?', 'Par son prénom'],
    ['Sasuke, Suigetsu et Kubikiribocho ?', 'Zabuza Momochi'],
    ['Maria et son pouvoir ?', 'À créer des illusions'],
    ['Ken, Ayato, comment le paralyser ?', 'Il lui a brisé les tendons'],
    ['Thors et Bjorn ?', 'Son manque de technique'],
  ];

  for (const [question, expected] of cases) {
    assert.equal(findLocalAnswer(question), expected, question);
  }
});

test('ignore la casse, les accents et les espaces multiples', () => {
  assert.equal(
    findLocalAnswer('NAOMI   et  LIGHT, quelle IDENTITE ?'),
    'Un faux nom et une fausse adresse',
  );
  assert.equal(
    findLocalAnswer('SHINGEN, la PRIERE, EIZEN'),
    'Il a invoqué ses ancêtres',
  );
});

test('retourne null sans correspondance', () => {
  assert.equal(findLocalAnswer('Qui est le père de Luffy ?'), null);
  assert.equal(findLocalAnswer(''), null);
  assert.equal(findLocalAnswer(null), null);
});
