/**
 * Réponses locales connues. La recherche est insensible à la casse et aux
 * accents, et chaque règle exige tous ses indices pour éviter les faux positifs.
 */
const RULES = [
  { keywords: ['doru doru no mi'], answer: 'Mr. 3 (Galdino)' },
  { keywords: ['bismarck', 'geass'], answer: 'Lelouch et C.C.' },
  { keywords: ['naomi', 'light', 'identite'], answer: 'Un faux nom et une fausse adresse' },
  { keywords: ['yami', 'descend'], answer: 'De la famille royale' },
  { keywords: ['bucciarati', 'diavolo', 'surveiller'], answer: 'Narancia' },
  { keywords: ['shingen', 'priere', 'eizen'], answer: 'Il a invoqué ses ancêtres' },
  { keywords: ['momo', 'acro-soyeuse'], answer: 'Par son prénom' },
  { keywords: ['sasuke', 'suigetsu', 'kubikiribocho'], answer: 'Zabuza Momochi' },
  { keywords: ['maria', 'pouvoir'], answer: 'À créer des illusions' },
  { keywords: ['ken', 'ayato', 'paralyser'], answer: 'Il lui a brisé les tendons' },
  { keywords: ['thors', 'bjorn'], answer: 'Son manque de technique' },
];

export function normalizeForMatch(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findLocalAnswer(question) {
  if (typeof question !== 'string' || !question.trim()) return null;
  const normalized = normalizeForMatch(question);
  for (const rule of RULES) {
    if (rule.keywords.every((keyword) => normalized.includes(keyword))) {
      return rule.answer;
    }
  }
  return null;
}

export { RULES as LOCAL_ANSWER_RULES };
