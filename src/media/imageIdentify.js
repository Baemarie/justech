import { findMedia } from '../whatsapp/messageUtils.js';

/**
 * Mode ID : télécharge l'image et la transmet à Gemini avec la consigne
 * éventuellement écrite dans le message. Réponse courte ou Nx.
 */
export async function processImage({ msg, instruction, downloader, gemini, logger }) {
  const media = findMedia(msg?.message);
  if (!media || media.type !== 'image') {
    logger?.warn('ID: aucun média image dans le message');
    return { ok: false, answer: 'Nx', reason: 'not_image' };
  }

  logger?.info({ mimetype: media.mimetype || null }, 'ID: image détectée, téléchargement');
  const buffer = await downloader(msg);
  if (!buffer) {
    logger?.error('ID: téléchargement de l’image échoué');
    return { ok: false, answer: 'Nx', reason: 'download_failed' };
  }

  const answer = (await gemini?.identifyImage({
    buffer,
    mimetype: media.mimetype || 'image/jpeg',
    instruction,
  })) || 'Nx';

  logger?.info({ answer }, 'ID: résultat obtenu');
  return { ok: true, answer, media };
}
