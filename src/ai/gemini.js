import {
  AUDIO_SYSTEM_PROMPT,
  IMAGE_SYSTEM_PROMPT,
  QUIZ_SYSTEM_PROMPT,
  buildAudioUserText,
  buildImageUserText,
  buildQuizUserText,
} from './prompts.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAX_ANSWER_LENGTH = 4000;

const UNCERTAIN_RE =
  /(?:je ne (?:sais|saurais|peux|pourrais|connais) pas|je ne suis pas (?:s[ûu]r(?:e)?|certain(?:e)?)|je n(?:'|e )ai pas (?:l'|la )?information|pas (?:vraiment )?(?:mentionn[ée]|trouv[ée])|pas d'information|non mentionn[ée]|introuvable|impossible [àa] (?:le )?d[ée]terminer|aucune information|i (?:do not|don't) know|not mentioned|cannot (?:be )?determin|unknown|no information)/i;
const STANDALONE_UNCERTAIN_RE =
  /^(?:inconnu(?:e)?|aucune id[ée]e|ind[ée]termin[ée]e?|n\/a|nx)$/i;

function noop() {}

function extractText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
}

/**
 * Nettoie la réponse du modèle :
 * - conserve exactement Nx ;
 * - retire guillemets, préfixe « Réponse : », espaces et point final ;
 * - convertit les formulations d'incertitude en Nx.
 */
export function normalizeAnswer(raw) {
  if (typeof raw !== 'string') return 'Nx';
  let text = raw.replace(/\r/g, ' ').replace(/\n+/g, ' ').trim();
  if (!text) return 'Nx';

  for (let pass = 0; pass < 3; pass += 1) {
    const before = text;
    text = text.replace(/^(?:r[ée]ponse|answer)\s*:\s*/i, '').trim();
    text = text
      .replace(/^["'«»“”‘’\s]+/u, '')
      .replace(/["'«»“”‘’\s]+$/u, '')
      .trim();
    text = text.replace(/[.。]+\s*$/u, '').trim();
    if (text === before) break;
  }

  if (!text) return 'Nx';
  if (text === 'Nx') return 'Nx';
  if (UNCERTAIN_RE.test(text) || STANDALONE_UNCERTAIN_RE.test(text)) return 'Nx';

  return text.slice(0, MAX_ANSWER_LENGTH);
}

export function createGeminiService(config, { logger, fetchImpl = globalThis.fetch } = {}) {
  const apiKey = config?.geminiApiKey || '';
  const model = config?.geminiModel || 'gemini-2.0-flash';
  const enabled = Boolean(apiKey);
  const log = logger || { info: noop, warn: noop, error: noop, debug: noop };

  async function generate({
    system,
    parts,
    temperature = 0.2,
    maxOutputTokens = 64,
    timeoutMs = 30000,
  }) {
    if (!enabled) {
      log.warn('Gemini: clé API absente, réponse Nx');
      return 'Nx';
    }
    if (typeof fetchImpl !== 'function') {
      log.error('Gemini: fetch indisponible, réponse Nx');
      return 'Nx';
    }

    const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined;

    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature, maxOutputTokens },
        }),
        signal,
      });
    } catch (error) {
      log.warn({ err: error?.message }, 'Gemini: requête échouée');
      return 'Nx';
    }

    if (!response?.ok) {
      log.warn({ status: response?.status }, 'Gemini: réponse HTTP en erreur');
      return 'Nx';
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      log.warn('Gemini: réponse illisible');
      return 'Nx';
    }

    const text = extractText(payload);
    if (!text) {
      log.warn('Gemini: réponse vide');
      return 'Nx';
    }

    return normalizeAnswer(text);
  }

  return {
    isConfigured: enabled,
    answerQuiz({ question, anime, type }) {
      return generate({
        system: QUIZ_SYSTEM_PROMPT,
        parts: [{ text: buildQuizUserText({ question, anime, type }) }],
        maxOutputTokens: 64,
      });
    },
    identifyAnime(track) {
      return generate({
        system: AUDIO_SYSTEM_PROMPT,
        parts: [{ text: buildAudioUserText(track || {}) }],
        maxOutputTokens: 80,
      });
    },
    identifyImage({ buffer, mimetype, instruction }) {
      return generate({
        system: IMAGE_SYSTEM_PROMPT,
        parts: [
          {
            inlineData: {
              mimeType: mimetype || 'image/jpeg',
              data: Buffer.from(buffer).toString('base64'),
            },
          },
          { text: buildImageUserText(instruction) },
        ],
        maxOutputTokens: 120,
        timeoutMs: 45000,
      });
    },
  };
}
