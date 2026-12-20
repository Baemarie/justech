const WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
];

const MEDIA_KEYS = [
  ['audioMessage', 'audio'],
  ['imageMessage', 'image'],
  ['videoMessage', 'video'],
  ['stickerMessage', 'sticker'],
  ['documentMessage', 'document'],
  ['ptvMessage', 'video'],
];

export function unwrapMessage(message) {
  let current = message;
  for (let index = 0; index < 5 && current; index += 1) {
    const wrapper = WRAPPERS.find((key) => current[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current;
}

export function findMedia(message) {
  const content = unwrapMessage(message?.message || message);
  if (!content) return null;

  for (const [key, type] of MEDIA_KEYS) {
    const node = content[key];
    if (!node) continue;

    const mimetype = typeof node.mimetype === 'string' ? node.mimetype : '';
    if (key === 'documentMessage') {
      if (mimetype.startsWith('audio/')) {
        return { type: 'audio', downloadType: 'document', key, node, mimetype };
      }
      if (mimetype.startsWith('image/')) {
        return { type: 'image', downloadType: 'document', key, node, mimetype };
      }
    }

    return {
      type,
      downloadType: type,
      key,
      node,
      mimetype,
    };
  }

  return null;
}

export function extractText(message) {
  const content = unwrapMessage(message?.message || message);
  if (!content) return '';
  return (
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    ''
  );
}

export function getContextInfo(message) {
  const content = unwrapMessage(message?.message || message);
  if (!content) return null;
  return (
    content.extendedTextMessage?.contextInfo ||
    content.imageMessage?.contextInfo ||
    content.videoMessage?.contextInfo ||
    content.documentMessage?.contextInfo ||
    content.audioMessage?.contextInfo ||
    content.stickerMessage?.contextInfo ||
    content.contextInfo ||
    null
  );
}

export function normalizeJid(jid) {
  if (typeof jid !== 'string') return null;
  const trimmed = jid.trim();
  if (!trimmed) return null;
  const at = trimmed.indexOf('@');
  if (at === -1) return trimmed.split(':')[0];
  const user = trimmed.slice(0, at).split(':')[0];
  return `${user}${trimmed.slice(at)}`;
}

export function resolveSender(message) {
  const jid = message?.key?.participant || message?.participant || message?.key?.remoteJid;
  return normalizeJid(jid);
}

export function samePerson(first, second) {
  const a = normalizeJid(first);
  const b = normalizeJid(second);
  if (!a || !b) return false;
  if (a === b) return true;
  const userA = a.split('@')[0];
  const userB = b.split('@')[0];
  return Boolean(userA && userA === userB);
}

function asJid(value) {
  if (typeof value === 'string' && value.trim()) return normalizeJid(value);
  if (value && typeof value === 'object') {
    const nested = value.participant || value.key?.participant || value.sender;
    if (typeof nested === 'string' && nested.trim()) return normalizeJid(nested);
  }
  return null;
}

/**
 * Ordre imposé : personne du message cité, message cité lui-même,
 * premier identifiant de mention, puis liste des mentions.
 */
export function resolveTarget(message) {
  const context = getContextInfo(message);
  if (!context) return null;

  const candidates = [
    context.participant,
    context.quotedMessage,
    Array.isArray(context.mentionedJid) ? context.mentionedJid[0] : undefined,
    Array.isArray(context.mentionedJid) ? context.mentionedJid : undefined,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      for (const item of candidate) {
        const jid = asJid(item);
        if (jid) return jid;
      }
      continue;
    }
    const jid = asJid(candidate);
    if (jid) return jid;
  }

  return null;
}
