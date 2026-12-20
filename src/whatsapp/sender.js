import { rememberSentMessage } from './outgoing.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Conserve Nx exactement, retire les espaces et le point final, limite à
 * 4 000 caractères. Aucun emoji ni commentaire n'est ajouté.
 */
export function formatAnswer(raw) {
  if (typeof raw !== 'string') return 'Nx';

  const trimmed = raw.trim();
  if (trimmed === 'Nx') return 'Nx';

  let text = trimmed.replace(/[.。]+\s*$/u, '').trim();
  if (!text) return 'Nx';
  if (text.length > 4000) text = text.slice(0, 4000).trimEnd();
  return text;
}

/**
 * Première tentative en réponse au message d'origine, puis envoi simple.
 * Trois tentatives au total, avec des délais progressifs.
 */
export async function sendAnswer(
  sock,
  chatId,
  msg,
  raw,
  { logger, attempts = 3, delayMs = 700, sleep = defaultSleep } = {},
) {
  const text = formatAnswer(raw);
  const log = logger || { info() {}, warn() {}, error() {} };

  if (!chatId || typeof sock?.sendMessage !== 'function') {
    log.error('envoi: conversation ou socket indisponible');
    return false;
  }

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const result =
        attempt === 1 && msg
          ? await sock.sendMessage(chatId, { text }, { quoted: msg })
          : await sock.sendMessage(chatId, { text });
      rememberSentMessage(result);
      return true;
    } catch (error) {
      log.warn({ attempt, err: error?.message }, 'envoi: échec de la tentative');
      if (attempt < attempts) await sleep(delayMs * attempt);
    }
  }

  log.error('envoi: réponse abandonnée après plusieurs tentatives');
  return false;
}

export async function sendReaction(sock, chatId, key, emoji, { logger } = {}) {
  const log = logger || { warn() {} };
  try {
    await sock.sendMessage(chatId, { react: { text: emoji, key } });
    return true;
  } catch (error) {
    log.warn({ err: error?.message, emoji }, 'réaction: échec');
    return false;
  }
}
