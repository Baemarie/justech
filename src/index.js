import 'dotenv/config';
import { createAcrCloud } from './media/acrcloud.js';
import { createGeminiService } from './ai/gemini.js';
import { loadConfig, summarizeConfig } from './config.js';
import { createDatabase } from './db/mongo.js';
import { createLogger } from './logger.js';
import { createState } from './state.js';
import { startWhatsApp } from './whatsapp/client.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger(config);

  logger.info({ config: summarizeConfig(config) }, 'Configuration chargée');
  logger.info('Initialisation des modules de traitement, médias, IA et journalisation');

  const state = createState();
  const gemini = createGeminiService(config, {
    logger: logger.child({ module: 'gemini' }),
  });
  const acr = createAcrCloud(config, {
    logger: logger.child({ module: 'acr' }),
  });
  const db = createDatabase(config, {
    logger: logger.child({ module: 'mongo' }),
  });

  await db.connect();

  const whatsapp = await startWhatsApp({
    config,
    logger,
    state,
    db,
    gemini,
    acr,
  });

  let stopping = false;
  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'Arrêt du bot');

    try {
      await whatsapp.stop();
    } catch (error) {
      logger.warn({ err: error?.message }, 'Arrêt: fermeture de WhatsApp incomplète');
    }

    try {
      await db.close();
    } catch (error) {
      logger.warn({ err: error?.message }, 'Arrêt: fermeture de MongoDB incomplète');
    }

    logger.info('Arrêt terminé');
    process.exit(0);
  }

  process.once('SIGINT', () => {
    shutdown('SIGINT').catch((error) => {
      console.error('Arrêt impossible:', error?.message);
      process.exit(1);
    });
  });
  process.once('SIGTERM', () => {
    shutdown('SIGTERM').catch((error) => {
      console.error('Arrêt impossible:', error?.message);
      process.exit(1);
    });
  });

  process.on('unhandledRejection', (reason) => {
    logger.error({ err: String(reason) }, 'Promesse rejetée non gérée');
  });
}

main().catch((error) => {
  console.error('Démarrage impossible:', error?.message);
  process.exit(1);
});
