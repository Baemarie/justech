import { MongoClient } from 'mongodb';
import { normalizeQuestion } from './normalize.js';

const INTERACTIONS_COLLECTION = 'interactions';
const CACHE_COLLECTION = 'quiz_cache';

function noop() {}

/**
 * MongoDB est facultatif. Toutes les méthodes avalent leurs erreurs après
 * journalisation : une base indisponible ne doit jamais interrompre le bot.
 */
export function createDatabase(config, { logger, MongoClientClass = MongoClient } = {}) {
  const log = logger || { info: noop, warn: noop, error: noop, debug: noop };
  let client = null;
  let database = null;
  let available = false;

  async function connect() {
    if (!config?.mongoUri) {
      log.info('MongoDB non configuré : cache et historique désactivés');
      return false;
    }

    try {
      client = new MongoClientClass(config.mongoUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      });
      await client.connect();
      database = client.db();
      await database.command({ ping: 1 });
      available = true;
      log.info('MongoDB connecté');
      return true;
    } catch (error) {
      available = false;
      database = null;
      log.warn(
        { err: error?.message },
        'MongoDB indisponible : le bot continue sans cache ni enregistrement',
      );
      try {
        await client?.close();
      } catch {
        // La fermeture d'un client déjà invalide ne doit pas remonter.
      }
      client = null;
      return false;
    }
  }

  async function saveInteraction({
    question = '',
    answer = '',
    type = 'unknown',
    sender = null,
    anime = null,
    metadata = null,
  } = {}) {
    if (!available || !database) return false;
    try {
      await database.collection(INTERACTIONS_COLLECTION).insertOne({
        question,
        answer,
        type,
        sender,
        anime,
        metadata,
        createdAt: new Date(),
      });
      return true;
    } catch (error) {
      log.warn({ err: error?.message, type }, 'MongoDB: enregistrement impossible');
      return false;
    }
  }

  async function getCachedAnswer(question) {
    if (!available || !database) return null;
    const key = normalizeQuestion(question);
    if (!key) return null;

    try {
      const document = await database.collection(CACHE_COLLECTION).findOne({ key });
      if (!document || typeof document.answer !== 'string') return null;
      if (document.answer === 'Nx') return null;
      log.debug({ key }, 'MongoDB: réponse trouvée dans le cache');
      return document.answer;
    } catch (error) {
      log.warn({ err: error?.message }, 'MongoDB: lecture du cache impossible');
      return null;
    }
  }

  async function setCachedAnswer(question, answer) {
    if (!available || !database) return false;
    if (typeof answer !== 'string' || !answer || answer === 'Nx') return false;

    const key = normalizeQuestion(question);
    if (!key) return false;

    try {
      await database.collection(CACHE_COLLECTION).updateOne(
        { key },
        {
          $set: {
            key,
            question,
            answer,
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );
      return true;
    } catch (error) {
      log.warn({ err: error?.message }, 'MongoDB: écriture du cache impossible');
      return false;
    }
  }

  async function close() {
    available = false;
    database = null;
    if (!client) return;
    try {
      await client.close();
      log.info('MongoDB fermé');
    } catch (error) {
      log.warn({ err: error?.message }, 'MongoDB: fermeture incomplète');
    } finally {
      client = null;
    }
  }

  return {
    connect,
    close,
    saveInteraction,
    getCachedAnswer,
    setCachedAnswer,
    isAvailable: () => available,
  };
}
