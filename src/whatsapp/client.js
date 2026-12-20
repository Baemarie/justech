import * as baileysNamespace from '@whiskeysockets/baileys';

const baileysDefault = baileysNamespace.default;
const pick = (name) => baileysNamespace[name] ?? baileysDefault?.[name];
const makeWASocket = pick('makeWASocket') ?? baileysDefault;
const DisconnectReason = pick('DisconnectReason');
const downloadContentFromMessage = pick('downloadContentFromMessage');
const downloadMediaMessage = pick('downloadMediaMessage');
const fetchLatestBaileysVersion = pick('fetchLatestBaileysVersion');
const useMultiFileAuthState = pick('useMultiFileAuthState');
import qrcode from 'qrcode-terminal';
import { SESSION_DIR } from '../config.js';
import { resetState } from '../state.js';
import { createMediaDownloader } from './mediaDownload.js';
import { handleMessagesUpsert } from './messageHandler.js';

const BASE_RECONNECT_DELAY_MS = 5000;
const MAX_RECONNECT_DELAY_MS = 30000;

/**
 * Ouvre et maintient la connexion WhatsApp du propriétaire.
 * Une seule initialisation peut être en cours à la fois ; les tentatives
 * sont annulées à l'arrêt du processus.
 */
export async function startWhatsApp({ config, logger, state, db, gemini, acr }) {
  let sock = null;
  let reconnectTimer = null;
  let starting = false;
  let shuttingDown = false;
  let reconnectAttempts = 0;

  function cleanupSocket() {
    if (!sock) return;
    try {
      sock.ev.removeAllListeners('connection.update');
      sock.ev.removeAllListeners('messages.upsert');
      sock.ev.removeAllListeners('creds.update');
      sock.end(undefined);
    } catch (error) {
      logger.warn({ err: error?.message }, 'WhatsApp: fermeture du client incomplète');
    }
    sock = null;
  }

  function scheduleReconnect() {
    if (shuttingDown || reconnectTimer) return;

    reconnectAttempts += 1;
    const delay = Math.min(
      BASE_RECONNECT_DELAY_MS * reconnectAttempts,
      MAX_RECONNECT_DELAY_MS,
    );
    logger.info(
      { delay, attempt: reconnectAttempts },
      'WhatsApp: reconnexion programmée',
    );
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect().catch((error) => {
        logger.error({ err: error?.message }, 'WhatsApp: reconnexion échouée');
      });
    }, delay);
  }

  function handleConnectionUpdate(update) {
    const { connection, lastDisconnect, qr } = update || {};

    if (qr) {
      logger.info('WhatsApp: validation de connexion requise');
      try {
        qrcode.generate(qr, { small: true });
      } catch (error) {
        logger.warn({ err: error?.message }, 'WhatsApp: affichage de la validation impossible');
      }
    }

    if (connection === 'open') {
      reconnectAttempts = 0;
      logger.info('WhatsApp: connecté, service prêt');
      return;
    }

    if (connection !== 'close') return;

    const statusCode = lastDisconnect?.error?.output?.statusCode;
    const loggedOut = statusCode === DisconnectReason.loggedOut;
    logger.warn({ statusCode, loggedOut }, 'WhatsApp: connexion fermée');

    resetState(state);
    logger.info('Modes et personne ciblée réinitialisés après déconnexion');

    if (shuttingDown) return;
    if (loggedOut) {
      logger.error(
        'WhatsApp: session invalide, une nouvelle validation depuis le compte est nécessaire',
      );
      return;
    }
    scheduleReconnect();
  }

  async function connect() {
    if (starting || shuttingDown) return;
    starting = true;

    try {
      cleanupSocket();

      const { state: authState, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
      if (shuttingDown) return;

      let version;
      try {
        ({ version } = await fetchLatestBaileysVersion());
      } catch (error) {
        logger.warn(
          { err: error?.message },
          'WhatsApp: version du web client indisponible, utilisation par défaut',
        );
      }
      if (shuttingDown) return;

      logger.info('WhatsApp: initialisation du client');
      const currentSock = makeWASocket({
        ...(version ? { version } : {}),
        auth: authState,
        logger: logger.child({ module: 'baileys' }, { level: 'warn' }),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        browser: ['WhatsApp Quiz Bot', 'Chrome', '1.0.0'],
      });
      sock = currentSock;
      if (shuttingDown) {
        cleanupSocket();
        return;
      }

      const downloader = createMediaDownloader({
        downloadMediaMessage,
        downloadContentFromMessage,
        updateMediaMessage: currentSock.updateMediaMessage
          ? (...args) => currentSock.updateMediaMessage(...args)
          : undefined,
        logger: logger.child({ module: 'media' }),
      });

      currentSock.ev.on('creds.update', saveCreds);
      currentSock.ev.on('connection.update', handleConnectionUpdate);
      currentSock.ev.on('messages.upsert', (payload) => {
        handleMessagesUpsert({
          sock: currentSock,
          payload,
          state,
          logger: logger.child({ module: 'messages' }),
          db,
          gemini,
          acr,
          downloader,
        }).catch((error) => {
          logger.error({ err: error?.message }, 'messages.upsert: erreur non bloquante');
        });
      });
    } catch (error) {
      logger.error({ err: error?.message }, 'WhatsApp: initialisation échouée');
      scheduleReconnect();
    } finally {
      starting = false;
    }
  }

  async function stop() {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('WhatsApp: arrêt demandé');

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
      logger.info('WhatsApp: tentative de reconnexion en attente annulée');
    }

    cleanupSocket();
  }

  logger.info('WhatsApp: démarrage');
  await connect();

  return {
    stop,
    getSocket: () => sock,
  };
}
