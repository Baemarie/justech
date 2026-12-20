import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractText,
  findMedia,
  getContextInfo,
  normalizeJid,
  resolveSender,
  resolveTarget,
  samePerson,
  unwrapMessage,
} from '../src/whatsapp/messageUtils.js';

test('extrait le texte des différents types de messages', () => {
  assert.equal(extractText({ conversation: 'Bonjour' }), 'Bonjour');
  assert.equal(
    extractText({ extendedTextMessage: { text: 'Question ?' } }),
    'Question ?',
  );
  assert.equal(
    extractText({ imageMessage: { caption: 'Consigne image' } }),
    'Consigne image',
  );
  assert.equal(extractText({ audioMessage: {} }), '');
  assert.equal(extractText(null), '');
});

test('déballe les messages éphémères et vue unique', () => {
  const message = {
    ephemeralMessage: { message: { conversation: 'Éphémère' } },
  };
  assert.equal(unwrapMessage(message).conversation, 'Éphémère');
  assert.equal(extractText(message), 'Éphémère');
});

test('détecte les médias audio, image et document', () => {
  const audio = findMedia({ audioMessage: { mimetype: 'audio/ogg' } });
  assert.equal(audio.type, 'audio');
  assert.equal(audio.downloadType, 'audio');

  const image = findMedia({ imageMessage: { mimetype: 'image/jpeg' } });
  assert.equal(image.type, 'image');
  assert.equal(image.downloadType, 'image');

  const documentAudio = findMedia({
    documentMessage: { mimetype: 'audio/mpeg' },
  });
  assert.equal(documentAudio.type, 'audio');
  assert.equal(documentAudio.downloadType, 'document');

  assert.equal(findMedia({ conversation: 'texte' }), null);
  assert.equal(findMedia(null), null);
});

test('lit le contextInfo du message', () => {
  const message = {
    imageMessage: { contextInfo: { participant: '123@s.whatsapp.net' } },
  };
  assert.equal(getContextInfo(message).participant, '123@s.whatsapp.net');
  assert.equal(getContextInfo({ conversation: 'x' }), null);
});

test('normalise les JID et compare les personnes', () => {
  assert.equal(normalizeJid('123:4@s.whatsapp.net'), '123@s.whatsapp.net');
  assert.equal(normalizeJid('123:4'), '123');
  assert.equal(normalizeJid(null), null);

  assert.equal(
    samePerson('123:4@s.whatsapp.net', '123@s.whatsapp.net'),
    true,
  );
  assert.equal(samePerson('123@s.whatsapp.net', '456@s.whatsapp.net'), false);
  assert.equal(samePerson(null, '123@s.whatsapp.net'), false);
});

test('utilise l’auteur du groupe comme expéditeur', () => {
  assert.equal(
    resolveSender({
      key: {
        remoteJid: 'groupe@g.us',
        participant: '123:4@s.whatsapp.net',
      },
    }),
    '123@s.whatsapp.net',
  );
  assert.equal(
    resolveSender({ key: { remoteJid: '456@s.whatsapp.net' } }),
    '456@s.whatsapp.net',
  );
});

test('respecte l’ordre de résolution de la personne ciblée', () => {
  const participantWins = {
    message: {
      extendedTextMessage: {
        contextInfo: {
          participant: '111@s.whatsapp.net',
          mentionedJid: ['222@s.whatsapp.net'],
        },
      },
    },
  };
  assert.equal(resolveTarget(participantWins), '111@s.whatsapp.net');

  const quotedWins = {
    message: {
      extendedTextMessage: {
        contextInfo: {
          quotedMessage: { key: { participant: '333:1@s.whatsapp.net' } },
          mentionedJid: ['222@s.whatsapp.net'],
        },
      },
    },
  };
  assert.equal(resolveTarget(quotedWins), '333@s.whatsapp.net');

  const firstMention = {
    message: {
      extendedTextMessage: {
        contextInfo: { mentionedJid: ['444@s.whatsapp.net', '555@s.whatsapp.net'] },
      },
    },
  };
  assert.equal(resolveTarget(firstMention), '444@s.whatsapp.net');

  const listedMention = {
    message: {
      extendedTextMessage: {
        contextInfo: { mentionedJid: [null, '666@s.whatsapp.net'] },
      },
    },
  };
  assert.equal(resolveTarget(listedMention), '666@s.whatsapp.net');

  assert.equal(resolveTarget({ message: { conversation: 'next' } }), null);
  assert.equal(resolveTarget(null), null);
});
