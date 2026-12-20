const MAX_REMEMBERED_IDS = 500;
const sentIds = new Set();

export function rememberSentMessage(result) {
  const id = result?.key?.id;
  if (typeof id !== 'string' || !id) return;

  sentIds.add(id);
  if (sentIds.size <= MAX_REMEMBERED_IDS) return;

  const oldest = sentIds.values().next().value;
  if (oldest) sentIds.delete(oldest);
}

export function isOwnSentMessage(key) {
  return typeof key?.id === 'string' && sentIds.has(key.id);
}
