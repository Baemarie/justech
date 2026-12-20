import assert from 'node:assert/strict';
import test from 'node:test';
import { createMediaDownloader } from '../src/whatsapp/mediaDownload.js';

const silent = { info() {}, warn() {}, error() {}, debug() {} };
const audioMessage = {
  message: { audioMessage: { mimetype: 'audio/ogg', url: 'https://example.test/a' } },
};

function streamOf(...chunks) {
  return (async function* generate() {
    for (const chunk of chunks) yield Buffer.from(chunk);
  })();
}

test('télécharge d’abord par la méthode directe', async () => {
  let usualCalls = 0;
  const downloader = createMediaDownloader({
    downloadContentFromMessage: async () => streamOf('direct'),
    downloadMediaMessage: async () => {
      usualCalls += 1;
      return Buffer.from('usual');
    },
    logger: silent,
    sleep: async () => {},
  });

  assert.deepEqual(await downloader(audioMessage), Buffer.from('direct'));
  assert.equal(usualCalls, 0);
});

test('bascule vers la méthode habituelle après un échec direct', async () => {
  const sleeps = [];
  const downloader = createMediaDownloader({
    downloadContentFromMessage: async () => {
      throw new Error('direct indisponible');
    },
    downloadMediaMessage: async () => Buffer.from('habituel'),
    logger: silent,
    sleep: async (ms) => sleeps.push(ms),
  });

  assert.deepEqual(await downloader(audioMessage), Buffer.from('habituel'));
  assert.ok(sleeps.includes(400));
});

test('retente après un buffer vide et demande la récupération du média', async () => {
  let usualCalls = 0;
  let updates = 0;
  const downloader = createMediaDownloader({
    downloadContentFromMessage: async () => {
      throw new Error('direct indisponible');
    },
    downloadMediaMessage: async () => {
      usualCalls += 1;
      return usualCalls === 1 ? Buffer.alloc(0) : Buffer.from('ok');
    },
    updateMediaMessage: async () => {
      updates += 1;
    },
    logger: silent,
    sleep: async () => {},
    attempts: 3,
  });

  assert.deepEqual(await downloader(audioMessage), Buffer.from('ok'));
  assert.equal(usualCalls, 2);
  assert.ok(updates >= 1);
});

test('retourne null après l’échec de toutes les tentatives', async () => {
  const errors = [];
  const logger = {
    info() {},
    debug() {},
    warn() {},
    error(...args) {
      errors.push(args);
    },
  };

  const downloader = createMediaDownloader({
    downloadContentFromMessage: async () => {
      throw new Error('direct indisponible');
    },
    downloadMediaMessage: async () => {
      throw new Error('téléchargement impossible');
    },
    updateMediaMessage: async () => {
      throw new Error('récupération impossible');
    },
    logger,
    sleep: async () => {},
    attempts: 2,
  });

  assert.equal(await downloader(audioMessage), null);
  assert.ok(errors.length >= 1);
});

test('ignore un message sans média sans appeler les téléchargements', async () => {
  let calls = 0;
  const downloader = createMediaDownloader({
    downloadContentFromMessage: async () => {
      calls += 1;
      return streamOf('x');
    },
    downloadMediaMessage: async () => {
      calls += 1;
      return Buffer.from('x');
    },
    logger: silent,
    sleep: async () => {},
  });

  assert.equal(await downloader({ message: { conversation: 'texte' } }), null);
  assert.equal(await downloader(null), null);
  assert.equal(calls, 0);
});

test('utilise le type document pour un document audio', async () => {
  let receivedType;
  const downloader = createMediaDownloader({
    downloadContentFromMessage: async (node, type) => {
      receivedType = type;
      return streamOf('doc');
    },
    logger: silent,
    sleep: async () => {},
  });

  const message = {
    message: { documentMessage: { mimetype: 'audio/mpeg', url: 'https://example.test/d' } },
  };
  assert.deepEqual(await downloader(message), Buffer.from('doc'));
  assert.equal(receivedType, 'document');
});
