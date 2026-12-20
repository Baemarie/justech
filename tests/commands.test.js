import assert from 'node:assert/strict';
import test from 'node:test';
import { MENU_TEXT, applyCommand, parseCommand } from '../src/whatsapp/commands.js';
import { createState } from '../src/state.js';

test('reconnaît toutes les commandes', () => {
  const commands = [
    '.nexton',
    '.nextons',
    '.lesgo',
    '.bien',
    '.bt',
    '.rt',
    '.id',
    '.rd',
    '.menu',
    'next',
    'nx',
  ];
  for (const command of commands) {
    assert.deepEqual(parseCommand(command), { name: command.replace(/^\./u, '') });
  }
});

test('ignore les commandes inconnues et le texte ordinaire', () => {
  assert.equal(parseCommand('.unknown'), null);
  assert.equal(parseCommand('nexton'), null);
  assert.equal(parseCommand('next time'), null);
  assert.equal(parseCommand('Bonjour'), null);
  assert.equal(parseCommand(''), null);
  assert.equal(parseCommand(null), null);
});

test('accepte la casse variable et les espaces', () => {
  assert.deepEqual(parseCommand('  .NextOn  '), { name: 'nexton' });
  assert.deepEqual(parseCommand('NX'), { name: 'nx' });
});

test('affiche le menu exact', () => {
  assert.equal(
    MENU_TEXT,
    [
      '📚 Menu des commandes',
      '.nexton  → Active le mode quiz',
      '.nextons → Désactive le mode quiz',
      '.lesgo   → Active le mode discret',
      '.bien    → Désactive le mode discret',
      '.bt      → Active le mode BT (audio vers anime)',
      '.rt      → Désactive le mode BT',
      '.id      → Active le mode ID (image)',
      '.rd      → Désactive le mode ID',
      'next     → Active le ciblage par réponse ou mention',
      'nx       → Désactive le ciblage',
      '.menu    → Affiche cette aide',
    ].join('\n'),
  );
});

test('applique les interrupteurs de modes et les réactions', async () => {
  const state = createState();
  const reactions = [];
  const answers = [];
  const sendAnswer = async (text) => answers.push(text);
  const sendReaction = async (emoji) => reactions.push(emoji);
  const deps = { state, sendAnswer, sendReaction, logger: { info() {} } };

  await applyCommand({ ...deps, command: { name: 'nexton' } });
  assert.equal(state.quiz, true);
  assert.deepEqual(answers, ['UwU']);
  assert.deepEqual(reactions, ['✅']);

  await applyCommand({ ...deps, command: { name: 'nextons' } });
  assert.equal(state.quiz, false);
  assert.deepEqual(reactions, ['✅', '❌']);

  await applyCommand({ ...deps, command: { name: 'lesgo' } });
  assert.equal(state.discreet, true);
  await applyCommand({ ...deps, command: { name: 'bien' } });
  assert.equal(state.discreet, false);

  await applyCommand({ ...deps, command: { name: 'bt' } });
  assert.equal(state.audio, true);
  await applyCommand({ ...deps, command: { name: 'rt' } });
  assert.equal(state.audio, false);

  await applyCommand({ ...deps, command: { name: 'id' } });
  assert.equal(state.image, true);
  await applyCommand({ ...deps, command: { name: 'rd' } });
  assert.equal(state.image, false);

  assert.equal(reactions.filter((emoji) => emoji === '❤️').length, 6);
});

test('active et désactive le ciblage', async () => {
  const state = createState();
  const deps = {
    state,
    logger: { info() {} },
    sendAnswer: async () => {},
    sendReaction: async () => {},
  };

  await applyCommand({
    ...deps,
    command: { name: 'next' },
    msg: {
      message: {
        extendedTextMessage: {
          text: 'next',
          contextInfo: { participant: '123:4@s.whatsapp.net' },
        },
      },
    },
  });
  assert.equal(state.target, '123@s.whatsapp.net');

  await applyCommand({ ...deps, command: { name: 'nx' } });
  assert.equal(state.target, null);
});

test('ne modifie pas le ciblage si aucune personne n’est identifiée', async () => {
  const state = createState();
  state.target = '999@s.whatsapp.net';
  await applyCommand({
    state,
    command: { name: 'next' },
    msg: { message: { extendedTextMessage: { text: 'next' } } },
    logger: { info() {} },
    sendAnswer: async () => {},
    sendReaction: async () => {},
  });
  assert.equal(state.target, '999@s.whatsapp.net');
});
