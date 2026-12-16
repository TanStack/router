/** Charge each split module to its first visit, even if idle fetched it
 * during prime. Later requests for that module count as duplicates. */
export function splitRequests<T extends { name: string; startTime: number }>(
  resources: Array<T>,
  prime: number,
  chunks: Array<string | undefined>,
) {
  const requests = chunks.map((): Array<T> => [])
  for (const entry of resources) {
    if (
      entry.startTime < prime ||
      !new URL(entry.name).pathname.endsWith('.js')
    ) {
      continue
    }
    const index = chunks.indexOf(entry.name)
    if (index === -1) {
      throw new Error(`Unexpected JS request after prime: ${entry.name}`)
    }
    requests[index]!.push(entry)
  }
  return requests
}
