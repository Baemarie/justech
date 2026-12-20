const DEFAULT_GEMINI_MODEL = 'gemini-2.0-flash';

export const SESSION_DIR = 'auth_info_baileys';

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function firstNonEmpty(...values) {
  for (const value of values) {
    const cleaned = clean(value);
    if (cleaned) return cleaned;
  }
  return '';
}

/**
 * Charge toute la configuration depuis l'environnement.
 * Aucun secret n'est jamais journalisé : `summarizeConfig` ne renvoie que des booléens.
 */
export function loadConfig(env = process.env) {
  return {
    geminiApiKey: firstNonEmpty(env.GOOGLE_API_KEY, env.GEMINI_API_KEY),
    geminiModel: clean(env.GEMINI_MODEL) || DEFAULT_GEMINI_MODEL,
    mongoUri: clean(env.MONGODB_URI),
    acr: {
      host: clean(env.ACR_HOST),
      accessKey: clean(env.ACR_ACCESS_KEY),
      accessSecret: clean(env.ACR_ACCESS_SECRET),
    },
    logLevel: clean(env.LOG_LEVEL) || 'info',
  };
}

export function summarizeConfig(config) {
  return {
    geminiConfigured: Boolean(config?.geminiApiKey),
    geminiModel: config?.geminiModel || DEFAULT_GEMINI_MODEL,
    mongodbConfigured: Boolean(config?.mongoUri),
    acrConfigured: Boolean(
      config?.acr?.host && config?.acr?.accessKey && config?.acr?.accessSecret,
    ),
  };
}
