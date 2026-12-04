/** SPEC J6.5 location: the surviving use, any line of the original import, or `others`; none only if `unavailable` (§5.14). */
import { expect } from 'vitest'
import { isAt, locationParts } from './start-apps'

function splitEnvironment(value: string) {
  const match = /^(?:(client|server) )?(.*)$/.exec(value)!
  return [match[1], match[2]!] as const
}

/** Matches `use`, any column of `importLines` in the same file, or one of `others` (`isAt`). */
export function originalLocation(
  use: string,
  importLines: number | Array<number>,
  options: {
    /** No coordinates (SPEC §5.14: an import a tool rewrote). */
    unavailable?: boolean
    others?: Array<string>
  } = {},
) {
  const [environment, location] = splitEnvironment(use)
  const { file } = locationParts(location)
  const places = [
    location,
    ...([] as Array<number>)
      .concat(importLines)
      .map((line) => `${file}:${line}`),
    ...(options.unavailable ? [file] : []),
    ...(options.others ?? []),
  ]
  return expect.toSatisfy(
    (value: unknown) => {
      if (typeof value !== 'string') {
        return false
      }
      const [actualEnvironment, actual] = splitEnvironment(value)
      return (
        actualEnvironment === environment &&
        places.some((place) => isAt(actual, place))
      )
    },
    `${environment ?? ''} ${places.join(' or ')}`,
  )
}
