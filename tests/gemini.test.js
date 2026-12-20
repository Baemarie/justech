import assert from 'node:assert/strict';
import test from 'node:test';
import { createGeminiService, normalizeAnswer } from '../src/ai/gemini.js';

const silent = { info() {}, warn() {}, error() {}, debug() {} };

function response(payload, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    async json() {
      return payload;
    },
  };
}

function textPayload(text) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

test('normalise les réponses du modèle', () => {
  assert.equal(normalizeAnswer('  "Naruto."  '), 'Naruto');
  assert.equal(normalizeAnswer('Réponse : "Luffy."'), 'Luffy');
  assert.equal(normalizeAnswer('« Naruto ».'), 'Naruto');
  assert.equal(normalizeAnswer('Monkey D. Luffy.'), 'Monkey D. Luffy');
  assert.equal(normalizeAnswer('Nx'), 'Nx');
  assert.equal(normalizeAnswer('Nx.'), 'Nx');
  assert.equal(normalizeAnswer('Je ne sais pas'), 'Nx');
  assert.equal(normalizeAnswer('Je ne suis pas certaine'), 'Nx');
  assert.equal(normalizeAnswer('Pas mentionné dans le manga'), 'Nx');
  assert.equal(normalizeAnswer('Introuvable'), 'Nx');
  assert.equal(normalizeAnswer(''), 'Nx');
  assert.equal(normalizeAnswer(null), 'Nx');
});

test('retourne Nx sans clé API, sans appeler le réseau', async () => {
  let called = false;
  const service = createGeminiService(
    { geminiApiKey: '', geminiModel: 'gemini-test' },
    {
      logger: silent,
      fetchImpl: async () => {
        called = true;
        return response(textPayload('Naruto'));
      },
    },
  );

  assert.equal(service.isConfigured, false);
  assert.equal(await service.answerQuiz({ question: 'Qui ?' }), 'Nx');
  assert.equal(called, false);
});

test('envoie une consigne stricte et normalise la réponse', async () => {
  let captured;
  const service = createGeminiService(
    { geminiApiKey: 'clé-test', geminiModel: 'gemini-test' },
    {
      logger: silent,
      fetchImpl: async (url, options) => {
        captured = { url, options, body: JSON.parse(options.body) };
        return response(textPayload('Naruto.'));
      },
    },
  );

  const answer = await service.answerQuiz({
    question: 'Qui est le père de Naruto ?',
    anime: 'Naruto',
    type: 'anime_manga',
  });

  assert.equal(answer, 'Naruto');
  assert.ok(captured.url.endsWith('/models/gemini-test:generateContent'));
  assert.equal(captured.options.headers['x-goog-api-key'], 'clé-test');
  assert.equal(captured.body.generationConfig.temperature, 0.2);
  assert.ok(captured.body.generationConfig.maxOutputTokens <= 80);
  assert.equal(captured.body.tools, undefined);
  assert.ok(captured.body.systemInstruction.parts[0].text.includes('Nx'));
  assert.ok(
    captured.body.contents[0].parts[0].text.includes(
      'Anime ou manga de référence : Naruto',
    ),
  );
});

test('transmet l’image et la consigne à Gemini', async () => {
  let captured;
  const service = createGeminiService(
    { geminiApiKey: 'clé-test', geminiModel: 'gemini-test' },
    {
      logger: silent,
      fetchImpl: async (url, options) => {
        captured = JSON.parse(options.body);
        return response(textPayload('Shinra Kusakabe'));
      },
    },
  );

  const answer = await service.identifyImage({
    buffer: Buffer.from('image-bytes'),
    mimetype: 'image/png',
    instruction: 'nom + surnom',
  });

  assert.equal(answer, 'Shinra Kusakabe');
  const parts = captured.contents[0].parts;
  assert.equal(parts[0].inlineData.mimeType, 'image/png');
  assert.equal(parts[0].inlineData.data, Buffer.from('image-bytes').toString('base64'));
  assert.ok(parts[1].text.includes('nom + surnom'));
});

test('retourne Nx sur erreur HTTP, réponse vide ou exception', async () => {
  const httpError = createGeminiService(
    { geminiApiKey: 'clé-test', geminiModel: 'gemini-test' },
    { logger: silent, fetchImpl: async () => response(null, { ok: false, status: 500 }) },
  );
  assert.equal(await httpError.answerQuiz({ question: 'Qui ?' }), 'Nx');

  const empty = createGeminiService(
    { geminiApiKey: 'clé-test', geminiModel: 'gemini-test' },
    { logger: silent, fetchImpl: async () => response({ candidates: [] }) },
  );
  assert.equal(await empty.answerQuiz({ question: 'Qui ?' }), 'Nx');

  const throwing = createGeminiService(
    { geminiApiKey: 'clé-test', geminiModel: 'gemini-test' },
    {
      logger: silent,
      fetchImpl: async () => {
        throw new Error('réseau indisponible');
      },
    },
  );
  assert.equal(await throwing.identifyAnime({ title: 'Test' }), 'Nx');
});
