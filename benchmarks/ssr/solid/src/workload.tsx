import { For, createEffect } from 'solid-js'
import { Link, useParams, useSearch } from '@tanstack/solid-router'

const probes = Array.from({ length: 10 }, (_, index) => index)

function runSelectorWork(input: string, salt: number) {
  const len = input.length
  const head = len > 0 ? input.charCodeAt(0) : 0
  const tail = len > 1 ? input.charCodeAt(len - 1) : head
  return (Math.imul((salt | 0) ^ (len * 31 + head), 2654435761) ^ tail) >>> 0
}

function ParamsProbe(props: { salt: number }) {
  const params = useParams({
    strict: false,
    select: (nextParams) =>
      runSelectorWork(
        `${nextParams.a ?? ''}/${nextParams.b ?? ''}/${nextParams.c ?? ''}/${nextParams.d ?? ''}`,
        props.salt,
      ),
  })

  createEffect(() => {
    void params()
  })

  return null
}

function SearchProbe(props: { salt: number }) {
  const search = useSearch({
    strict: false,
    select: (nextSearch) =>
      runSelectorWork(String(nextSearch.q ?? ''), props.salt),
  })

  createEffect(() => {
    void search()
  })

  return null
}

function LinkProbe(props: { salt: number }) {
  const value = String((props.salt % 97) + 1)

  return (
    <Link
      to="/$a/$b/$c/$d"
      params={{
        a: `a-${value}`,
        b: `b-${value}`,
        c: `c-${value}`,
        d: `d-${value}`,
      }}
      search={{ q: `q-${value}` }}
      preload={false}
    >
      Link
    </Link>
  )
}

export function RouteWorkload() {
  return (
    <>
      <For each={probes}>{(probe) => <ParamsProbe salt={probe + 1} />}</For>
      <For each={probes}>{(probe) => <SearchProbe salt={probe + 11} />}</For>
      <For each={probes}>{(probe) => <LinkProbe salt={probe + 21} />}</For>
    </>
  )
}
