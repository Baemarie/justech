import crypto from 'node:crypto';

function noop() {}

function cleanHost(host) {
  return String(host || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

function formatArtist(artists) {
  if (!Array.isArray(artists)) return '';
  return artists
    .map((artist) => {
      if (typeof artist === 'string') return artist.trim();
      return typeof artist?.name === 'string' ? artist.name.trim() : '';
    })
    .filter(Boolean)
    .join(', ');
}

function sampleFilename(mimetype) {
  const type = String(mimetype || '').toLowerCase();
  if (type.includes('ogg')) return 'sample.ogg';
  if (type.includes('mpeg') || type.includes('mp3')) return 'sample.mp3';
  if (type.includes('mp4') || type.includes('m4a') || type.includes('aac')) return 'sample.m4a';
  if (type.includes('wav')) return 'sample.wav';
  if (type.includes('webm')) return 'sample.webm';
  return 'sample.bin';
}

/**
 * Client ACRCloud minimal (endpoint /v1/identify, signature HMAC-SHA1).
 * Toute erreur ou absence de configuration renvoie null : aucune réponse
 * n'est inventée et le bot continue de fonctionner.
 */
export function createAcrCloud(config, { logger, fetchImpl = globalThis.fetch } = {}) {
  const acr = config?.acr || {};
  const host = cleanHost(acr.host);
  const enabled = Boolean(host && acr.accessKey && acr.accessSecret);
  const log = logger || { info: noop, warn: noop, error: noop, debug: noop };

  async function recognize(buffer, { timeoutMs = 20000, mimetype = '' } = {}) {
    if (!enabled) {
      log.warn('ACRCloud: service non configuré');
      return null;
    }
    if (!buffer || !buffer.length) {
      log.warn('ACRCloud: audio vide');
      return null;
    }
    if (typeof fetchImpl !== 'function') {
      log.error('ACRCloud: fetch indisponible');
      return null;
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const stringToSign = [
      'POST',
      '/v1/identify',
      acr.accessKey,
      'audio',
      '1',
      timestamp,
    ].join('\n');
    const signature = crypto
      .createHmac('sha1', acr.accessSecret)
      .update(stringToSign)
      .digest('base64');

    const form = new FormData();
    form.append('access_key', acr.accessKey);
    form.append('data_type', 'audio');
    form.append('signature_version', '1');
    form.append('timestamp', timestamp);
    form.append('signature', signature);
    form.append('sample_bytes', String(buffer.length));
    form.append(
      'sample',
      new Blob([buffer], { type: 'application/octet-stream' }),
      sampleFilename(mimetype),
    );

    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined;

    let response;
    try {
      response = await fetchImpl(`https://${host}/v1/identify`, {
        method: 'POST',
        body: form,
        signal,
      });
    } catch (error) {
      log.warn({ err: error?.message }, 'ACRCloud: requête échouée');
      return null;
    }

    if (!response?.ok) {
      log.warn({ status: response?.status }, 'ACRCloud: réponse HTTP en erreur');
      return null;
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      log.warn('ACRCloud: réponse illisible');
      return null;
    }

    if (Number(payload?.status?.code) !== 0) {
      log.warn(
        { code: payload?.status?.code, message: payload?.status?.msg },
        'ACRCloud: piste non reconnue',
      );
      return null;
    }

    const music = payload?.metadata?.music;
    if (!Array.isArray(music) || music.length === 0) {
      log.info('ACRCloud: aucune correspondance');
      return null;
    }

    const best = music[0];
    const result = {
      title: typeof best?.title === 'string' ? best.title.trim() : '',
      artist: formatArtist(best?.artists),
      album: typeof best?.album?.name === 'string' ? best.album.name.trim() : '',
      score: Number(best?.score) || 0,
    };

    log.info(
      { title: result.title, artist: result.artist, score: result.score },
      'ACRCloud: piste reconnue',
    );
    return result;
  }

  return { isConfigured: enabled, recognize };
}
