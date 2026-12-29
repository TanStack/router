import { preOptimizeDevServer, waitForServer } from '@tanstack/router-e2e-utils'

export default async function setup() {
  const baseURL = `http://localhost:${process.env.E2E_APP_PORT}`

  await waitForServer(baseURL)
  await preOptimizeDevServer({ baseURL })
}
