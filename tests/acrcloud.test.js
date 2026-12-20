import assert from 'node:assert/strict';
import test from 'node:test';
import { createAcrCloud } from '../src/media/acrcloud.js';

const silent = { info() {}, warn() {}, error() {}, debug() {} };
const configured = {
  acr: {
    host: 'identify-eu-west-1.acrcloud.com',
    accessKey: 'access-test',
    accessSecret: 'secret-test',
  },
};

test('retourne null si ACRCloud n’est pas configuré', async () => {
  let called = false;
  const acr = createAcrCloud(
    { acr: {} },
    {
      logger: silent,
      fetchImpl: async () => {
        called = true;
        return { ok: true, async json() { return {}; } };
      },
    },
  );

  assert.equal(acr.isConfigured, false);
  assert.equal(await acr.recognize(Buffer.from('audio')), null);
  assert.equal(called, false);
});

test('reconnaît une piste et transmet la signature', async () => {
  let captured;
  const acr = createAcrCloud(configured, {
    logger: silent,
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return {
        ok: true,
        async json() {
          return {
            status: { code: 0, msg: 'Success' },
            metadata: {
              music: [
                {
                  title: 'Blue Bird',
                  artists: [{ name: 'Ikimonogakari' }],
                  album: { name: 'Bleach Best Tunes' },
                  score: 92,
                },
              ],
            },
          };
        },
      };
    },
  });

  assert.equal(acr.isConfigured, true);
  const result = await acr.recognize(Buffer.from('audio'), { mimetype: 'audio/ogg' });
  assert.deepEqual(result, {
    title: 'Blue Bird',
    artist: 'Ikimonogakari',
    album: 'Bleach Best Tunes',
    score: 92,
  });
  assert.equal(captured.url, 'https://identify-eu-west-1.acrcloud.com/v1/identify');
  assert.equal(captured.options.method, 'POST');
  assert.ok(captured.options.body instanceof FormData);
  assert.equal(captured.options.body.get('access_key'), 'access-test');
  assert.equal(captured.options.body.get('data_type'), 'audio');
  assert.ok(captured.options.body.get('signature'));
  assert.equal(captured.options.body.get('sample').name, 'sample.ogg');
});

test('retourne null si la piste n’est pas reconnue ou si l’API échoue', async () => {
  const notFound = createAcrCloud(configured, {
    logger: silent,
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return { status: { code: 1001, msg: 'No result' } };
      },
    }),
  });
  assert.equal(await notFound.recognize(Buffer.from('audio')), null);

  const httpError = createAcrCloud(configured, {
    logger: silent,
    fetchImpl: async () => ({ ok: false, status: 500 }),
  });
  assert.equal(await httpError.recognize(Buffer.from('audio')), null);

  const throwing = createAcrCloud(configured, {
    logger: silent,
    fetchImpl: async () => {
      throw new Error('réseau');
    },
  });
  assert.equal(await throwing.recognize(Buffer.from('audio')), null);
});
