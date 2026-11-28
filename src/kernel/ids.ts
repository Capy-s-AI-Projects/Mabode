/** Short random ids. Collisions are vanishingly unlikely at the scale of one home. */
export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

export type IdFactory = (prefix: string) => string
