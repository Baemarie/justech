import { detectQuiz } from '../quiz/detector.js';
import { findLocalAnswer } from '../quiz/localAnswers.js';
import { processAudio } from '../media/audioAnime.js';
import { processImage } from '../media/imageIdentify.js';
import { applyCommand, parseCommand } from './commands.js';
import { isOwnSentMessage } from './outgoing.js';
import {
  extractText,
  findMedia,
  normalizeJid,
  resolveSender,
  samePerson,
} from './messageUtils.js';
import { sendAnswer, sendReaction } from './sender.js';

export async function handleMessagesUpsert({
  sock,
  payload,
  state,
  logger,
  db,
  gemini,
  acr,
  downloader,
}) {
  if (!payload || payload.type !== 'notify' || !Array.isArray(payload.messages)) return;

  for (const msg of payload.messages) {
    try {
      await handleMessage({ sock, msg, state, logger, db, gemini, acr, downloader });
    } catch (error) {
      logger?.error({ err: error?.message }, 'message: erreur non bloquante');
    }
  }
}

async function handleMessage({ sock, msg, state, logger, db, gemini, acr, downloader }) {
  if (!msg?.message) return;

  const chatId = msg.key?.remoteJid;
  if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@broadcast')) return;

  if (isOwnSentMessage(msg.key)) {
    logger?.debug({ id: msg.key?.id }, 'message ignoré: écho d’un message envoyé par le bot');
    return;
  }

  const text = extractText(msg.message);
  const sender = resolveSender(msg);
  const ownId = normalizeJid(sock?.user?.id);
  const fromMe =
    Boolean(msg.key?.fromMe) || Boolean(ownId && sender && samePerson(sender, ownId));

  // Les commandes ne sont reconnues que depuis le compte propriétaire.
  // On vérifie le texte avant tout nettoyage : les médias seuls sont ignorés.
  if (fromMe) {
    if (!text) return;
    const command = parseCommand(text);
    if (!command) return;

    logger?.info({ command: command.name, chat: chatId }, 'commande propriétaire reçue');
    await applyCommand({
      command,
      msg,
      state,
      logger,
      sendAnswer: (value) => sendAnswer(sock, chatId, msg, value, { logger }),
      sendReaction: (emoji) => sendReaction(sock, chatId, msg.key, emoji, { logger }),
    });
    return;
  }

  if (!state?.quiz && !state?.audio && !state?.image) {
    logger?.debug('message ignoré: aucun mode actif');
    return;
  }

  if (state.target && !samePerson(sender, state.target)) {
    logger?.debug({ sender, target: state.target }, 'message ignoré: expéditeur non ciblé');
    return;
  }

  const media = findMedia(msg.message);

  // Ordre imposé : audio, puis image, puis quiz textuel.
  if (state.audio && media?.type === 'audio') {
    await handleAudioMessage({
      sock,
      msg,
      chatId,
      state,
      logger,
      db,
      gemini,
      acr,
      downloader,
    });
    return;
  }

  if (state.image && media?.type === 'image') {
    await handleImageMessage({
      sock,
      msg,
      chatId,
      state,
      logger,
      db,
      gemini,
      downloader,
    });
    return;
  }

  if (!state.quiz) return;
  if (!text) {
    logger?.debug('message ignoré: aucun texte à traiter pour le quiz');
    return;
  }

  const quiz = detectQuiz(text);
  if (!quiz) {
    logger?.debug(
      { preview: text.slice(0, 120) },
      'message ignoré: format de quiz non reconnu',
    );
    return;
  }

  await handleQuizMessage({ sock, msg, chatId, state, logger, db, gemini, quiz });
}

async function handleAudioMessage({
  sock,
  msg,
  chatId,
  state,
  logger,
  db,
  gemini,
  acr,
  downloader,
}) {
  let result;
  try {
    result = await processAudio({ msg, downloader, acr, gemini, logger });
  } catch (error) {
    logger?.error({ err: error?.message }, 'BT: erreur de traitement');
    result = { ok: false, answer: 'Nx', reason: 'error' };
  }

  const answer = result.answer || 'Nx';
  if (state.discreet) {
    logger?.info({ answer, reason: result.reason || null }, 'BT: résultat (mode discret)');
  } else {
    await sendAnswer(sock, chatId, msg, answer, { logger });
  }

  // Les résultats BT sont enregistrés même en mode discret.
  await db?.saveInteraction({
    type: 'audio_anime',
    question: result.match
      ? [result.match.title, result.match.artist].filter(Boolean).join(' - ')
      : '',
    answer,
    sender: resolveSender(msg),
    metadata: result.match || null,
  });
}

async function handleImageMessage({
  sock,
  msg,
  chatId,
  state,
  logger,
  db,
  gemini,
  downloader,
}) {
  const instruction = extractText(msg.message);
  let result;
  try {
    result = await processImage({ msg, instruction, downloader, gemini, logger });
  } catch (error) {
    logger?.error({ err: error?.message }, 'ID: erreur de traitement');
    result = { ok: false, answer: 'Nx', reason: 'error' };
  }

  const answer = result.answer || 'Nx';
  if (state.discreet) {
    logger?.info({ instruction, answer, reason: result.reason || null }, 'ID: résultat (mode discret)');
  } else {
    await sendAnswer(sock, chatId, msg, answer, { logger });
  }

  // Les résultats ID sont enregistrés même en mode discret.
  await db?.saveInteraction({
    type: 'image_id',
    question: instruction || '',
    answer,
    sender: resolveSender(msg),
  });
}

async function handleQuizMessage({ sock, msg, chatId, state, logger, db, gemini, quiz }) {
  logger?.info({ type: quiz.type, question: quiz.question }, 'quiz: question reconnue');

  try {
    const localAnswer = findLocalAnswer(quiz.question);
    let answer = localAnswer;
    let source = 'local';

    if (!answer) {
      const cached = await db?.getCachedAnswer(quiz.question);
      if (cached) {
        answer = cached;
        source = 'cache';
      } else {
        answer = await gemini.answerQuiz({
          question: quiz.question,
          anime: quiz.anime,
          type: quiz.type,
        });
        source = 'gemini';
        if (answer && answer !== 'Nx' && !state.discreet) {
          await db?.setCachedAnswer(quiz.question, answer);
        }
      }
    }

    logger?.info({ source, answer }, 'quiz: réponse obtenue');

    if (state.discreet) {
      logger?.info(
        { question: quiz.question, answer },
        'quiz: réponse en mode discret (non envoyée, non enregistrée)',
      );
      return;
    }

    const sent = await sendAnswer(sock, chatId, msg, answer, { logger });
    if (!sent) logger?.error('quiz: réponse non envoyée');

    await db?.saveInteraction({
      type: quiz.type,
      question: quiz.question,
      answer,
      sender: resolveSender(msg),
      anime: quiz.anime || null,
    });
  } catch (error) {
    logger?.error({ err: error?.message }, 'quiz: erreur de traitement');
    if (!state.discreet) {
      await sendAnswer(sock, chatId, msg, 'Nx', { logger });
    }
  }
}
