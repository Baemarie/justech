import pino from 'pino';

/**
 * Journalisation structurée. Les chemins sensibles sont explicitement masqués
 * au cas où un objet de configuration serait journalisé par erreur.
 */
export function createLogger(config = {}) {
  return pino({
    level: config.logLevel || process.env.LOG_LEVEL || 'info',
    base: { service: 'whatsapp-quiz-bot' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'geminiApiKey',
        '*.geminiApiKey',
        'apiKey',
        '*.apiKey',
        'accessKey',
        '*.accessKey',
        'accessSecret',
        '*.accessSecret',
        'mongoUri',
        '*.mongoUri',
      ],
      censor: '[redacted]',
    },
  });
}
