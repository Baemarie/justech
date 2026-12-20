import { resolveTarget } from './messageUtils.js';
import { snapshotState } from '../state.js';

export const MENU_TEXT = [
  '📚 Menu des commandes',
  '.nexton  → Active le mode quiz',
  '.nextons → Désactive le mode quiz',
  '.lesgo   → Active le mode discret',
  '.bien    → Désactive le mode discret',
  '.bt      → Active le mode BT (audio vers anime)',
  '.rt      → Désactive le mode BT',
  '.id      → Active le mode ID (image)',
  '.rd      → Désactive le mode ID',
  'next     → Active le ciblage par réponse ou mention',
  'nx       → Désactive le ciblage',
  '.menu    → Affiche cette aide',
].join('\n');

const DOT_COMMANDS = new Set([
  'nexton',
  'nextons',
  'lesgo',
  'bien',
  'bt',
  'rt',
  'id',
  'rd',
  'menu',
]);

/**
 * Reconnaît uniquement les commandes exactes du propriétaire.
 * `next` et `nx` s'écrivent sans point.
 */
export function parseCommand(rawText) {
  if (typeof rawText !== 'string') return null;
  const text = rawText.trim();
  if (!text) return null;

  const lower = text.toLowerCase();
  if (lower === 'next' || lower === 'nx') return { name: lower };
  if (!lower.startsWith('.')) return null;

  const name = lower.slice(1).split(/\s+/u)[0];
  if (!DOT_COMMANDS.has(name)) return null;
  return { name };
}

export async function applyCommand({
  command,
  msg,
  state,
  logger,
  sendAnswer,
  sendReaction,
}) {
  const log = logger || { info() {}, warn() {} };
  const react = typeof sendReaction === 'function' ? sendReaction : async () => false;
  const send = typeof sendAnswer === 'function' ? sendAnswer : async () => false;

  switch (command?.name) {
    case 'nexton':
      state.quiz = true;
      log.info({ modes: snapshotState(state) }, 'commande .nexton reçue');
      await send('UwU');
      await react('✅');
      break;

    case 'nextons':
      state.quiz = false;
      log.info({ modes: snapshotState(state) }, 'commande .nextons reçue');
      await react('❌');
      break;

    case 'lesgo':
      state.discreet = true;
      log.info({ modes: snapshotState(state) }, 'commande .lesgo reçue');
      await react('❤️');
      break;

    case 'bien':
      state.discreet = false;
      log.info({ modes: snapshotState(state) }, 'commande .bien reçue');
      await react('❤️');
      break;

    case 'bt':
      state.audio = true;
      log.info({ modes: snapshotState(state) }, 'commande .bt reçue');
      await react('❤️');
      break;

    case 'rt':
      state.audio = false;
      log.info({ modes: snapshotState(state) }, 'commande .rt reçue');
      await react('❤️');
      break;

    case 'id':
      state.image = true;
      log.info({ modes: snapshotState(state) }, 'commande .id reçue');
      await react('❤️');
      break;

    case 'rd':
      state.image = false;
      log.info({ modes: snapshotState(state) }, 'commande .rd reçue');
      await react('❤️');
      break;

    case 'next': {
      const target = resolveTarget(msg);
      if (target) {
        state.target = target;
        log.info({ target, modes: snapshotState(state) }, 'ciblage activé');
      } else {
        log.info('ciblage non activé: aucune personne identifiée');
      }
      break;
    }

    case 'nx':
      state.target = null;
      log.info({ modes: snapshotState(state) }, 'ciblage désactivé');
      break;

    case 'menu':
      log.info('commande .menu reçue');
      await send(MENU_TEXT);
      break;

    default:
      break;
  }
}
