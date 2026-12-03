export const historyKey = 'passwordHistory'
export const historyLimit = 50

export function updateHistory(entries, {action, password}, now = Date.now()) {
  if (action === 'clear') return []

  const previous = entries.find(entry => entry.password === password)
  const record = {
    id: previous?.id ?? crypto.randomUUID(),
    password,
    generatedAt: action === 'generate' ? now : previous?.generatedAt ?? null,
    copiedAt: action === 'copy' ? now : previous?.copiedAt ?? null
  }
  return [record, ...entries.filter(entry => entry.password !== password)].slice(0, historyLimit)
}
