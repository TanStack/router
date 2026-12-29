type QueryCarrier = {
  type: 'query'
  query: string
}

type HeaderCarrier = { type: 'header'; name: string; value: string }

type CookieCarrier = { type: 'cookie' }

export type SubresourceCarrier = QueryCarrier | CookieCarrier
export type NavigationCarrier = QueryCarrier | CookieCarrier
export type FetchCarrier = HeaderCarrier | QueryCarrier | CookieCarrier
