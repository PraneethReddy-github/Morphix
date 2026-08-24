let seq = 0

export function uid(prefix = 'id'): string {
  try {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`
  } catch {
    return `${prefix}_${Date.now().toString(36)}_${(seq++).toString(36)}`
  }
}
