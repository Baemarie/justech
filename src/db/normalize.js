/**
 * Clé de cache : minuscules, espaces réduits, décorations courantes retirées.
 * Les accents sont conservés pour ne pas confondre deux questions distinctes.
 */
export function normalizeQuestion(question) {
  if (typeof question !== 'string') return '';
  return question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/[*_~`#>]/g, ' ')
    .replace(/["'«»“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
