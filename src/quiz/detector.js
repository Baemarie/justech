/**
 * Reconnaissance des formats de questions de quiz.
 *
 * Classification volontairement simple :
 * - une question reconnue via un en-tête de quiz est de type `anime_manga` ;
 * - une question reconnue via une numérotation ou un format décoré générique
 *   est de type `general_knowledge`.
 *
 * Aucun format générique très large n'est accepté sans signe de question ni
 * mot interrogatif : un texte ordinaire ne doit jamais devenir une question.
 */

// En-têtes de quiz.
// 🔲 *Nom de l'anime* (éventuellement suivi d'un numéro en exposant)
// 🎯 質問 22, 🅀22, ❒ Nom #22, *Nom 12☜*
const QUIZ_HEADER_PATTERNS = [
  /^🔲\s*\*[^*]+\*?\s*[⁰¹²³⁴⁵⁶⁷⁸⁹]*/u,
  /^[*\s]*🎯\s*質問\s*\d+/u,
  /^[*\s]*🅀\d+/u,
  // Le titre peut contenir plusieurs mots (ex. « ❒ One Piece #22 »).
  /^❒\s*[^#\n]+?#\s*\d+/u,
  /\*[\p{L}]+\s*\d+☜\*/u,
];

// Numérotations de question, simples ou en gras.
// 1- / 1. / 1) / Q1- / Q1. / Question 1 / №1 / N°1, et variantes décorées.
const NUMBERED_PATTERNS = [
  /^[^\p{L}\d]*\*{0,2}\s*\d+[\-\.\)]/u,
  /^\*?Question\s+\d+/i,
  /^[*\s]*(?:№|N°)\s*\d+/iu,
  /^[^\p{L}\d]*\*?\s*《\d+》/u,
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+\d+[0-9°|]*/u,
  /^\s*`*Q\d+[\.\)]?`*/i,
  /^\s*`{1,3}\[\s*\D*\d+/,
  /^\s*«\s*\d+\s*»/u,
  /^\s*[\p{L}]+?\d+°\|/u,
  /^\s*\*+\s*[\p{L}]+\s*\d+\*+/u,
  /^\s*`[^`]+`/,
  /^\s*`[^`]+`\s*[\d\p{Emoji}\uFE0F\u20E3]+/u,
  /^[^\p{L}\d]*質問\s*\d+/u,
  /^[^\p{L}\d]*\*?\s*q\d+[\.\)]/i,
  /^[^\p{L}\d]*q\d+[\.\)]{1,2}/i,
  /^\s*№\s*\d+⫷/u,
  /^[^\p{L}\d]*[_*]*\s*Q\d+[\/\.\)]/i,
  /^\*?Q\d+[\-\.\)]/i,
  /^[^\p{L}\d]*_*Q\s*:\s*\d+_*/i,
  /^[*_]*\d+\s*:\s*[*_]*/,
  /^[^\p{L}\d]*\*?[\p{L}]+\s*\d+(?:☜)?/u,
  /^\*[^A-Za-z0-9]*\d+\s*«/u,
  /^\*?『.*?#/u,
  /^\*?Q\d+\)/i,
  /^\s*Q\s*:\s*\d+/i,
  /^\s*_?質問\s*:\s*\d+_?/u,
  /^[^\p{L}\d]*\*?\s*Frage\s*\d+/iu,
  /^\s*Question[_\s]*\d+\s*:/iu,
  // Emoji variable + question numérotée en gras : 🪻 *Q3. ...*
  /^\s*(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\s*)?\*+\s*Q\s*\d+\s*[\.\):\-]/u,
  // Format souligné avec dièse et puce : _*#3• Quelle est... *_
  /^\s*_?\*+\s*#\s*\d+\s*[•·]\s*/u,
];

// Le dernier motif ci-dessus est très large : il n'est retenu que si le
// message contient réellement une question.
const BROAD_PATTERN_INDEX = NUMBERED_PATTERNS.length - 1;

const QUESTION_CONTENT_PATTERN =
  /[?？]|\b(qui|quel|quelle|quels|quelles|où|comment|pourquoi|combien|lequel|laquelle|lesquels|lesquelles|what|who|when|where|how|why|which)\b/i;

const ANIME_HEADER_PATTERN =
  /^🔲\s*\*([^*⁰¹²³⁴⁵⁶⁷⁸⁹]+)(?:\*?\s*[⁰¹²³⁴⁵⁶⁷⁸⁹]*)?/u;

const DECORATED_START_PATTERN =
  /^(?:\*\*|__|~~|[*_`]|["«»“”‘’]|[\p{Extended_Pictographic}])/u;

function isQuizHeader(text) {
  return QUIZ_HEADER_PATTERNS.some((pattern) => pattern.test(text));
}

function findNumberedMatch(text, fullText = text) {
  const trimmed = String(text).trim();
  for (let i = 0; i < NUMBERED_PATTERNS.length; i += 1) {
    const match = trimmed.match(NUMBERED_PATTERNS[i]);
    if (!match) continue;
    // Motif attrape-tout : exiger un vrai contenu interrogatif.
    if (
      i === BROAD_PATTERN_INDEX &&
      !QUESTION_CONTENT_PATTERN.test(String(fullText))
    ) {
      return null;
    }
    return match;
  }
  return null;
}

function extractAnimeFromHeader(text) {
  const match = text.match(ANIME_HEADER_PATTERN);
  return match ? match[1].trim() : null;
}

function cleanQuestion(raw) {
  return String(raw)
    .replace(/[*_~`]/g, '')
    .split('\n')
    .map((line) => line.replace(/^[\s\p{P}\p{S}]+/u, '').trim())
    .filter((line) => line.length > 0)
    .join('\n')
    .trim();
}

function makeQuestion(type, rawQuestion, anime = null) {
  const question = cleanQuestion(rawQuestion);
  if (!question) return null;
  return { type, question, anime };
}

function detectHeader(firstLine, restLines) {
  if (!isQuizHeader(firstLine)) return null;

  let remainder = '';
  for (const pattern of QUIZ_HEADER_PATTERNS) {
    const match = firstLine.match(pattern);
    if (!match) continue;
    const start = match.index ?? 0;
    remainder =
      firstLine.slice(0, start) + firstLine.slice(start + match[0].length);
    break;
  }

  const anime = extractAnimeFromHeader(firstLine);
  return makeQuestion(
    'anime_manga',
    [remainder, ...restLines].join('\n'),
    anime,
  );
}

function detectNumbered(firstLine, restLines, fullText) {
  const match = findNumberedMatch(firstLine, fullText);
  if (!match) return null;
  return makeQuestion(
    'general_knowledge',
    [firstLine.slice(match[0].length), ...restLines].join('\n'),
  );
}

function detectGeneric(text) {
  const trimmed = text.trim();
  if (!DECORATED_START_PATTERN.test(trimmed)) return null;
  if (!QUESTION_CONTENT_PATTERN.test(trimmed)) return null;
  return makeQuestion('general_knowledge', trimmed);
}

/**
 * @param {string} rawText texte brut du message
 * @returns {{type: 'anime_manga'|'general_knowledge', question: string, anime: string|null}|null}
 */
export function detectQuiz(rawText) {
  if (typeof rawText !== 'string') return null;
  const text = rawText.replace(/\r\n?/g, '\n').trim();
  if (!text) return null;

  const lines = text.split('\n');
  const firstLine = lines[0].trim();
  const restLines = lines.slice(1);

  return (
    detectHeader(firstLine, restLines) ||
    detectNumbered(firstLine, restLines, text) ||
    detectGeneric(text)
  );
}
