import { findMedia } from '../whatsapp/messageUtils.js';

/**
 * Mode BT : télécharge l'audio, le fait reconnaître par ACRCloud, puis demande
 * à Gemini l'anime/série associé. Toute étape en échec produit Nx.
 */
export async function processAudio({ msg, downloader, acr, gemini, logger }) {
  const media = findMedia(msg?.message);
  if (!media || media.type !== 'audio') {
    logger?.warn('BT: aucun média audio dans le message');
    return { ok: false, answer: 'Nx', reason: 'not_audio' };
  }

  logger?.info({ mimetype: media.mimetype || null }, 'BT: audio détecté, téléchargement');
  const buffer = await downloader(msg);
  if (!buffer) {
    logger?.error('BT: téléchargement de l’audio échoué');
    return { ok: false, answer: 'Nx', reason: 'download_failed' };
  }

  if (!acr?.isConfigured) {
    logger?.warn('BT: ACRCloud non configuré, aucune réponse inventée');
    return { ok: false, answer: 'Nx', reason: 'acr_not_configured' };
  }

  const match = await acr.recognize(buffer, { mimetype: media.mimetype });
  if (!match) {
    logger?.info('BT: piste non reconnue');
    return { ok: false, answer: 'Nx', reason: 'unrecognized' };
  }

  const answer = (await gemini?.identifyAnime(match)) || 'Nx';
  logger?.info({ answer, track: match.title }, 'BT: résultat obtenu');
  return { ok: true, answer, match };
}
