export const TRACKS = 12

/** Returns what is wrong with a response, or undefined for a fresh, complete page. */
export function pageProblem(
  slug: string,
  status: number,
  body: string,
  serials: Set<string>,
) {
  if (status !== 200) {
    return `status ${status}`
  }
  if (!body.includes(`data-record="${slug}"`)) {
    return 'another record or no record'
  }
  if (body.split('<li>').length - 1 !== TRACKS) {
    return `not ${TRACKS} tracks`
  }
  if (!body.includes('</html>')) {
    return 'an incomplete document'
  }
  const serial = /data-serial="([\da-f-]{36})"/.exec(body)?.[1]
  if (!serial || serials.has(serial)) {
    return 'a missing or repeated serial, so the page was not rendered for this request'
  }
  serials.add(serial)
  return undefined
}
