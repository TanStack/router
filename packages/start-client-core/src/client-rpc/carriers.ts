import {
  fetchCarrier,
  navigationCarrier,
} from '#tanstack-start-deployment-metadata'

export function applyNavigationCarrier(url: string): string {
  if (navigationCarrier) {
    switch (navigationCarrier.type) {
      case 'query':
        return `${url}?${navigationCarrier.query}`
      case 'cookie':
        break
    }
  }

  return url
}

export function applyFetchCarrier(url: string, headers: Headers): string {
  if (fetchCarrier) {
    switch (fetchCarrier.type) {
      case 'header':
        headers.set(fetchCarrier.name, fetchCarrier.value)
        break
      case 'query':
        return `${url}?${fetchCarrier.query}`
      case 'cookie':
        break
    }
  }

  return url
}
