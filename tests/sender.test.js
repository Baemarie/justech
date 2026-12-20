import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAnswer, sendAnswer, sendReaction } from '../src/whatsapp/sender.js';

test('conserve exactement Nx', () => {
  assert.equal(formatAnswer('Nx'), 'Nx');
  assert.equal(formatAnswer('  Nx  '), 'Nx');
  assert.equal(formatAnswer('Nx.'), 'Nx');
});

test('retire les espaces et le point final', () => {
  assert.equal(formatAnswer('  Naruto.  '), 'Naruto');
  assert.equal(formatAnswer('Monkey D. Luffy.'), 'Monkey D. Luffy');
  assert.equal(formatAnswer('Un faux nom et une fausse adresse。'), 'Un faux nom et une fausse adresse');
});

test('limite la réponse à 4 000 caractères', () => {
  const result = formatAnswer('a'.repeat(5000));
  assert.equal(result.length, 4000);
});

test('retourne Nx pour une entrée vide ou invalide', () => {
  assert.equal(formatAnswer('   '), 'Nx');
  assert.equal(formatAnswer('.'), 'Nx');
  assert.equal(formatAnswer(null), 'Nx');
  assert.equal(formatAnswer(42), 'Nx');
});

test('réessaie sans citation après un échec', async () => {
  const calls = [];
  const sock = {
    async sendMessage(chatId, content, options) {
      calls.push({ chatId, content, options });
      if (calls.length === 1) throw new Error('échec simulé');
    },
  };
  const sent = await sendAnswer(sock, 'chat@s.whatsapp.net', { key: { id: '1' } }, 'Luffy.', {
    logger: { warn() {}, error() {}, info() {} },
    sleep: async () => {},
  });
  assert.equal(sent, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].content.text, 'Luffy');
  assert.ok(calls[0].options.quoted);
  assert.equal(calls[1].options, undefined);
});

test('abandonne après trois tentatives', async () => {
  let calls = 0;
  const sock = {
    async sendMessage() {
      calls += 1;
      throw new Error('échec simulé');
    },
  };
  const sent = await sendAnswer(sock, 'chat@s.whatsapp.net', null, 'Nx', {
    logger: { warn() {}, error() {}, info() {} },
    sleep: async () => {},
  });
  assert.equal(sent, false);
  assert.equal(calls, 3);
});

test('envoie et signale les réactions', async () => {
  const calls = [];
  const sock = {
    async sendMessage(chatId, content) {
      calls.push({ chatId, content });
    },
  };
  assert.equal(await sendReaction(sock, 'chat', { id: '1' }, '✅', { logger: { warn() {} } }), true);
  assert.deepEqual(calls[0].content, { react: { text: '✅', key: { id: '1' } } });

  const failing = { async sendMessage() { throw new Error('non'); } };
  assert.equal(await sendReaction(failing, 'chat', { id: '1' }, '❌', { logger: { warn() {} } }), false);
});
