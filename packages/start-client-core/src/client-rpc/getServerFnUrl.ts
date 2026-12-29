import { applyNavigationCarrier } from './carriers'

export function getServerFnUrl(functionId: string): string {
  return applyNavigationCarrier(process.env.TSS_SERVER_FN_BASE + functionId)
}
