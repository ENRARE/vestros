export function calculateFinalizedHead(head: bigint, confirmationDepth: bigint): bigint {
  if (head <= confirmationDepth) return 0n
  return head - confirmationDepth
}

export function canonicalEventIdentity(input: { chainId: number; contractAddress: string; txHash: string; logIndex: number }): string {
  return `${input.chainId}:${input.contractAddress.toLowerCase()}:${input.txHash.toLowerCase()}:${input.logIndex}`
}

export function serializeEventArgs(value: unknown): string {
  const normalize = (item: unknown): unknown => {
    if (typeof item === 'bigint') return item.toString()
    if (Array.isArray(item)) return item.map(normalize)
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).sort(([left], [right]) => left.localeCompare(right)).map(([key, entry]) => [key, normalize(entry)]))
    return item
  }
  return JSON.stringify(normalize(value))
}

export function validateCircleChainId(expected: number, actual: number): boolean {
  return expected === actual && (expected === 5042002 || expected === 5042)
}

export function chunkBlockRange(from: bigint, to: bigint, size: bigint): Array<[bigint, bigint]> {
  if (size <= 0n || to < from) return []
  const chunks: Array<[bigint, bigint]> = []
  for (let start = from; start <= to; start += size) chunks.push([start, start + size - 1n > to ? to : start + size - 1n])
  return chunks
}
