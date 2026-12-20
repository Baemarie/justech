import assert from 'node:assert/strict';
import test from 'node:test';
import { createState } from '../src/state.js';
import { handleMessagesUpsert } from '../src/whatsapp/messageHandler.js';
import { rememberSentMessage } from '../src/whatsapp/outgoing.js';

const silent = { info() {}, warn() {}, error() {}, debug() {} };
const OWNER = '999@s.whatsapp.net';
const GROUP = 'groupe@g.us';
const SENDER = '123@s.whatsapp.net';

function createHarness({ state = createState(), cached = null } = {}) {
  const sent = [];
  const interactions = [];
  const cache = new Map();
  if (cached) cache.set(cached.question, cached.answer);

  const sock = {
    user: { id: '999:4@s.whatsapp.net' },
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      return {};
    },
  };

  const gemini = {
    quizCalls: 0,
    animeCalls: 0,
    imageCalls: 0,
    async answerQuiz() {
      this.quizCalls += 1;
      return 'Minato';
    },
    async identifyAnime() {
      this.animeCalls += 1;
      return 'OP - Bleach';
    },
    async identifyImage() {
      this.imageCalls += 1;
      return 'Shinra Kusakabe';
    },
  };

  const acr = {
    isConfigured: true,
    async recognize() {
      return { title: 'Blue Bird', artist: 'Ikimonogakari', album: '', score: 90 };
    },
  };

  const db = {
    async getCachedAnswer(question) {
      return cache.get(question) || null;
    },
    async setCachedAnswer(question, answer) {
      cache.set(question, answer);
    },
    async saveInteraction(document) {
      interactions.push(document);
    },
  };

  const downloader = async () => Buffer.from('média');
  const payload = (messages) => ({ type: 'notify', messages });

  async function run(messages) {
    await handleMessagesUpsert({
      sock,
      payload: payload(messages),
      state,
      logger: silent,
      db,
      gemini,
      acr,
      downloader,
    });
  }

  return { state, sock, sent, interactions, cache, gemini, acr, db, downloader, run };
}

function textMessage(text, { key = {}, ...extra } = {}) {
  return {
    ...extra,
    key: { remoteJid: GROUP, participant: SENDER, id: 'msg-1', ...key },
    message: { conversation: text },
  };
}

function audioMessage() {
  return {
    key: { remoteJid: GROUP, participant: SENDER, id: 'audio-1' },
    message: { audioMessage: { mimetype: 'audio/ogg' } },
  };
}

function imageMessage(caption) {
  return {
    key: { remoteJid: GROUP, participant: SENDER, id: 'image-1' },
    message: { imageMessage: { mimetype: 'image/jpeg', caption } },
  };
}

test('exécute .nexton uniquement depuis le compte propriétaire', async () => {
  const harness = createHarness();
  await harness.run([textMessage('.nexton', { key: { fromMe: true } })]);

  assert.equal(harness.state.quiz, true);
  assert.equal(harness.sent[0].content.text, 'UwU');
  assert.deepEqual(harness.sent[1].content.react.text, '✅');
});

test('reconnaît le propriétaire via l’identifiant du socket', async () => {
  const harness = createHarness();
  await harness.run([
    {
      key: { remoteJid: GROUP, participant: OWNER, id: 'owner-1' },
      message: { conversation: '.menu' },
    },
  ]);
  assert.equal(harness.sent.length, 1);
  assert.ok(harness.sent[0].content.text.startsWith('📚 Menu des commandes'));
});

test('ignore les commandes envoyées par une autre personne', async () => {
  const harness = createHarness();
  await harness.run([textMessage('.nexton')]);
  assert.equal(harness.state.quiz, false);
  assert.equal(harness.sent.length, 0);
});

test('ignore un message média seul du propriétaire', async () => {
  const harness = createHarness();
  await harness.run([
    {
      key: { remoteJid: GROUP, fromMe: true, id: 'owner-media' },
      message: { imageMessage: { mimetype: 'image/jpeg' } },
    },
  ]);
  assert.equal(harness.sent.length, 0);
});

test('traite le quiz reconnu et enregistre la réponse', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  await harness.run([textMessage('🔲 *Naruto*\nQui est le père de Naruto ?')]);

  assert.equal(harness.gemini.quizCalls, 1);
  assert.equal(harness.sent[0].content.text, 'Minato');
  assert.equal(harness.interactions[0].type, 'anime_manga');
  assert.equal(harness.interactions[0].anime, 'Naruto');
  assert.equal(harness.cache.get('Qui est le père de Naruto ?'), 'Minato');
});

test('utilise une réponse locale sans appeler Gemini', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  await harness.run([textMessage('1. Quel est le fruit de Doru Doru no Mi ?')]);

  assert.equal(harness.gemini.quizCalls, 0);
  assert.equal(harness.sent[0].content.text, 'Mr. 3 (Galdino)');
});

test('utilise le cache avant Gemini', async () => {
  const harness = createHarness({
    cached: { question: 'Qui est le père de Luffy ?', answer: 'Dragon' },
  });
  harness.state.quiz = true;
  await harness.run([textMessage('1. Qui est le père de Luffy ?')]);

  assert.equal(harness.gemini.quizCalls, 0);
  assert.equal(harness.sent[0].content.text, 'Dragon');
});

test('ignore un quiz non reconnu et les messages sans mode actif', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  await harness.run([textMessage('Bonjour tout le monde')]);
  assert.equal(harness.sent.length, 0);

  harness.state.quiz = false;
  await harness.run([textMessage('🔲 *Naruto*\nQui est le père de Naruto ?')]);
  assert.equal(harness.sent.length, 0);
});

test('ignore les messages des autres personnes quand le ciblage est actif', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  harness.state.target = '456@s.whatsapp.net';
  await harness.run([textMessage('1. Qui est le père de Luffy ?')]);

  assert.equal(harness.gemini.quizCalls, 0);
  assert.equal(harness.sent.length, 0);
});

test('traite l’audio avant le quiz et enregistre le résultat en mode discret', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  harness.state.audio = true;
  harness.state.discreet = true;
  await harness.run([audioMessage()]);

  assert.equal(harness.gemini.animeCalls, 1);
  assert.equal(harness.gemini.quizCalls, 0);
  assert.equal(harness.sent.length, 0);
  assert.equal(harness.interactions[0].type, 'audio_anime');
  assert.equal(harness.interactions[0].answer, 'OP - Bleach');
});

test('traite l’image et transmet la consigne', async () => {
  const harness = createHarness();
  harness.state.image = true;
  await harness.run([imageMessage('nom + surnom')]);

  assert.equal(harness.gemini.imageCalls, 1);
  assert.equal(harness.sent[0].content.text, 'Shinra Kusakabe');
  assert.equal(harness.interactions[0].type, 'image_id');
  assert.equal(harness.interactions[0].question, 'nom + surnom');
});

test('en mode discret, n’envoie ni n’enregistre les réponses de quiz', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  harness.state.discreet = true;
  await harness.run([textMessage('1. Qui est le père de Luffy ?')]);

  assert.equal(harness.gemini.quizCalls, 1);
  assert.equal(harness.sent.length, 0);
  assert.equal(harness.interactions.length, 0);
  assert.equal(harness.cache.size, 0);
});

test('ignore un quiz envoyé par le compte du bot lui-même', async () => {
  const harness = createHarness();
  harness.state.quiz = true;
  await harness.run([
    textMessage('1. Qui est le père de Luffy ?', { key: { fromMe: true } }),
  ]);
  assert.equal(harness.gemini.quizCalls, 0);
});

test('ignore l’écho d’un message envoyé par le bot, même s’il ressemble à une commande', async () => {
  const harness = createHarness();
  rememberSentMessage({ key: { id: 'echo-1' } });
  await harness.run([
    {
      key: { remoteJid: GROUP, fromMe: true, id: 'echo-1' },
      message: { conversation: '.nexton' },
    },
  ]);
  assert.equal(harness.state.quiz, false);
  assert.equal(harness.sent.length, 0);
});
