import { findMedia } from './messageUtils.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms, label) {
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve(promise);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}: délai dépassé (${ms} ms)`)), ms);
    timer.unref?.();
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Téléchargement tolérant :
 * 1. méthode directe (flux du média) quand elle est disponible ;
 * 2. courte attente, puis méthode habituelle avec plusieurs tentatives ;
 * 3. nouveau téléchargement si le buffer est vide ;
 * 4. méthode de secours ;
 * 5. échec explicite journalisé, sans faire tomber le bot.
 *
 * Les dépendances sont injectables pour permettre les tests hors ligne.
 */
export function createMediaDownloader({
  downloadMediaMessage,
  downloadContentFromMessage,
  updateMediaMessage,
  logger,
  sleep = defaultSleep,
  attempts = 4,
  baseDelayMs = 800,
  timeoutMs = 30000,
  directDelayMs = 400,
} = {}) {
  const log = logger || { info() {}, warn() {}, error() {}, debug() {} };

  return async function downloadMedia(msg) {
    if (!msg?.message) {
      log.debug('média: message sans contenu');
      return null;
    }

    const media = findMedia(msg.message);
    if (!media) {
      log.debug('média: aucun média dans le message');
      return null;
    }

    const hasDirect = typeof downloadContentFromMessage === 'function';
    const downloadType = media.downloadType || media.type;

    if (hasDirect) {
      try {
        const stream = await withTimeout(
          downloadContentFromMessage(media.node, downloadType),
          timeoutMs,
          'média direct',
        );
        const buffer = await withTimeout(
          streamToBuffer(stream),
          timeoutMs,
          'média direct (flux)',
        );
        if (buffer?.length) {
          log.debug({ bytes: buffer.length, type: media.type }, 'média: téléchargé (direct)');
          return buffer;
        }
        log.warn('média: téléchargement direct vide');
      } catch (error) {
        log.warn({ err: error?.message }, 'média: échec du téléchargement direct');
      }
      await sleep(directDelayMs);
    }

    if (typeof downloadMediaMessage !== 'function') {
      log.error('média: aucune méthode de téléchargement disponible');
      return null;
    }

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const buffer = await withTimeout(
          downloadMediaMessage(
            msg,
            'buffer',
            {},
            { logger: log, reuploadRequest: updateMediaMessage },
          ),
          timeoutMs,
          'média',
        );

        if (buffer?.length) {
          log.debug({ bytes: buffer.length, attempt }, 'média: téléchargé');
          return buffer;
        }

        log.warn({ attempt }, 'média: téléchargement vide');
        if (typeof updateMediaMessage === 'function') {
          try {
            await withTimeout(updateMediaMessage(msg), timeoutMs, 'média (récupération)');
          } catch (error) {
            log.warn({ err: error?.message }, 'média: récupération du média échouée');
          }
        }
      } catch (error) {
        log.warn({ attempt, err: error?.message }, 'média: tentative échouée');
      }

      if (attempt < attempts) await sleep(baseDelayMs * attempt);
    }

    if (hasDirect) {
      try {
        const stream = await withTimeout(
          downloadContentFromMessage(media.node, downloadType),
          timeoutMs,
          'média secours',
        );
        const buffer = await withTimeout(
          streamToBuffer(stream),
          timeoutMs,
          'média secours (flux)',
        );
        if (buffer?.length) {
          log.info({ bytes: buffer.length }, 'média: téléchargé (secours)');
          return buffer;
        }
      } catch (error) {
        log.warn({ err: error?.message }, 'média: échec de la méthode de secours');
      }
    }

    log.error({ type: media.type }, 'média: téléchargement définitivement échoué');
    return null;
  };
}
